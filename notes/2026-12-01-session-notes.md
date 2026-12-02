# CareDesk: session notes (1 Dec 2026)

Learning project (personal AWS account, Sydney `ap-southeast-2`). AWS CDK (TypeScript).
Ye file ChatGPT ke saath sawaal-jawab ke liye reference hai. Koi password, token ya secret isme nahi hai.

---

## 0. Project ka current structure (context)

```
bin/infra.ts                 -> app entry: stacks banata hai, env (account + Sydney) pinned
lib/stacks/
  stateful-stack.ts          -> CareDesk-Stateful: VPC, KMS key, S3, Cognito, Aurora + secrets
  stateless-stack.ts         -> CareDesk-Stateless: 8 Lambda functions
  docdb-stack.ts             -> CareDesk-DocDb: temporary DocumentDB lab (flag: -c docdb=true)
lib/constructs/
  network.ts, encryption.ts, storage.ts, auth.ts, database.ts
  app-function.ts            -> standard Lambda (Node 22, 256 MB, KMS-encrypted log group)
  data-api-function.ts       -> Lambda + rds-data:ExecuteStatement + exactly one DB secret
lib/lambda/                  -> handlers (list-patients, add-patient, list-appointments, notes, ...)
lib/lambda/shared/           -> db.ts (query/execute + retry), http.ts (errorResponse), log.ts
db/migrations/*.sql          -> schema + dummy seed (npm run db:migrate)
scripts/db-users.ts          -> MySQL reader/writer users + grants (npm run db:users)
```

- **Stateful vs stateless:** data/identity wale resources (DB, S3, KMS, Cognito) alag stack mein, code (Lambdas) alag stack mein. Lambda deploy karte waqt DB ko chhua bhi nahi jaata.
- **Cross-stack references "weak" hain** (`cdk.json`: `@aws-cdk/core:defaultCrossStackReferences = weak`), yaani `Fn::GetStackOutput`. CloudFormation producer stack ko badalne se nahi rokta; kram ka dhyaan hamein rakhna hai.

---

## 1. Cognito: poora login safar (naye User Pool mein)

Refactor ke baad User Pool naya bana, isliye user `staff1@example.com` dobara banaya.

| # | Kya kiya (CLI) | Cognito ka jawab | Console status |
|---|---|---|---|
| 1 | `admin-create-user` (temp password, `--message-action SUPPRESS`) | user bana | Force change password |
| 2 | temp password se `admin-initiate-auth` | challenge `NEW_PASSWORD_REQUIRED` + `Session` | Force change password |
| 3 | `admin-respond-to-auth-challenge` (naya password) | 3 tokens | Confirmed |
| 4 | normal login | 3 tokens, koi challenge nahi | Confirmed |
| 5 | `associate-software-token` → `verify-software-token` → `admin-set-user-mfa-preference` | `SUCCESS` | MFA: TOTP |
| 6 | MFA user ka login | challenge `SOFTWARE_TOKEN_MFA` + `Session` | |
| 7 | 6-digit code | 3 tokens | |

**Key points**
- Login ek "baatcheet" hai: Cognito har baar ya to **tokens** deta hai ya ek **challenge** (agla sawaal). `Session` ~3 min valid; expire hone par `NotAuthorizedException: Invalid session`.
- **Groups code se bante hain** (`auth.ts` mein `addGroup`), **users runtime data hain** (CLI/app se).
- Pool mein MFA `OPTIONAL` hai: jisne MFA lagaya use challenge milta hai, baaki ko seedha tokens. Production mein `REQUIRED`.
- **3 tokens:** `IdToken` (kaun: email, `cognito:groups`), `AccessToken` (API ke liye entry pass, email nahi hota, `scope` hota hai), `RefreshToken` (naye tokens, 1 din). Access/ID token 30 min (`ExpiresIn: 1800`), `TokenType: Bearer`.
- Frontend `IdToken` ke `cognito:groups` se menu dikhata/chhupata hai, par ye **sirf UI ki suvidha** hai. Asli tala backend par (IAM role / API authorizer).
- Users banane ke liye password aur TOTP secret kabhi chat/screenshot mein nahi; shell variable mein `read -s` se.

## 2. Identity Pool: token se AWS ki temporary chaabi

- ID token Identity Pool ko diya (`get-id`, `get-credentials-for-identity`) → `ASIA...` temporary credentials (STS).
- Role mapping rule: `cognito:groups` CONTAINS `staff` → **StaffRole** (pehla match jeetta hai).
- Test (staff ki chaabi se): `notes/first.txt` padha ✅, `notes/` mein likhna ❌ AccessDenied, `hello.txt` (notes ke bahar) ❌ AccessDenied.
- Console: Cognito → Identity pools → Identity browser mein `staff1` ki identity.

---

## 3. Refactor ke baad saare tests (naye stacks par)

