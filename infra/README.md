# CareDesk: hands-on AWS serverless learning project

A personal learning project: a small hospital-style "CareDesk" backend built step by step on AWS with the **AWS CDK (TypeScript)**, with a focus on security (least-privilege IAM, encryption, private networking) and on being able to explain every decision.

> **Dummy data only.** No real patient or personal data is used anywhere. This is not a production system and is not a medical device.

## Architecture

```
bin/infra.ts   (-c stage=dev | prod, default dev)
 ├── CareDesk-Stateful   long-lived resources (data and identity)
 │    ├── Network            VPC: 2 AZs, public + private isolated subnets, no NAT, S3 gateway endpoint
 │    ├── Encryption         customer-managed KMS key (documents + CloudWatch Logs)
 │    ├── Storage            S3 bucket (SSE-KMS, SSL only, public access blocked) + secrets
 │    ├── Auth               Cognito User Pool (TOTP MFA, groups) + Identity Pool (group -> IAM role)
 │    ├── Database           Aurora MySQL Serverless v2 (auto-pause to 0 ACU, Data API) + reader/writer secrets
 │    ├── Audit              EventBridge bus -> encrypted log group (10 years) + archive
 │    └── DeniedAccessAlarm  many denied requests in a short time
 │
 ├── CareDesk-Stateless  application code (safe to deploy often)
 │    ├── Api                AppSync GraphQL API and its resolvers
 │    ├── AppFunction        S3 documents, secret demo, VPC probe
 │    ├── DataApiFunction    patients, appointments, wards, patient files (Aurora Data API)
 │    ├── AskAssistantFn     Amazon Bedrock (Claude) behind a guardrail
 │    └── AuditFailureAlarm  one audit record that could not be written
 │
 ├── CareDesk-Web        CloudFront + private S3 bucket for the Angular app, security headers
 │
 ├── CareDesk-GitHub     OIDC sign-in for GitHub Actions
 │    ├── DeployRole         only for the GitHub environment of this account
 │    └── PullRequestRole    read-only, for `cdk diff`; Dev only
 │
 └── CareDesk-DocDb      temporary DocumentDB lab, only with `-c docdb=true` (destroy after use)
```

- **Stateful vs stateless stacks:** Lambda deploys never touch the database, bucket, key or user pool.
- **Reusable constructs:** `AppFunction` (Node 22, esbuild, KMS-encrypted log group) and `DataApiFunction` (adds exactly `rds-data:ExecuteStatement` plus one DB secret).

## Stages: one code, two AWS accounts

| | Dev (default) | Prod (`-c stage=prod`) |
|---|---|---|
| Database, files, users, KMS key when the stack is deleted | Deleted | Kept (`RETAIN`) |
| Deletion protection on the database and user pool | Off | On |
| Database backups | 1 day | 7 days |
| CloudFormation termination protection (Stateful) | Off | On |
| Pull request role | Yes | No |

`lib/stage.ts` stops the run when the credentials belong to the other account. The Prod account id is not in
this public repository: it comes from `CAREDESK_PROD_ACCOUNT` or the git-ignored file `accounts.local.json`
(`{ "prod": "<account id>" }`).

Nothing is deployed to Prod yet.

## What is covered

| Area | What was built |
|---|---|
| IAM | Least-privilege roles per Lambda, no `*` actions; every `cdk diff` IAM table reviewed before deploy |
| Encryption | KMS key with a scoped key policy for CloudWatch Logs; SSE-KMS on S3; encrypted Aurora/DocumentDB storage |
| Networking | Private isolated subnets, security-group-to-security-group rules, VPC interface/gateway endpoints, no NAT gateway |
| Secrets | Generated in Secrets Manager; never in code, logs or environment values |
| Identity | Cognito login journey (temporary password, TOTP MFA challenges), JWT claims, Identity Pool role mapping |
| SQL | Schema design, foreign keys, JOIN / GROUP BY / subqueries, separate read-only and write DB users, parameterized SQL |
| NoSQL | DocumentDB inside the VPC with TLS, connection reuse, schema-less trade-offs |
| Audit | Who did what, allowed or denied, without patient data; no record means no answer (fail closed) |
| Monitoring | Alarms on many denied requests and on a failed audit write |
| CI/CD | GitHub Actions with OIDC, a diff that blocks data loss, one deploy role per account; the deploy workflow is next |
| Reliability | Retry on Aurora resume, `503` + `Retry-After` for temporary failures, typed error handling |
| Migrations | Versioned SQL migrations (`db/migrations`) and an idempotent DB user/grant script |
| GenAI | Amazon Bedrock with Claude via an Australian (geo) inference profile, scoped `bedrock:InvokeModel*` permissions, SaMD-style system prompt, guardrail with red-team tests |

## Project layout

```
bin/infra.ts            app entry: stacks, environment, tags
lib/stage.ts            dev or prod, and the wrong-account guard
lib/stacks/             stateful, stateless, web, GitHub and DocumentDB lab stacks
lib/constructs/         network, encryption, storage, auth, database, audit, alarms, API, web hosting, deploy role
lib/graphql/            schema and resolvers
lib/lambda/             Lambda handlers
lib/lambda/shared/      db.ts (Data API helper), http.ts (error responses), log.ts (structured logs), audit.ts, patient-access.ts (ward check)
db/migrations/          SQL schema and dummy seed data
scripts/                database setup, authorization and resolver tests, red-team, ci-diff.sh
test/                   unit tests that run in CI
notes/                  study notes and incident notes
TODO.md                 learning roadmap and progress log
```

## Commands

Prerequisites: Node.js, AWS CLI with a configured profile, CDK bootstrapped in the target account/region (`ap-southeast-2`).

```bash
npm install
npx tsc --noEmit                    # type-check
npm test                            # unit tests
npx cdk diff --all                  # review changes (read the IAM table)
npx cdk deploy --all                # deploy all Dev stacks
npm run db:migrate                  # apply SQL migrations
npm run db:users                    # create MySQL users and grants
npx cdk deploy CareDesk-DocDb -c docdb=true    # optional, paid lab
npx cdk destroy CareDesk-DocDb -c docdb=true   # remove the lab the same day
```

## Cost notes

- Aurora Serverless v2 auto-pauses to 0 ACU after 5 idle minutes.
- No NAT gateway; private Lambdas use VPC endpoints.
- DocumentDB and interface endpoints are billed hourly, so they live in a separate stack that is destroyed after each lab.
- Bedrock is billed per token; prompts and `max_tokens` are kept small.

## Roadmap

See [TODO.md](TODO.md). Next: the deploy workflow (merge to Dev, release tag and approval to Prod), the first Prod
deployment, and a rollback drill.
