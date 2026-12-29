import * as fs from 'fs';
import * as path from 'path';

/** Where the app runs. Each stage lives in its own AWS account. */
export type Stage = 'dev' | 'prod';

/** Reads `-c stage=...`. Dev is the default, so a forgotten flag can never mean Prod. */
export function parseStage(value: unknown): Stage {
  if (value === undefined) return 'dev';
  if (value === 'dev' || value === 'prod') return value;
  throw new Error(`Unknown stage "${value}". Use -c stage=dev or -c stage=prod`);
}

/**
 * Stops the run when the AWS credentials belong to the other stage.
 * `account` is the account of the credentials in use; undefined without credentials (tests in CI).
 */
export function checkAccount(stage: Stage, account: string | undefined, prodAccount: string | undefined): void {
  if (stage === 'prod') {
    if (!prodAccount) {
      throw new Error('The Prod account is not known. Set CAREDESK_PROD_ACCOUNT or add accounts.local.json');
    }
    if (account !== prodAccount) {
      throw new Error('Stage is prod, but these credentials are not for the Prod account. Check --profile');
    }
  } else if (account && account === prodAccount) {
    throw new Error('These credentials are for the Prod account, but the stage is dev. Check --profile, or add -c stage=prod');
  }
}

/**
 * The Prod account id. This repository is public, so the id is not in the code:
 * CI sets CAREDESK_PROD_ACCOUNT, a laptop has the git-ignored file accounts.local.json.
 */
export function readProdAccount(): string | undefined {
  if (process.env.CAREDESK_PROD_ACCOUNT) return process.env.CAREDESK_PROD_ACCOUNT;
  const file = path.join(__dirname, '..', 'accounts.local.json');
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')).prod : undefined;
}
