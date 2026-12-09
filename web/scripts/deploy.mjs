// Builds the Angular app and publishes it to the CareDesk-Web bucket behind CloudFront.
// Usage: npm run deploy            (real deploy)
//        npm run deploy -- --dry-run (shows what would be uploaded, changes nothing)
// Uses the AWS CLI profile of the current shell (AWS_PROFILE), like write-config.mjs.
import { execFileSync } from 'node:child_process';

const REGION = 'ap-southeast-2';
const DIST = 'dist/web/browser';
const DRY_RUN = process.argv.includes('--dry-run');

// File names with a content hash: a new build gets new names, so these can be cached for a year.
const HASHED = ['main-*.js', 'chunk-*.js', 'styles-*.css'];
const LONG_CACHE = 'public, max-age=31536000, immutable';
// Everything else keeps its name between builds (index.html, ngsw.json, workers, manifest, icons),
// so browsers and CloudFront must check for a newer copy before using it.
const NO_CACHE = 'no-cache';
// Fixed-name files CloudFront may already hold; cleared after each deploy.
const INVALIDATE = [
  '/index.html',
  '/ngsw.json',
  '/ngsw-worker.js',
  '/safety-worker.js',
  '/worker-basic.min.js',
  '/manifest.webmanifest',
];

/** Runs a command, prints it first, and stops the script if it fails. */
function run(cmd, args, { capture = false } = {}) {
  console.log(`\n$ ${cmd} ${args.join(' ')}`);
  const out = execFileSync(cmd, args, { stdio: capture ? ['ignore', 'pipe', 'inherit'] : 'inherit' });
  return capture ? out.toString().trim() : '';
}

/** Reads one CloudFormation output of the web stack. */
function output(key) {
  const value = run(
    'aws',
    [
      'cloudformation', 'describe-stacks', '--region', REGION, '--stack-name', 'CareDesk-Web',
      '--query', `Stacks[0].Outputs[?OutputKey=='${key}'].OutputValue`, '--output', 'text',
    ],
    { capture: true },
  );
  if (!value || value === 'None') throw new Error(`Missing output CareDesk-Web.${key}`);
  return value;
}

const bucket = output('SiteBucketName');
const distributionId = output('DistributionId');
const siteUrl = output('SiteUrl');
const dryRun = DRY_RUN ? ['--dryrun'] : [];

// 1) Fresh config and production build
run('npm', ['run', 'config']);
run('npx', ['ng', 'build']);

// 2) Hashed files first, so the new index.html never points to a file that is not uploaded yet
run('aws', [
  's3', 'cp', DIST, `s3://${bucket}`, '--recursive', '--region', REGION,
  '--exclude', '*', ...HASHED.flatMap((p) => ['--include', p]),
  '--cache-control', LONG_CACHE, ...dryRun,
]);

// 3) Fixed-name files (index.html, ngsw.json, ...) last
run('aws', [
  's3', 'cp', DIST, `s3://${bucket}`, '--recursive', '--region', REGION,
  ...HASHED.flatMap((p) => ['--exclude', p]),
  '--cache-control', NO_CACHE, ...dryRun,
]);

// 4) Remove files from older builds (old chunk-*.js). --size-only: after steps 2-3 every file
// already matches, so sync uploads nothing (an upload here would drop the Cache-Control header).
run('aws', ['s3', 'sync', DIST, `s3://${bucket}`, '--delete', '--size-only', '--region', REGION, ...dryRun]);

// 5) Clear CloudFront's copies of the fixed-name files
if (DRY_RUN) {
  console.log(`\n(dry run) would invalidate: ${INVALIDATE.join(' ')}`);
} else {
  run('aws', [
    'cloudfront', 'create-invalidation', '--distribution-id', distributionId,
    '--paths', ...INVALIDATE, '--query', 'Invalidation.Status', '--output', 'text',
  ]);
}

console.log(`\n${DRY_RUN ? 'Dry run finished, nothing changed.' : 'Deployed.'} ${siteUrl}`);
