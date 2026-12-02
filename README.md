# CareDesk: hands-on AWS serverless learning project

A personal learning project: a small hospital-style "CareDesk" backend built step by step on AWS with the **AWS CDK (TypeScript)**, with a focus on security (least-privilege IAM, encryption, private networking) and on being able to explain every decision.

> **Dummy data only.** No real patient or personal data is used anywhere. This is not a production system and is not a medical device.

## Architecture

```
bin/infra.ts
 ├── CareDesk-Stateful   long-lived resources (data and identity)
 │    ├── Network     VPC: 2 AZs, public + private isolated subnets, no NAT, S3 gateway endpoint
 │    ├── Encryption  customer-managed KMS key (documents + CloudWatch Logs)
 │    ├── Storage     S3 bucket (SSE-KMS, SSL only, public access blocked) + demo secret
 │    ├── Auth        Cognito User Pool (TOTP MFA, groups) + Identity Pool (group -> IAM role)
 │    └── Database    Aurora MySQL Serverless v2 (auto-pause to 0 ACU, Data API) + reader/writer secrets
 │
 ├── CareDesk-Stateless  application code (safe to deploy often)
 │    ├── AppFunction x 5      S3 documents, secret demo, VPC probe
 │    ├── DataApiFunction x 3  patients / appointments through the Aurora Data API
 │    └── AskAssistantFn       Amazon Bedrock (Claude) assistant
 │
 └── CareDesk-DocDb      temporary DocumentDB lab, only with `-c docdb=true` (destroy after use)
```

- **Stateful vs stateless stacks:** Lambda deploys never touch the database, bucket, key or user pool.
- **Reusable constructs:** `AppFunction` (Node 22, esbuild, KMS-encrypted log group) and `DataApiFunction` (adds exactly `rds-data:ExecuteStatement` plus one DB secret).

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
| Reliability | Retry on Aurora resume, `503` + `Retry-After` for temporary failures, typed error handling |
| Migrations | Versioned SQL migrations (`db/migrations`) and an idempotent DB user/grant script |
| GenAI | Amazon Bedrock with Claude via an Australian (geo) inference profile, scoped `bedrock:InvokeModel*` permissions, SaMD-style system prompt (in progress) |

## Project layout

```
bin/infra.ts            app entry: stacks, environment, tags
lib/stacks/             stateful, stateless and DocumentDB lab stacks
lib/constructs/         network, encryption, storage, auth, database, app-function, data-api-function
lib/lambda/             Lambda handlers
lib/lambda/shared/      db.ts (Data API helper), http.ts (error responses), log.ts (structured logs)
db/migrations/          SQL schema and dummy seed data
scripts/                db-migrate.ts, db-users.ts
TODO.md                 learning roadmap and progress log
```

## Commands

Prerequisites: Node.js, AWS CLI with a configured profile, CDK bootstrapped in the target account/region (`ap-southeast-2`).

```bash
npm install
npx tsc --noEmit                    # type-check
npx cdk diff --all                  # review changes (read the IAM table)
npx cdk deploy --all                # deploy Stateful + Stateless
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

See [TODO.md](TODO.md): AppSync GraphQL API, Angular PWA, Bedrock Knowledge Base (RAG) and Guardrails, audit logging, CI/CD with GitHub Actions + OIDC.
