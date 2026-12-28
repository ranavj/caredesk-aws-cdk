#!/usr/bin/env bash
# Shows what this code would change in AWS compared with what is deployed now. Changes nothing.
# Fails if a resource that holds data or identities would be deleted or replaced.
# Used by the cdk-diff job in .github/workflows/ci.yml; run it from infra/.
set -euo pipefail

# The repository is public, so the AWS account id is hidden in everything we print
account=$(aws sts get-caller-identity --query Account --output text)

npx cdk synth --quiet > /dev/null

# --method=template only reads the deployed templates. The default method creates a
# change set, which needs write access that pull requests must not have.
status=0
npx cdk diff --app cdk.out --method=template --no-color > cdk.out/diff.txt 2>&1 || status=$?

# The two "Proceeding" messages are expected: our role may not assume any other role
result=$(sed "s/$account/***/g" cdk.out/diff.txt | grep -vE 'Proceeding (anyway|with default credentials)' || true)

# Losing one of these loses patient data, logins, keys, secrets or the audit log.
# Everything else only gets a warning, so that a red check always means something serious.
protected='AWS::(RDS::DBCluster|S3::Bucket|Cognito::UserPool|KMS::Key|SecretsManager::Secret) |AWS::Logs::LogGroup Audit/'
blocked=$(grep -E "^\[[-~]\] ($protected)" <<< "$result" | grep -E ' (replace|may be replaced|destroy|orphan)$' || true)

{
  echo '## What would change in AWS'
  if [ "$status" -ne 0 ]; then
    echo '**The diff failed. See the message below.**'
  elif [ -n "$blocked" ]; then
    echo '**BLOCKED: these hold data and would be deleted or replaced:**'
    echo '```'
    echo "$blocked"
    echo '```'
  elif grep -qE '^\[-\] AWS::|replacement|destroy' <<< "$result"; then
    echo '**Careful: something would be deleted or replaced. Check that no data is lost.**'
  fi
  echo '```'
  echo "$result"
  echo '```'
} | tee -a "${GITHUB_STEP_SUMMARY:-/dev/null}"

# Outside the block above: a pipeline runs in a subshell, so a status set in there would be lost
if [ -n "$blocked" ]; then status=1; fi
exit "$status"
