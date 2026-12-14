import * as cdk from 'aws-cdk-lib';
import * as cloudfront from 'aws-cdk-lib/aws-cloudfront';
import * as origins from 'aws-cdk-lib/aws-cloudfront-origins';
import * as s3 from 'aws-cdk-lib/aws-s3';
import { Construct } from 'constructs';

export interface WebHostingProps {
  /** AppSync GraphQL host, e.g. <name>.appsync-api.<region>.amazonaws.com (HTTPS calls). */
  readonly graphqlHost: string;
  /** AppSync realtime host, e.g. <name>.appsync-realtime-api.<region>.amazonaws.com (WebSocket). */
  readonly realtimeHost: string;
  /** Docs bucket host for presigned uploads, e.g. <bucket>.s3.<region>.amazonaws.com. */
  readonly uploadHost: string;
}

/**
 * Hosts the Angular build: a private S3 bucket behind CloudFront.
 * Only this distribution can read the bucket (Origin Access Control); there is no public S3 URL.
 */
export class WebHosting extends Construct {
  public readonly bucket: s3.Bucket;
  public readonly distribution: cloudfront.Distribution;

  constructor(scope: Construct, id: string, props: WebHostingProps) {
    super(scope, id);

    this.bucket = new s3.Bucket(this, 'SiteBucket', {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      // S3-managed keys: public app files only (no PHI), and OAC needs no KMS key policy this way
      encryption: s3.BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      // Every deploy rebuilds the files, so the bucket holds nothing we cannot recreate
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      autoDeleteObjects: true,
    });

    // Angular routes like /patients are not files in S3. Send them to index.html so the
    // Angular router can show the page. Paths with a dot (main-*.js, ngsw.json) stay as they are.
    const spaRewrite = new cloudfront.Function(this, 'SpaRewrite', {
      comment: 'CareDesk: serve index.html for Angular routes',
      runtime: cloudfront.FunctionRuntime.JS_2_0,
      code: cloudfront.FunctionCode.fromInline(`
function handler(event) {
  var request = event.request;
  var lastSegment = request.uri.split('/').pop();
  if (lastSegment.indexOf('.') === -1) {
    request.uri = '/index.html';
  }
  return request;
}
`),
    });

    const region = cdk.Stack.of(this).region;
    const appsyncHttps = `https://${props.graphqlHost}`;
    const appsyncWss = `wss://${props.realtimeHost}`;
    const cognito = `https://cognito-idp.${region}.amazonaws.com`;

    // Content Security Policy: the browser runs only our own scripts and talks only to our backend.
    // 'unsafe-inline' for styles: Angular adds component styles as <style> tags at runtime.
    const csp = [
      "default-src 'self'",
      "script-src 'self'",
      "style-src 'self' 'unsafe-inline'",
      `connect-src 'self' ${cognito} ${appsyncHttps} ${appsyncWss} https://${props.uploadHost}`,
      "img-src 'self' data:",
      "font-src 'self'",
      "manifest-src 'self'",
      "worker-src 'self'",
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "object-src 'none'",
    ].join('; ');

    const securityHeaders = new cloudfront.ResponseHeadersPolicy(this, 'SecurityHeaders', {
      comment: 'CareDesk: CSP and other browser security headers',
      securityHeadersBehavior: {
        contentSecurityPolicy: { contentSecurityPolicy: csp, override: true },
        // Browsers remember to use HTTPS only for this site for one year
        strictTransportSecurity: {
          accessControlMaxAge: cdk.Duration.days(365),
          includeSubdomains: true,
          override: true,
        },
        contentTypeOptions: { override: true }, // X-Content-Type-Options: nosniff
        frameOptions: { frameOption: cloudfront.HeadersFrameOption.DENY, override: true },
        referrerPolicy: {
          referrerPolicy: cloudfront.HeadersReferrerPolicy.STRICT_ORIGIN_WHEN_CROSS_ORIGIN,
          override: true,
        },
      },
      customHeadersBehavior: {
        customHeaders: [
          // The app needs no camera, microphone or location; block them even if a script asks
          { header: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()', override: true },
        ],
      },
    });

    this.distribution = new cloudfront.Distribution(this, 'Distribution', {
      comment: 'CareDesk web app',
      defaultRootObject: 'index.html',
      defaultBehavior: {
        // Creates the OAC and the bucket policy that allows only this distribution
        origin: origins.S3BucketOrigin.withOriginAccessControl(this.bucket),
        viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        allowedMethods: cloudfront.AllowedMethods.ALLOW_GET_HEAD,
        cachePolicy: cloudfront.CachePolicy.CACHING_OPTIMIZED,
        compress: true,
        responseHeadersPolicy: securityHeaders,
        functionAssociations: [
          { function: spaRewrite, eventType: cloudfront.FunctionEventType.VIEWER_REQUEST },
        ],
      },
      // Price classes 100/200 have no Australian edge locations; our users are in Sydney
      priceClass: cloudfront.PriceClass.PRICE_CLASS_ALL,
      httpVersion: cloudfront.HttpVersion.HTTP2_AND_3,
    });
  }
}
