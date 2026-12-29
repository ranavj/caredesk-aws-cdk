import * as cdk from 'aws-cdk-lib';
import * as cognito from 'aws-cdk-lib/aws-cognito';
import * as identitypool from 'aws-cdk-lib/aws-cognito-identitypool';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as kms from 'aws-cdk-lib/aws-kms';
import * as s3 from 'aws-cdk-lib/aws-s3';
import { Construct } from 'constructs';

export interface AuthProps {
  /** Bucket whose notes/* prefix staff and admin roles can access. */
  readonly bucket: s3.IBucket;
  /** Key used to encrypt the bucket. */
  readonly key: kms.IKey;
  /** Prod: users and their logins must never be deleted with the stack. */
  readonly keepData: boolean;
}

/**
 * Sign-in and authorization for app users.
 *
 * - User Pool: email sign-in, admin-created accounts only, optional TOTP MFA.
 * - Groups: admin / staff / customer (sent in the token's cognito:groups claim).
 * - Identity Pool: exchanges tokens for temporary AWS credentials.
 *   Rule-based role mapping: admin group -> AdminRole, staff group -> StaffRole, anything else is denied.
 */
export class Auth extends Construct {
  public readonly userPool: cognito.UserPool;
  public readonly webClient: cognito.UserPoolClient;
  public readonly identityPool: identitypool.IdentityPool;
  public readonly staffRole: iam.Role;
  public readonly adminRole: iam.Role;

  constructor(scope: Construct, id: string, props: AuthProps) {
    super(scope, id);
    const { bucket, key } = props;

    this.userPool = new cognito.UserPool(this, 'UserPool', {
      userPoolName: 'caredesk-users',
      featurePlan: cognito.FeaturePlan.ESSENTIALS,
      selfSignUpEnabled: false,
      signInAliases: { email: true },
      signInCaseSensitive: false,
      passwordPolicy: {
        minLength: 12,
        requireLowercase: true,
        requireUppercase: true,
        requireDigits: true,
        requireSymbols: true,
        tempPasswordValidity: cdk.Duration.days(3),
      },
      mfa: cognito.Mfa.OPTIONAL,
      mfaSecondFactor: { sms: false, otp: true },
      accountRecovery: cognito.AccountRecovery.EMAIL_ONLY,
      deletionProtection: props.keepData || undefined, // undefined: leave the setting out in Dev
      removalPolicy: props.keepData ? cdk.RemovalPolicy.RETAIN : cdk.RemovalPolicy.DESTROY,
    });

    // Public SPA client: no secret, SRP sign-in only (password never sent over the network).
    this.webClient = this.userPool.addClient('WebClient', {
      userPoolClientName: 'caredesk-web',
      generateSecret: false,
      authFlows: { userSrp: true },
      disableOAuth: true,
      preventUserExistenceErrors: true,
      enableTokenRevocation: true,
      accessTokenValidity: cdk.Duration.minutes(30),
      idTokenValidity: cdk.Duration.minutes(30),
      refreshTokenValidity: cdk.Duration.days(1),
    });

    // Only authenticated users from this Identity Pool can assume the roles below.
    // cdk.Lazy breaks the ordering problem: the roles must exist before the pool,
    // but the trust policy needs the pool ID.
    const cognitoUsers: iam.WebIdentityPrincipal = new iam.WebIdentityPrincipal('cognito-identity.amazonaws.com', {
      StringEquals: {
        'cognito-identity.amazonaws.com:aud': cdk.Lazy.string({ produce: () => this.identityPool.identityPoolId }),
      },
      'ForAnyValue:StringLike': { 'cognito-identity.amazonaws.com:amr': 'authenticated' },
    });

    // Staff: read-only access to notes/*
    this.staffRole = new iam.Role(this, 'StaffRole', { assumedBy: cognitoUsers });
    this.staffRole.addToPolicy(new iam.PolicyStatement({
      actions: ['s3:GetObject'],
      resources: [bucket.arnForObjects('notes/*')],
    }));
    key.grantDecrypt(this.staffRole);

    // Admin: read and write access to notes/*
    this.adminRole = new iam.Role(this, 'AdminRole', { assumedBy: cognitoUsers });
    this.adminRole.addToPolicy(new iam.PolicyStatement({
      actions: ['s3:GetObject'],
      resources: [bucket.arnForObjects('notes/*')],
    }));
    key.grantDecrypt(this.adminRole);
    bucket.grantPut(this.adminRole, 'notes/*');

    this.identityPool = new identitypool.IdentityPool(this, 'IdentityPool', {
      identityPoolName: 'caredesk_identity',
      allowUnauthenticatedIdentities: false,
      authenticationProviders: {
        userPools: [new identitypool.UserPoolAuthenticationProvider({
          userPool: this.userPool,
          userPoolClient: this.webClient,
        })],
      },
      roleMappings: [{
        mappingKey: 'cognito',
        providerUrl: identitypool.IdentityPoolProviderUrl.userPool(this.userPool, this.webClient),
        rules: [
          { claim: 'cognito:groups', claimValue: 'admin', matchType: identitypool.RoleMappingMatchType.CONTAINS, mappedRole: this.adminRole },
          { claim: 'cognito:groups', claimValue: 'staff', matchType: identitypool.RoleMappingMatchType.CONTAINS, mappedRole: this.staffRole },
        ],
      }],
    });

    // Groups are added after the Identity Pool. Attaching a role directly to a group
    // would create a circular dependency (the pool depends on the whole user pool).
    this.userPool.addGroup('AdminGroup', { groupName: 'admin', description: 'Full access', precedence: 1 });
    this.userPool.addGroup('StaffGroup', { groupName: 'staff', description: 'Day-to-day clinical work', precedence: 10 });
    this.userPool.addGroup('CustomerGroup', { groupName: 'customer', description: 'Own data only', precedence: 20 });
  }
}
