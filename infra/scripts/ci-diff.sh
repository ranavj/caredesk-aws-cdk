#!/usr/bin/env bash
# Shows what this code would change in AWS compared with what is deployed now. Changes nothing.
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

{
  echo '## What would change in AWS'
  if [ "$status" -ne 0 ]; then
    echo '**The diff failed. See the message below.**'
  elif grep -qE '^\[-\] AWS::|replacement|destroy' <<< "$result"; then
    echo '**Careful: something would be deleted or replaced. Check that no data is lost.**'
  fi
  echo '```'
  echo "$result"
  echo '```'
} | tee -a "${GITHUB_STEP_SUMMARY:-/dev/null}"

exit "$status"
