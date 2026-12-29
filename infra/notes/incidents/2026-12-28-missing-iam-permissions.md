# Drill: one missing IAM permission, and the screen blamed the database

Date: 2026-12-28. This was a planned drill in the dev account, with dummy data.
The broken permissions were deployed from a laptop, never committed, and are restored.

## What happened

I removed one permission at a time and looked for the cause as if I did not know it.

| | Case 1: file list | Case 2: download |
|---|---|---|
| Removed | `events:PutEvents` | `s3:GetObject` |
| Screen | "The service is waking up" | An S3 error page (XML, 403) |
| Lambda log | Only `AuditUnavailableError` | `download url issued`, no error |
| Real reason was found in | Our code, then the role's policy | The answer from S3 |

## Why it was hard to find

- **Case 1:** an empty `catch` in `shared/audit.ts` threw the AWS error away. The API also answers 503
  for both "database is waking up" and "audit write failed", so the screen showed the wrong reason.
- **Case 2:** a presigned link uses the permissions of the role that signed it, and S3 checks them when
  the link is opened. Signing works without the permission, so the Lambda could not see the problem.

## What worked well

- The file list failed closed: no audit record, so no data left the system.
- Every Lambda has its own role, so the other features kept working.

## Fix

- The log now has the name of the original error. The full message is logged only for access denied
  errors, because a database error can repeat patient data.
- `test/lambda-permissions.test.ts` checks the audit, S3 and KMS permissions. All 16 tests had passed
  with the permission missing; the new tests fail in both cases.

- Added on 2026-12-29: a failed audit write now answers 500, so the screen no longer says "waking up".
  Downloads use `fetch`, so the user sees our message and not the S3 page with the account ID.
- Added on 2026-12-29: an alarm fires on a single failed audit write. It watches the Lambda logs, because
  the audit log is empty when auditing is broken. A test log line made it fire in about 90 seconds.

## Still open

- The new alarm is visible in the CloudWatch console only: an organization policy blocks SNS topics.
- The audit record `GET_DOWNLOAD_URL` / `ALLOWED` means "a link was given", not "the file was read".
  CloudTrail data events would show the read.

## How to read an access denied message

Who (`User`), which action (`perform`), which resource (`on resource`), and why (`because`):

- `no identity-based policy allows`: the permission is missing, so add it.
- `with an explicit deny`: a policy forbids it, so adding a permission does not help.

## Two-minute story

"I removed single IAM permissions on purpose. In the first case the screen blamed the database, and our
own log hid the cause. So I improved the log before I restored the permission. In the second case the
Lambda looked healthy, because S3 checks a presigned link only when it is opened. Now a test catches
both mistakes before deploy."
