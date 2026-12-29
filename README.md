# CareDesk: hands-on AWS serverless + Angular learning project

[![CI](https://github.com/ranavj/caredesk-aws-cdk/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/ranavj/caredesk-aws-cdk/actions/workflows/ci.yml)

A personal learning project: a small hospital-style "CareDesk" app built step by step, with security as the first feature.
Backend on AWS with the **AWS CDK (TypeScript)**, frontend in **Angular 22**.

> **Dummy data only.** No real patient or personal data is used anywhere. This is not a production system and is not a medical device.

## What the app does

- Sign in with Cognito and an authenticator app (TOTP MFA); staff and admin see different things
- Patient list and appointments over GraphQL (AppSync)
- Upload, list and download patient files with short-lived presigned links; staff only reach their own ward
- An audit record for patients, appointments, files and the assistant: if it cannot be written, the request is refused
- An AI assistant (Amazon Bedrock) behind a guardrail

## Repository layout

| Folder | What it is | Start here |
|---|---|---|
| [`infra/`](infra/) | AWS CDK app: VPC, KMS, S3, Cognito, Aurora, Lambda, AppSync, Bedrock, CloudFront | [infra/README.md](infra/README.md) |
| [`web/`](web/) | Angular PWA: sign-in, patients, files, assistant | [web/README.md](web/README.md) |
| [`docs/`](docs/) | Architecture diagrams | [docs/caredesk-vpc.html](docs/caredesk-vpc.html) |
| [`infra/notes/`](infra/notes/) | Study notes (Hinglish) and [incident notes](infra/notes/incidents/) from planned drills | [CI/CD and accounts](infra/notes/2026-12-29-cicd-multi-account-notes.md) |
| [`.github/workflows/`](.github/workflows/) | CI | [ci.yml](.github/workflows/ci.yml) |

## How the pieces fit

```
Browser ── CloudFront + S3 (web/)
   │  Cognito sign-in (SRP + TOTP MFA) → token with cognito:groups
   ▼
AppSync GraphQL API (infra/)
   │  @aws_auth group checks run before any code: staff / admin
   ▼
Resolvers → Lambda → Aurora Serverless (Data API)        AskAssistant → Bedrock Guardrail → Claude → Guardrail
               │
               ├─ S3 presigned links (patient files)
               └─ EventBridge → audit log
```

## From a change to production

```
feature branch → pull request → main → Dev account → release tag v1.0.0 → approval → Prod account
```

One branch, two AWS accounts, the same code. Only the data, users and keys are different.

| Step | How | Status |
|---|---|---|
| Pull request | Types, tests, builds, and a `cdk diff` that fails if data would be deleted or replaced | Working |
| Merge | A ruleset needs all three checks on an up-to-date branch | Working |
| Sign-in to AWS | GitHub OIDC, no stored keys; a pull request gets a read-only role | Working |
| Deploy to Dev | GitHub environment `dev`, only from `main` | Role ready, workflow next |
| Deploy to Prod | GitHub environment `production`, only from a `v*` tag, with an approval | Rules ready, nothing deployed yet |

Until the workflow exists, Dev is deployed from a laptop.

## Run it

```bash
# Backend (needs an AWS profile; review `cdk diff` before every deploy)
cd infra && npm install && npx cdk diff --all

# Frontend (reads the deployed stack outputs into a git-ignored config file)
cd web && npm install && npm run config && npx ng serve
```

## Tests

| Command | What it checks | In CI |
|---|---|---|
| `cd infra && npm test` | IAM permissions, who may use each GitHub role, Prod data protection, file access | Yes |
| `cd web && npm test` | Angular components and services | Yes |
| `cd infra && npm run eval:resolvers` | AppSync resolvers in the real APPSYNC_JS runtime | No |
| `cd infra && npm run test:authz` | Full staff/admin allow + deny matrix against the live API | No |
| `cd infra && npm run redteam` | Guardrail red-team cases | No |
