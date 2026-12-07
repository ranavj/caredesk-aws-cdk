import * as path from 'path';
import { buildSync } from 'esbuild';

/**
 * AppSync runs JavaScript only: bundle a TypeScript resolver into one ESM string.
 * Shared by the CDK construct (deploy) and scripts/eval-resolvers.ts (tests),
 * so the code we test is exactly the code we deploy.
 */
export function bundleResolverSource(file: string): string {
  const result = buildSync({
    entryPoints: [path.join(__dirname, 'resolvers', file)],
    bundle: true,
    write: false,                       // keep the output in memory, no file on disk
    format: 'esm',                      // AppSync expects ES modules (export function ...)
    target: 'esnext',
    platform: 'node',
    external: ['@aws-appsync/utils'],   // provided by the AppSync runtime
    sourcemap: 'inline',                // errors in logs point to the .ts lines
    sourcesContent: false,
  });
  return result.outputFiles[0].text;
}