| Lambda | Test | Nateeja |
|---|---|---|
| ReadSecretFn | secret length | 200 (`secret read, length 32`) |
| ReadDoc / WriteDoc / DeleteDoc | 6 tests (`notes/*` andar haan, bahar mana) | 6/6 |
| VpcProbeFn | S3 haan, internet nahi | bug mila aur theek kiya (neeche) |
| ListPatients / ListAppointments | padhna | 200 |
| AddPatient | 201, list mein 4, bina naam 400 | pass |

### Bug 1: VpcProbe ko S3 par AccessDenied
- **Wajah:** naye bucket mein `hello.txt` **SSE-KMS** (DocsKey) se encrypted thi. S3 file kholne ke liye caller ke naam par KMS `Decrypt` maangta hai; VpcProbe role mein `kms:Decrypt` nahi tha.
- **Pehle kyun chalta tha:** purane bucket ki `hello.txt` KMS lagne se pehle upload hui thi (SSE-S3). "Taala badalne se purane dabbe nahi badalte."
- **Fix:** `key.grantDecrypt(vpcProbeFn)` (stateless-stack.ts).
- KMS ke liye VPC endpoint nahi chahiye: decrypt ki call S3 khud AWS ke andar se karta hai.

### Bug 2: AddPatient ne `500` diya
- Logs: `DatabaseResumingException`, Duration ~24 s. Aurora lambi neend (auto-pause) ke baad jaagne mein 30–60 s le sakta hai; retry budget (3 × 8 s) chhota pada.

---

## 4. Fix: DB jaagte waqt 503 (500 nahi)

- `shared/db.ts`: nayi class `DbUnavailableError`. Resume par 4 koshish, beech mein 6 s (~25 s, Lambda timeout 30 s ke andar). Phir bhi jaag raha ho to `DbUnavailableError` throw.
- `shared/http.ts`: `errorResponse(err, msg)`
  - `DbUnavailableError` → **503** + header `Retry-After: 30`, log level **WARN**
  - baaki sab → **500** `internal error`, log level **ERROR**
- Teeno DB handlers ka `catch` ab bas `return errorResponse(err, '<feature> failed')`.
- Galti pakdi: handlers mein purani `log('ERROR', ...)` line reh gayi thi (double log + 503 par bhi ERROR) aur message copy-paste (`'add patient failed'` list mein). Hataya.
- **Kyun:** 500 = bug, 503 = "abhi nahi, thodi der baad". Frontend 503 par loading dikha kar retry karega. WARN vs ERROR se CloudWatch alarm DB jaagne par jhootha nahi bajega.
- Live test: neend ke baad 200 in 17.6 s (retry kaafi pada). **503 wala raasta live test nahi hua** → baad mein Jest mock se (B10).

## 5. Fix: delete-doc.ts ka error leak
- Pehle: galti par poora AWS `error` object caller ko lautata tha, aur missing key par poora `event` log karta tha.
- Ab: shared logger, `AccessDenied` → **403** `access denied`, baaki → 500 `internal error`; detail sirf logs mein.
- Test: `hello.txt` delete → 403.

---

## 6. DocumentDB (MongoDB-compatible)

**Kyun:** clinical notes ka shape har baar alag (`vitals`, `labResults`...). Patients/appointments (pakka shape, relations) Aurora mein; notes DocumentDB mein.

**Aurora se farak (asli sabak)**

| | Aurora | DocumentDB |
|---|---|---|
| HTTPS Data API | haan (Lambda VPC ke bahar) | **nahi** → Lambda **VPC ke andar** |
| Password | Data API khud leta | Lambda khud leta → **Secrets Manager VPC endpoint** |
| Connection | HTTPS call | MongoDB driver + **TLS** (AWS CA bundle) |
| Auto-pause | 0 ACU | **nahi**, hamesha chalta (isliye usi din destroy) |

**Design**
- Alag temporary stack `CareDesk-DocDb`, `bin/infra.ts` mein `if (app.node.tryGetContext('docdb') === 'true')` ke peeche. `cdk deploy --all` se galti se nahi banega.
- Cluster: engine 5.0.0, `db.t4g.medium` × 1, private isolated subnet, encrypted, `DESTROY`.
- Secrets Manager **interface endpoint**: sirf 1 AZ (aadha kharcha), `privateDnsEnabled: true` (code mein kuch nahi badla), `open: false` (poore VPC ko nahi kholna).
- Security groups, dono `allowAllOutbound: false`:
  - NotesFnSg → DocDbSg : TCP 27017
  - NotesFnSg → endpoint SG : TCP 443
  - koi `0.0.0.0/0` nahi. `cluster.connections.allowDefaultPortFrom(lambdaSg)` ek line mein ingress + egress dono banata hai.
- SG reference (identity) CIDR (`10.0.0.0/16`, address) se behtar: sirf us SG wale resources andar aa sakte hain.
- Lambda internet par nahi ja sakti: SG egress sirf do SGs tak + isolated subnet mein internet route hi nahi.

