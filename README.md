# CareDesk: hands-on AWS serverless + Angular learning project

A personal learning project: a small hospital-style "CareDesk" app built step by step, with security as the first feature.
Backend on AWS with the **AWS CDK (TypeScript)**, frontend in **Angular 22**.

> **Dummy data only.** No real patient or personal data is used anywhere. This is not a production system and is not a medical device.

## Repository layout

| Folder | What it is | Start here |
|---|---|---|
| [`infra/`](infra/) | AWS CDK app: VPC, KMS, S3, Cognito, Aurora, Lambda, AppSync GraphQL, Bedrock Guardrails | [infra/README.md](infra/README.md) |
| [`web/`](web/) | Angular app: Cognito MFA login, patient list over AppSync (PWA in progress) | [web/README.md](web/README.md) |
| [`docs/`](docs/) | Architecture diagrams | [docs/caredesk-vpc.html](docs/caredesk-vpc.html) |

## How the pieces fit

```
Angular app (web/)
   │  Cognito sign-in (SRP + TOTP MFA) → token with cognito:groups
   ▼
AppSync GraphQL API (infra/)
   │  @aws_auth group checks run before any code: staff / admin
   ▼
Resolvers → Lambda → Aurora Serverless (Data API)        AskAssistant → Bedrock Guardrail → Claude → Guardrail
```

## Run it

```bash
# Backend (needs an AWS profile; review `cdk diff` before every deploy)
cd infra && npm install && npx cdk diff --all

# Frontend (reads the deployed stack outputs into a git-ignored config file)
cd web && npm install && npm run config && npx ng serve
```

## Tests

| Command | What it checks |
|---|---|
| `cd infra && npm run eval:resolvers` | AppSync resolvers in the real APPSYNC_JS runtime |
| `cd infra && npm run test:authz` | Full staff/admin allow + deny matrix against the live API |
| `cd infra && npm run redteam` | Guardrail red-team cases |
