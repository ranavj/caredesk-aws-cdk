# CareDesk web

The Angular 22 app of [CareDesk](../README.md): sign-in with MFA, patients, appointments, patient files and the AI assistant.
It is a PWA: a banner offers a reload when a new version is ready.

> **Dummy data only.**

## Commands

```bash
npm install
npm run config      # reads the deployed stack outputs into git-ignored config files (needs an AWS profile)
npx ng serve        # http://localhost:4200; the docs bucket accepts no other local port
npm test            # unit tests (Vitest)
npm run build
npm run deploy      # upload the site to S3 and refresh CloudFront (Dev)
```

`npm run config` writes `src/app/amplify-config.ts`. It holds public ids, not secrets, but it is different for every account.

## Folders in `src/app`

| Folder | What it does |
|---|---|
| `auth/` | Cognito sign-in and the token |
| `api/` | GraphQL calls |
| `patients/`, `appointments/` | Lists; staff see their own ward |
| `files/` | Upload, list and download of patient files |
| `assistant/` | AI assistant |
| `update/` | "New version ready" banner |

## Good to know

- File names are never sent to the server: a name can contain patient data.
- Access is decided on the server. Hiding a button here is only for convenience.