**Handler `notes.ts`**
- `npm install mongodb`; esbuild ke liye driver ke optional add-ons `externalModules` mein (kerberos, snappy, zstd, socks, aws4, client-encryption, gcp-metadata).
- CA bundle `lib/lambda/certs/global-bundle.pem` (truststore.pki.rds.amazonaws.com) → `bundling.commandHooks.afterBundling` se zip mein copy → `tlsCAFile`.
- `MongoClient` handler ke **bahar** cache (warm invocations connection reuse; cold start ~3–8 s).
- Options: `tls: true`, `replicaSet: 'rs0'`, `readPreference: 'secondaryPreferred'`, **`retryWrites: false`** (DocumentDB support nahi karta).
- Actions: `add` (`insertOne`, 201, ObjectId) aur `list` (`find({patientId}).sort({createdAt:-1}).limit(20)`); validation 400; logs mein note ka text kabhi nahi (PHI), sirf id/patientId/count.
- Test: alag shape ke 2 notes add (201), list 2 (newest first), bina type/text 400.

**SQL vs Mongo**

| SQL | Mongo |
|---|---|
| table / row | collection / document |
| `INSERT INTO ... VALUES` | `insertOne({...})` |
| `SELECT ... WHERE ... ORDER BY ... LIMIT` | `find({...}).sort({...}).limit(n)` |
| `CREATE TABLE` pehle | collection pehle insert par khud banta |

Schema-less ka fayda: lachila. Khatra: galat/inconsistent data → validation code mein (Zod) ya JSON schema validator.

### Bug 3: Cross-stack dependency cycle
- `vpc.addInterfaceEndpoint(...)` endpoint ko **VPC wale stack (Stateful)** mein banata hai. Phir uske SG mein "allow from NotesFnSg (DocDb stack)" → Stateful ↔ DocDb gol chakkar (`DependencyCycle`).
- Fix: `new ec2.InterfaceVpcEndpoint(this, 'SecretsEndpoint', { vpc, ... })` taaki endpoint DocDb stack mein bane. Fayda: `cdk destroy CareDesk-DocDb` se endpoint bhi mitega.
- Niyam: `vpc.addX(...)` jaise helpers resource ko VPC ke stack mein banate hain.

### Cleanup
- `npx cdk destroy CareDesk-DocDb -c docdb=true` (usi din). Flag ke bina CDK ko stack dikhta hi nahi ("No stacks match").

---

## 7. Commands ke pattern jo baar-baar aaye

| Pattern | Matlab |
|---|---|
| `X=$(aws ... --query "..." --output text)` | command ka output variable mein |
| `--query "Stacks[0].Outputs[?OutputKey=='Name'].OutputValue"` | JMESPath: stack output ki value |
| `aws lambda invoke --function-name F --cli-binary-format raw-in-base64-out --payload '{...}' out.json` | Lambda chalana, JSON event bhejna |
| `> /dev/null`, `&&`, `;` | output chhupana / pichhla safal ho tabhi / bas ek ke baad ek |
| `| jq -c '.body[] | [.id, .name]'` | JSON se chuni hui fields, har row ek line |
| `read -s VAR` | secret chupke se type karna (screen par nahi) |
| `aws logs tail <group> --since 10m --format short` | Lambda logs dekhna |
| `npx cdk diff <Stack>` / `npx cdk deploy <Stack>` | sirf ek stack; `-c key=value` context flag |

---

## 8. Mujhse poochhe ja sakne wale sawaal (self-quiz)

1. Cognito `NEW_PASSWORD_REQUIRED` aur `SOFTWARE_TOKEN_MFA` challenge kab aate hain? `Session` kya hai?
2. ID token aur access token mein kya farak hai? Frontend ka group check security ke liye kaafi kyun nahi?
3. Identity Pool role mapping kaise kaam karta hai? Trust policy mein `aud` aur `amr` kya hain?
4. Nayi SSE-KMS file padhne par AccessDenied kyun aaya, jabki `s3:GetObject` tha?
5. 500 aur 503 mein farak? `Retry-After` kya karta hai? WARN vs ERROR log kyun?
6. DocumentDB mein Lambda ko VPC ke andar kyun jaana pada? Secrets Manager endpoint kyun chahiye?
7. SG-to-SG rule CIDR rule se behtar kyun hai? `allowAllOutbound: false` ka fayda?
8. `vpc.addInterfaceEndpoint` se cycle kyun bani, aur fix kya tha?
9. Mongo client ko handler ke bahar kyun rakha? `retryWrites: false` kyun?
10. Mehnge resource ko `-c docdb=true` flag ke peeche rakhne ka kya fayda hai?
11. Stateful aur stateless stacks alag karne ke 3 fayde batao. Weak cross-stack reference ka khatra kya hai?
12. Schema-less database ka ek fayda aur ek khatra?
