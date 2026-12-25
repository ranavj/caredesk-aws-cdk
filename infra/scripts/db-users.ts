/**
 * Creates the app's MySQL users and grants, using passwords from Secrets Manager.
 * Idempotent: safe to run again (also re-syncs passwords if a secret was rotated).
 * Passwords are never printed.
 *
 * Run after db:migrate, because grants on specific tables need those tables to exist.
 * Usage: npm run db:users
 */
import { GetSecretValueCommand, SecretsManagerClient } from '@aws-sdk/client-secrets-manager';
import { sqlRunner, stackOutputs, STATEFUL_STACK } from './lib/admin-db';

const secrets = new SecretsManagerClient({});

interface DbUser {
  secretOutput: string;
  grants: string[];
}

// Least privilege per user. The writer has no DELETE anywhere.
const USERS: DbUser[] = [
  {
    secretOutput: 'ReaderSecretArn',
    grants: ['GRANT SELECT ON caredesk.* TO :user'],
  },
  {
    secretOutput: 'WriterSecretArn',
    grants: [
      'GRANT SELECT, INSERT, UPDATE ON caredesk.patients TO :user',
      'GRANT SELECT, INSERT, UPDATE ON caredesk.appointments TO :user',
      'GRANT SELECT ON caredesk.doctors TO :user',
      'GRANT SELECT ON caredesk.staff_wards TO :user', // ward check before an upload
      'GRANT SELECT, INSERT, UPDATE ON caredesk.patient_files TO :user',
    ],
  },
];

async function main() {
  const out = await stackOutputs(STATEFUL_STACK);
  const sql = sqlRunner(out.DbClusterArn, out.DbSecretArn);

  for (const user of USERS) {
    const res = await secrets.send(new GetSecretValueCommand({ SecretId: out[user.secretOutput] }));
    const { username, password } = JSON.parse(res.SecretString!) as { username: string; password: string };

    // MySQL does not accept bind parameters in CREATE USER / GRANT, so values are inlined.
    // Both come from our own generated secrets (no quotes in the password), never from user input.
    const account = `'${username}'@'%'`;
    await sql(`CREATE USER IF NOT EXISTS ${account} IDENTIFIED BY '${password}'`);
    await sql(`ALTER USER ${account} IDENTIFIED BY '${password}'`);
    for (const grant of user.grants) {
      await sql(grant.replace(':user', account));
    }
    console.log(`User ${username}: ok (${user.grants.length} grant(s))`);
  }
}

main().catch((err) => {
  // Print only the error name/message; never the statement (it contains a password)
  console.error(`db-users failed: ${(err as Error).name}: ${(err as Error).message}`);
  process.exit(1);
});
