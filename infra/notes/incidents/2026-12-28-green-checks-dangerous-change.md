# Drill: every check was green, but the change would have deleted the database

Date: 2026-12-28. This was a planned drill. Nothing was merged or deployed.

## What happened

I sent two bad changes through pull requests to test our CI.

| Change | Result |
|---|---|
| Gave the pull request role `cloudformation:DeleteStack` | A unit test failed and the merge was blocked |
| Renamed the database from `caredesk` to `caredesk2` | **All checks were green and the merge was allowed** |

## What could have happened

Aurora cannot rename the database of a running cluster, so CloudFormation would create a new,
empty cluster and delete the old one. In this lab, deletion protection is off and the removal
policy is `DESTROY`, so all patient data would be lost.

## How it was noticed

By reading the `cdk diff` on the pull request: `AWS::RDS::DBCluster ... replace`.
The type check and unit tests could not see it, because the code itself was valid.

## Fix

`scripts/ci-diff.sh` now fails when a resource that holds data or identities would be deleted
or replaced: database cluster, S3 bucket, Cognito user pool, KMS key, secrets, audit log.
Other deletions and replacements only show a warning, so people do not learn to ignore red checks.

The first version of this fix printed `BLOCKED` but still exited with 0, so the check would have
stayed green. The status was set inside a pipeline, which runs in a subshell. Running the script
against the dangerous change, and looking at the exit code, showed the mistake.

## Second surprise: a stale green check

After the fix was merged, I reopened the dangerous pull request on GitHub. `cdk-diff` was green again.
The checkout log showed why: GitHub had tested the change merged into the previous `main`,
which did not have the fix yet. The ruleset now requires branches to be up to date before merging.
After updating the branch, `cdk-diff` failed and the merge was blocked.

## How we prevent it next time

- Require up-to-date branches: a check result is only valid for the `main` it ran against.
- Test an alarm by triggering it, and check the result, not only the message.
- Repeat this drill after a CDK upgrade: the script depends on the text that `cdk diff` prints.
- In production: turn on deletion protection and use `RETAIN` or `SNAPSHOT`.

## Two-minute story

"I ran a fire drill on our pipeline. A test caught an extra IAM permission. But a one-word
database rename passed every check, and only the diff showed that the database would be replaced.
So I made CI block replacement of anything that holds data, and only warn for the rest."
