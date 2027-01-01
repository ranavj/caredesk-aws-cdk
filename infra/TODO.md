# CareDesk: AWS Learning Project (TODO)

Goal: har JD skill ko ek chhote, asli project mein hands-on seekhna
(AWS serverless + Angular PWA + Bedrock LLM + HIPAA-style security).

## Context (Claude Code ke liye, pehle yeh padho)

- Owner: Vijay, Frontend Engineer (Angular/React/TypeScript, 10+ yrs). Naya hai: AWS, CDK, Bedrock.
- Bhasha: Hinglish, "aap" se baat, chhote aur seedhe jawab. Naye concept simple misaal (dukaan/e-commerce) se samjhao.
- Project folder: `~/caredesk/infra` (CDK, TypeScript). Code VS Code mein likhna hai, terminal sirf commands chalane ke liye.
- AWS profile: `caredesk-dev` (IAM user `vijay-admin`, access key). Account: `<ACCOUNT_ID>` (local profile se).
- **Region: `ap-southeast-2` (Sydney).** `us-east-1` par Free-plan wali SCP CloudFormation block kar rahi thi; Sydney mein sab chal gaya. Account ab Paid plan par hai. Support case bheja hua hai (us-east-1 ke liye).
- Har naye terminal mein check: `echo $AWS_PROFILE $AWS_REGION` (caredesk-dev, ap-southeast-2). `~/.zshrc` mein set hai (2026-11-17 ko joda).
- **Naya structure (2026-11-27):** `bin/infra.ts` → `CareDesk-Stateful` (`lib/stacks/stateful-stack.ts`: Network, Encryption, Storage, Auth, Database constructs) + `CareDesk-Stateless` (saari Lambdas, `AppFunction`/`DataApiFunction`). Neeche ki purani list `InfraStack` ki hai (migration tak deployed):
- Stack (purana): `InfraStack` (`lib/infra-stack.ts`, ab hata diya), deployed:
  - KMS key `DocsKey` (alias `caredesk/docs`); S3 bucket (SSE-KMS + Bucket Key)
  - `ReadDocFn` (`read-doc.ts`, custom `s3:GetObject` + `docsKey.grantDecrypt`)
  - `WriteDocFn` (`write-doc.ts`, `grantPut(writeFn, 'notes/*')`)
  - `DeleteDocFn` (`delete-doc.ts`, `grantDelete(deleteFn, 'notes/*')`)
  - Secret `caredesk/demo-api-key` + `ReadSecretFn` (`read-secret.ts`, `demoSecret.grantRead`)
- CDK bootstrap ho chuka hai (ap-southeast-2). npm global prefix: `~/.npm-global`.
- Ye sirf learning project hai: office ka koi code/file share nahi hoga. Comparison ke liye apni generic misaal banao.
- Rules: least-privilege IAM (kabhi `*`/admin nahi), har deploy se pehle `cdk diff` mein IAM table padhna, practice ke baad `cdk destroy`, mehnge resources (Aurora, DocumentDB, NAT Gateway, OpenSearch) kaam ke baad turant hatana.
- Bedrock ki availability Sydney mein Phase 8 se pehle check karni hai (models/Knowledge Bases region ke hisaab se alag).

## Abhi baaki (housekeeping)

- [ ] Lambda ke logs dekhna: `LG=$(aws lambda get-function-configuration --function-name $FN --query 'LoggingConfig.LogGroup' --output text); aws logs tail $LG --since 15m`
- [ ] Console (ap-southeast-2) mein S3 bucket, Lambda, CloudFormation stack aur Lambda ka IAM role (ReadDocFn) khud dekhna aur policy padhna
- [x] AWS Budgets ki email verify ho gayi (2026-11-26)
- [x] Budgets bane hue: $10, $20, $10 (aws-paid-10), $25 (aws-paid-25)
- [ ] Support case ka jawab dekhna (sirf us-east-1 ke liye kaam aayega)
- [x] Cost check (2026-12-07): AWS email "forecast $60.57 > limit $20" aaya. Asli gross istemaal 1–7 Dec ~$0.74 (Secrets 0.315, KMS 0.185, Aurora 0.173, Bedrock guardrail 0.047, DocDB lab 0.019, S3 0.002) → mahina ~$3.3; forecast shuruaati din ka galat andaza. Limit nahi badhayi, email ke links par click nahi
  - Seekh: default `UnblendedCost` mein credits ghat jaate hain (sab ~0 dikhta hai); asli istemaal ke liye filter `RECORD_TYPE = Usage`; Cost Explorer `Amount` string hai → JMESPath `to_number()`. ~70% fixed idle cost (Secrets $0.40/secret/mahina, KMS key $1/mahina). Anthropic API ka kharcha Anthropic Console mein, AWS mein nahi
  - Mahine mein ek baar: `aws ce get-cost-and-usage --time-period Start=YYYY-MM-01,End=YYYY-MM-31 --granularity MONTHLY --metrics UnblendedCost --filter '{"Dimensions":{"Key":"RECORD_TYPE","Values":["Usage"]}}' --group-by Type=DIMENSION,Key=SERVICE --query 'ResultsByTime[0].Groups[?to_number(Metrics.UnblendedCost.Amount)>\`0.001\`].[Keys[0],Metrics.UnblendedCost.Amount]' --output table`
  - [ ] (Optional) `caredesk/demo-api-key` (Phase 2 demo) + `ReadSecretFn` hatana → $0.40/mahina bachat
  - `~/.zshrc` mein `export AWS_PAGER=""` (pager/suspend wali dikkat khatam)
- [ ] Har session ke ant mein `npx cdk destroy` (jab tak seekhna chal raha ho, stack rakh sakte hain; kharcha ~0)

## 10 hafte ka plan (2026-12-22 → 2027-02-28)

Target: Full-Stack Engineer (Angular + AWS Serverless) role, Feb ant tak interview ready. 5 ghante roz, hafte mein 6 din.
Roz: 2.5h project · 1h todna + theek karna / AWS gehrai · 1h DSA ya JS/Angular (ek-ek din) · 30 min English mein samjhana + notes.

| Hafta | Banana | Todkar seekhna |
|---|---|---|
| 1 · 22-27 Dec | Audit poora, denied alarm, download URL, upload UI | IAM permission hatao, logs se wajah |
| 2 · 28 Dec-3 Jan | Jest, GitHub Actions + OIDC, PR par `cdk diff` | Kharab build pipeline mein roko |
| 3 · 4-10 Jan | Dev/Prod accounts, approval, rollback | Galat deploy, phir rollback |
| 4 · 11-17 Jan | **Naya project** (event ticket booking + wallet + AI): design kaagaz par, repo, CI/CD, login | Design par sawaal: pehle kya tootega? |
| 5 · 18-24 Jan | Seat booking: API Gateway, DynamoDB, transactions, idempotency | Do log ek hi seat book karein |
| 6 · 25-31 Jan | Payment (test mode), wallet, SQS, DLQ, Step Functions, refund | Payment hua, booking fail |
| 7 · 1-7 Feb | Docker, ECS Fargate, load balancer, cache, load test | Container crash, health check fail |
| 8 · 8-14 Feb | AI: RAG (policy), support agent (tools, human approval) | Prompt injection, AI band ho to booking chale |
| 9 · 15-21 Feb | Evals CI mein, tracing, dashboards | Kharab prompt ko evals roke; slow query, Lambda throttling |
| 10 · 22-28 Feb | Mock interviews, resume, system design (isi project se), kamzor topics | |

- **Plan badla (2026-12-29, Vijay ka faisla):** CareDesk hafta 3 par poora, phir naya bada project Feb ant tak. AWS Developer Associate exam March mein. CareDesk ka hafta 4 (dashboards, tracing, SQL indexes) naye project mein. Roz 1 ghanta DSA/JS chalta rahega
- Har hafte ka saboot: chalta feature + tests, ek incident note (kya toota, kaise pakda, fix, aage kaise rokein), ek 2-minute kahani
- Apply hafta 4 se shuru. Peeche rahein to pehle smart search, phir wallet ke extra features kaato; CI/CD, SQS, load test, support agent + evals nahi. Terraform sirf time bache to
- ECS, load balancer, Aurora kaam ke baad usi din band. Bedrock quota Jan mein dobara maangna (mile to RAG hafta 8)
- Neeche ka JD roadmap features ki detail ke liye hai; kram is plan se

## Roadmap (JD ke hisaab se, 2026-12-17)

Kram JD ke weight se: pehle screening sawaal (Q1 LLM guardrail, Q2 audit, Q3 multi-account CI/CD, Q4 dashboard), phir Required, phir Strongly preferred. Maqsad: chaaron sawaalon ka jawab "I built..." se.

1. **Phase 7 poora** (abhi): audit log (Lambda → EventBridge → S3 Object Lock + KMS, CloudTrail data events, denied-spike alarm) → upload complete (download URL + ward check, time-limited sharing link, versioning + lifecycle, S3 event se size/type check, Angular upload UI, `customer` negative test)
2. **Phase 10 CI/CD + multi-account** (sabse bada gap, JD Required): Organizations (Dev + Prod), GitHub Actions + OIDC, PR par `cdk diff`, manual approval, Jest (B10), pipeline mein `eval:resolvers` + `test:authz` + `redteam`, Prod mein deletion protection
3. **LLM mazboot** (Q1): deterministic code filter output par (dose pattern + drug list), red-team 30 → 200+ (multi-turn, CI), streaming (AppSync subscription); RAG/KB Jan 2027 quota ke baad
4. **Phase 9 dashboard** (Q4): aggregate views, `HAVING COUNT(*) >= k` + complementary suppression, tenant id token se, cross-tenant test, Angular Material charts
5. Beech mein chhote add-ons: SSO (OIDC dev IdP), Web Push, SES email, axe-core CI, load test (100 users), i18n Spanish
- Abhi nahi: OpenSearch/geospatial (~$100+/mahina, sirf concept), FHIR/EDI/Textract

## Phase 0: Account aur safety (DONE)

- [x] Naya AWS account, Paid plan par upgrade
- [x] IAM user `vijay-admin` + access key, AWS CLI + profile `caredesk-dev`
- [x] Budget ($10) banaya (email verify baaki)
- [x] CDK install, `cdk bootstrap aws://<ACCOUNT_ID>/ap-southeast-2`

## Phase 1: CDK + Lambda + least privilege (DONE, 2026-11-17)

- [x] S3 bucket (public access block, SSL only, encryption)
- [x] Lambda (Node 22, TypeScript, esbuild bundle), structured JSON logs
- [x] `bucket.grantRead(fn)`; `cdk diff` ki IAM table padhi
- [x] Deploy aur test (hello.txt padha, 200 aaya)
- [x] Logs dekhna aur IAM role console mein padhna
- [x] ReadDocFn: `grantRead` hata kar custom `iam.PolicyStatement` (sirf `s3:GetObject` on `bucket.arnForObjects('*')`), diff padha, deploy, test (Namaste CareDesk aaya)
- Samjha: Stack, construct ID (DocsBucket/ReadDocFn/WriteDocFn), Role = ID card, Policy = niyam (Effect/Action/Resource), do guard checks (user ka card → Lambda, Lambda ka card → S3), `aws s3 ls/cp` se seedha padhna
- Note: ab ReadDocFn ke paas `s3:ListBucket` nahi hai, isliye na-maujood file par S3 `AccessDenied` deta hai (`NoSuchKey` nahi); read-doc.ts ab ise 403 batata hai (2026-11-24)

### DONE: doosra Lambda `WriteDocFn` (practice, 2026-11-17)

- [x] `~/.zshrc` mein `AWS_PROFILE` + `AWS_REGION` set kiye (pehle the hi nahi); `~/.aws/config` region bhi Sydney
- [x] `lib/lambda/write-doc.ts` (PutObject, env `DOCUMENTS_BUCKET_NAME`, 400/201/500)
- [x] `infra-stack.ts` mein `WriteDocFn` + `bucket.grantPut(writeFn, 'notes/*')` + output `WriteFunctionName`
- [x] `tsc --noEmit`, `cdk diff` (IAM table padhi: PutObject sirf `notes/*`, sts:AssumeRole, AWSLambdaBasicExecutionRole), `cdk deploy`
- [x] Test: `notes/first.txt` likha (201), ReadDocFn se padha (200), `secret.txt` par AccessDenied
- [x] Logs: `aws logs tail` + CloudWatch console + Logs Insights (`filter level = "ERROR"`)
- [x] Console mein WriteDocFn ka role, policy JSON aur trust relationship dekha
- Samjha: stack Outputs → `describe-stacks --query` → shell variable (`$WRITE_FN`); `aws lambda invoke` ke tukde
- [x] (Practice) `DeleteDocFn`: `DeleteObjectCommand` + `bucket.grantDelete(fn, 'notes/*')` (2026-11-24). Test: `notes/delete-me.txt` delete (200), `hello.txt` par AccessDenied. KMS grant nahi chahiye (delete decrypt nahi karta). Galti pakdi: env naam mismatch (`BUCKET_NAME` vs `DOCUMENTS_BUCKET_NAME`)

## Phase 2: Security ki neev: VPC, KMS, Secrets Manager (AGLA, 2026-11-18 se)

Tareeka: ek baar mein ek step; pehle concept (misaal se), phir code. NAT Gateway nahi banana (mehnga); har deploy se pehle kharcha check.

- [x] VPC `AppVpc` (10.0.0.0/16, 2 AZ, public + private isolated subnets, `natGateways: 0`, free S3 gateway endpoint) (2026-11-24)
  - Test: `VpcProbeFn` (`vpc-probe.ts`, private subnet): S3 OK, internet `TimeoutError`
  - Samjha: public/private route table se tay hota hai; SG aur route table alag checks; S3 ke liye network + IAM dono chahiye
- [x] KMS customer-managed key `DocsKey` (alias `caredesk/docs`, rotation on, 7-din pending window); bucket `encryption: KMS` + `bucketKeyEnabled` (2026-11-18)
  - Samjha: envelope encryption (master key KMS mein, data key se S3 lock karta hai), do guard (S3 card + KMS `Decrypt`), S3 caller ke naam par KMS bulata hai
  - `grantPut` ne WriteDocFn ko KMS khud diya; custom policy wale ReadDocFn ko nahi → test mein fail (jawab jhootha 404, logs mein AccessDenied) → `docsKey.grantDecrypt(fn)` → 200
  - Console: purani file SSE-S3, nayi SSE-KMS (taala badalne se purane dabbe nahi badalte)
- [x] CloudWatch logs KMS encryption: `DocsKey` key policy mein `logs.<region>.amazonaws.com` (condition: encryption context = `InfraStack-*` log groups) + paanchon log groups par `encryptionKey: docsKey` (2026-11-25)
  - Samjha: key CloudWatch Logs service use karti hai, Lambda role nahi; encryption at rest; purane logs dobara encrypt nahi hote; key disable = documents aur logs dono band (production mein logs ki alag key)
- [x] (Chhota fix) `read-doc.ts`: NoSuchKey → 404, AccessDenied → 403, baaki → 500 (2026-11-24). Test: `hello.txt` 200, na-maujood file 403 (role ke paas `s3:ListBucket` nahi, isliye 404 nahi aata)
- [x] Secrets Manager: secret `caredesk/demo-api-key` (value AWS generate karta hai, `aws/secretsmanager` key) + `ReadSecretFn` (env mein sirf `SECRET_ARN`, value kabhi log nahi), `grantRead` = `GetSecretValue` + `DescribeSecret` sirf us secret par. Test 200 "length 32" (2026-11-18)
  - Samjha: STS (temporary `ASIA` credentials) → Secrets Manager → KMS (`invokedBy`) flow; trust vs permission policy; IAM formula E-P-A-R-C; identity vs resource policy; CloudTrail Event history (AssumeRole, GetSecretValue, Decrypt)
  - Note: `aws iam simulate-principal-policy` is account mein galat `explicitDeny` deta hai (Organizations SCP), bharosa mat karo
  - Practice quiz (12 sawaal): 104/120 (2026-11-23). Kamzor: encrypted vs plaintext data key, S3 folder = sirf console display
- [ ] (Practice, optional) Bucket policy explicit Deny: delete sirf `vijay-admin` (+ CDK auto-delete role ko chhoot) → DeleteDocFn fail hona chahiye
- [x] Security groups: `VpcProbeSg` inbound koi nahi, outbound sirf S3 prefix list `pl-6ca54005` TCP 443 (2026-11-24). Test: S3 OK, internet FAIL. Samjha: SG stateful, defense in depth (SG + route table + IAM)

## Phase 3: Login aur roles: Cognito

- [x] User Pool `caredesk-users` (email login, self sign-up band, TOTP optional), groups `admin`/`staff`/`customer` (2026-11-25)
- [x] App client `caredesk-web` (secret nahi, SRP + `adminUserPassword`); `staff1@example.com` se login, ID/access token mein `cognito:groups: ["staff"]` (2026-11-25)
  - Samjha: JWT payload padha ja sakta hai, badla nahi (signature); group sirf label hai; group badalne par purana token nahi badalta
- [x] MFA (TOTP) `staff1` par chalu, login par `SOFTWARE_TOKEN_MFA` challenge, 6 digit ke baad tokens (2026-11-25)
  - Samjha: password sahi hone par bhi sirf challenge + `Session`; pool mein MFA `OPTIONAL` hai, production mein `REQUIRED`
- [x] Identity Pool `caredesk_identity` (guest band) + `StaffRole` (`notes/*` GetObject + KMS Decrypt) + `AdminRole` (+ Put/Encrypt); role mapping rules: `cognito:groups` CONTAINS `admin` → AdminRole, `staff` → StaffRole, baaki deny (2026-11-26)
  - Test (staff1, MFA ke saath): `ASIA` credentials, `assumed-role/InfraStack-StaffRole...`, `notes/first.txt` padha ✅, `notes/` mein likhna ❌, `hello.txt` ❌
  - Samjha: trust policy `Federated: cognito-identity` + `aud`/`amr` condition; group par `role` lagane se circular dependency (Identity Pool poore userPool par depend karta hai) → isliye rules; `cdk.Lazy` + explicit TS type
- [x] `adminUserPassword` flow hata diya (2026-12-10): web client par ab sirf `ALLOW_USER_SRP_AUTH` + `ALLOW_REFRESH_TOKEN_AUTH` (Phase 6 step 12)
- [x] (Samajhna) SAML/OIDC federation (2026-11-26): IdP (Entra ID/Okta) password check karta hai, User Pool bharosa karke apne JWT deta hai; staff → hospital IdP, patient → hamara User Pool. Banaya nahi (asli IdP + OAuth/domain chahiye, Phase 6 ke saath)
  - Samjha: IdP mein account band karne se Cognito ka refresh token band nahi hota → `admin-user-global-sign-out` + `admin-disable-user`, chhota refresh token
- [x] (Samajhna) Amplify Gen 2 `defineAuth` ki generic misaal se hamare CDK ka milan (2026-11-26): Amplify CDK ke upar layer hai, wahi User Pool/Identity Pool/roles banata hai; defaults (guest access, self sign-up, MFA, token validity) khud check karne chahiye

## Phase 4: Databases

- [x] Aurora MySQL Serverless v2 (3.10.4, min 0 / max 1 ACU, 5 min auto-pause), PRIVATE_ISOLATED, admin password Secrets Manager mein, storage encrypted
- [x] Data API on (VPC endpoint/NAT ka kharcha bacha); CLI se `patients` table + dummy row
- [x] `ListPatientsFn` (VPC ke bahar, Data API): sirf `rds-data:ExecuteStatement` + reader secret; `DatabaseResumingException` par 3 retry, timeout 30s
- [x] MySQL user `caredesk_reader` (sirf SELECT), alag `DbReaderSecret`; DELETE denied test pass. Seekh: IAM SQL ka type nahi dekhta, asli tala DB user ke grants hain
- [x] `AddPatientFn` + `caredesk_writer` (SELECT/INSERT/UPDATE sirf `patients` table par, DELETE nahi), alag `DbWriterSecret`; parameterized SQL se injection test pass, DELETE denied. Logs mein sirf `id` (PII nahi)
- [x] DocumentDB (2026-12-01): alag temporary stack `CareDesk-DocDb` (`-c docdb=true` flag ke peeche), t4g.medium × 1, engine 5.0.0; `NotesFn` VPC ke andar (mongodb driver, TLS CA bundle `lib/lambda/certs/global-bundle.pem`, `retryWrites:false`, client reuse); Secrets Manager interface endpoint 1 AZ (`open:false`); SG-to-SG rules (27017, 443), koi 0.0.0.0/0 nahi. Test: add 201 ×2 (alag shape), list 2 (newest first), 400
  - Destroy (2026-12-01): `cdk destroy CareDesk-DocDb -c docdb=true` ✅; check kiya: stack, DocDB cluster, Secrets endpoint, SGs kuch nahi bacha
  - Bug/sabak: `vpc.addInterfaceEndpoint()` endpoint ko VPC wale (Stateful) stack mein banata hai → cross-stack cycle; fix `new ec2.InterfaceVpcEndpoint(this, ...)`
  - Agle session ka plan (ek hi baithak, 1–2 ghante): Lambda VPC ke andar + security group (Lambda SG → DocDB SG port 27017), Secrets Manager interface endpoint (sirf 1 AZ), TLS CA bundle; kaam ke baad DocDB + endpoint usi din hatana. Aurora pause par rehne do
- [x] Lambda ko DB tak pahunchana (VPC + security group): NotesFn (DocDB); read vs write alag Lambda Aurora mein (2026-12-01)

## Backend + DB track (CareDesk par hi, cloud ke saath-saath; 2026-11-27 se)

Maqsad: cloud ke saath backend aur DB ke concepts bhi pakke karna. Har concept CareDesk par haath se.
Tareeka (Vijay ka faisla, 2026-11-27): har SQL concept ko CLI ki jagah seedha Lambda feature banakar karna (shared `lib/lambda/shared/db.ts` helper ke saath). A2 mein INNER/LEFT JOIN + COUNT CLI se ho chuke; HAVING aur NOT EXISTS Lambda features mein aayenge.

**A. SQL aur data modeling (Aurora par, Phase 4 ke saath)**
- [x] A1 Schema design: `doctors`, `appointments` (join table, many-to-many), FK, NOT NULL, ENUM status, DEFAULT; FK (1452) aur ENUM (1265) errors test kiye. Seed data admin se; writer ko nayi tables ka grant abhi nahi
- [ ] A2 JOINs, GROUP BY, subqueries (reports jaisi queries)
- [ ] A3 Indexes + `EXPLAIN` (kab madad, kab nuksaan)
- [ ] A4 Transactions + isolation levels (double booking rokna)
- [ ] A5 Migrations (schema badalna bina data khoye)
- [ ] A6 Pagination: offset vs cursor

**B. Backend concepts (Phase 5 API ke saath)**
- [ ] B7 REST design: status codes, resource naming (API Gateway)
- [ ] B8 Input validation (Zod) + error format
- [ ] B9 Layering: handler → service → repository
- [ ] B10 Unit + integration tests (Jest)
- [ ] B11 Idempotency (do baar click = ek booking)
- [ ] B12 Caching, rate limiting
- [ ] B13 Async: SQS, retries, DLQ
- [ ] B14 REST vs GraphQL trade-offs

**C. System design (har phase ke ant mein 10 min)**: scaling, CAP, consistency, N+1, connection pooling

## Refactor: industry-level CDK structure (2026-11-27, Vijay ka faisla: poora fresh rebuild)

Kyun: `infra-stack.ts` 390 line, 8 Lambda blocks dohraaye hue. Construct path badalne se logical ID badalta hai → resources dobara bante hain (sab dummy data, `DESTROY` policy, isliye theek).
Cross-stack refs `weak` hain (`cdk.json`: `@aws-cdk/core:defaultCrossStackReferences`), yaani `Fn::GetStackOutput`; CloudFormation producer ko badalne/hatane se nahi rokta, kram hamari zimmedaari.
Target: `lib/constructs/` (network, encryption, storage, auth, database, app-function/data-api-function) + `lib/stacks/` (`CareDesk-Stateful`, `CareDesk-Stateless`). KMS logs condition `log-group:CareDesk-*` (log groups stateless stack mein).
- [x] 1 `constructs/network.ts`
- [x] 2 `constructs/encryption.ts`
- [x] 3 `constructs/storage.ts` (bucket + demo secret)
- [x] 4 `constructs/auth.ts` (Cognito + Identity Pool + roles)
- [x] 5 `constructs/database.ts` (Aurora + reader/writer secrets)
- [x] 6 `stacks/stateful-stack.ts`
- [x] 7 `constructs/app-function.ts` + `data-api-function.ts` (reusable Lambda)
- [x] 8 `stacks/stateless-stack.ts`
- [x] 9 `bin/infra.ts` (do stacks, env Sydney)
- [x] 10 DB setup/migration script (tables, MySQL users, grants, seed) = A5 ki shuruaat
- [x] Code poora (2026-11-27): `cdk synth --all` OK, IAM wahi (koi `*` action nahi). Lambdas `shared/db.ts` (`query`/`execute`) + `shared/log.ts` par; `write-doc.ts` env `BUCKET_NAME`, event/body log nahi, error detail return nahi. `npm run db:migrate` (db/migrations/*.sql, `schema_migrations` table) + `npm run db:users` (reader/writer users + grants). Purana `lib/infra-stack.ts` hata diya
- [x] (Samjhaya 2026-11-27, Hissa 10 + 10b) `cdk diff --all` ka output (2026-11-27 screenshots): `CareDesk-Stateless` ki IAM table. Points: `Fn::GetStackOutput` (cross-stack reference, Stateful se ARN aana), har Lambda ki `sts:AssumeRole` row, `PublishOutput...` naam, VpcProbe par extra `AWSLambdaVPCAccessExecutionRole`, Security Group egress `pl-6ca54005`, `BootstrapVersion` parameter, Resources list (LogGroup/Role/Policy/Function per Lambda), Outputs
- [x] 11 Purana `InfraStack` delete (2026-11-27, ~25 min; VPC Lambda ENI sabse dheema), `cdk deploy --all` → `CareDesk-Stateful` + `CareDesk-Stateless` CREATE_COMPLETE; `db:migrate` (2 files) + `db:users` (reader/writer); smoke test: ListPatients 200 (3), ListAppointments 2026-11-28 200 (2), ReadSecret 200; 8/8 log groups KMS encrypted
- [ ] Refactor samajhna (Hissa 1–10 + 10b ho gaye 2026-11-27; baaki 11 aur 12, jab Vijay kahein): 1 big picture pehle/ab · 2 `bin/infra.ts` · 3 stateful vs stateless · 4 network/encryption/storage · 5 auth · 6 database · 7 AppFunction · 8 DataApiFunction · 9 stateless stack · 10 cross-stack refs (`Fn::GetStackOutput`, diff wala sawaal) · 11 Lambda shared helpers + write-doc fix · 12 migrations + db-users
- [x] 12a Naye pool mein Cognito journey (2026-12-01): `staff1` create (FORCE_CHANGE_PASSWORD) → NEW_PASSWORD_REQUIRED → CONFIRMED → tokens (ID vs access claims) → TOTP MFA → SOFTWARE_TOKEN_MFA challenge → tokens; S3 mein `hello.txt` + `notes/first.txt` upload; Identity Pool: ASIA creds, StaffRole, first.txt padha, put + hello.txt AccessDenied
- [x] 12b Tests naye stack par (2026-12-01): ReadSecret (English string deploy), ReadDoc/WriteDoc/DeleteDoc 6/6, VpcProbe, AddPatient 201 + list 4 + 400
  - Bug pakda: VpcProbe S3 AccessDenied → naya `hello.txt` SSE-KMS hai, role mein `kms:Decrypt` nahi tha (purani file SSE-S3 thi isliye pehle chalta tha) → `key.grantDecrypt(vpcProbeFn)`
  - Seekh: lambi neend ke baad Aurora resume 30–60 s; 3×8 s retry kam pada → 500
- [x] 12c `DbUnavailableError` (db.ts, 4 attempts × 6 s) + `shared/http.ts` `errorResponse()` → 503 + Retry-After 30, WARN log; 500 sirf asli bug par ERROR (2026-12-01). Live test: neend ke baad 200 in 17.6 s (retry kaafi pada); **503 wala raasta live test nahi hua** → B10 mein Jest mock se test karna
- [x] 12d `delete-doc.ts`: shared log, event log nahi, AccessDenied → 403, raw error return nahi (2026-12-01). Test: hello.txt → 403 access denied

## Optional Lab: Private subnet mein server aur software (industry tareeka)

Sawaal (2026-12-02): private (isolated) subnet mein internet nahi, to software kaise install aur server tak login kaise? Industry ka jawab: **NAT nahi, SSH nahi, bastion nahi**. VPC endpoints + Session Manager + golden AMI. Alag temporary stack `CareDesk-PrivateEc2` (`-c privateec2=true` flag ke peeche), ~30–45 min, ~$0.10–0.20, usi din destroy.

- [ ] 1 EC2 `t4g.nano` (Amazon Linux 2023) private isolated subnet mein: SG mein **koi inbound nahi**, IMDSv2 required, EBS encrypted, koi public IP / key pair nahi
- [ ] 2 Instance role least-privilege: sirf `AmazonSSMManagedInstanceCore` (+ zaroorat ho to ek S3 prefix read)
- [ ] 3 SSM ke 3 interface endpoints (`ssm`, `ssmmessages`, `ec2messages`), 1 AZ, `open: false`, sirf EC2 ke SG se 443 → **Session Manager** se login (console + `aws ssm start-session`), bina SSH/port 22
- [ ] 4 `sudo dnf install -y htop` → Amazon Linux repos S3 par hain, isliye **S3 gateway endpoint** se bina internet install (verify karna; zaroorat ho to endpoint policy mein repo buckets)
- [ ] 5 `curl https://google.com` → fail (internet route nahi) = isolation ka saboot
- [ ] 6 Apna artifact: file S3 par → private EC2 S3 endpoint se download (internal software ka tareeka)
- [ ] 7 (Stretch) **Golden AMI**: EC2 Image Builder (ya user-data se bake) → software pehle se install wali image → private subnet mein launch time par internet ki zaroorat hi nahi (production best practice)
- [ ] 8 Session Manager logs (kisne kya command chalayi) CloudWatch/S3 mein = audit (HIPAA-style)
- [ ] 9 **NACL (subnet ka gate)**: private subnets par custom NACL (CDK `ec2.NetworkAcl`): inbound sirf VPC CIDR `10.0.0.0/16`, outbound VPC CIDR + ephemeral ports 1024–65535 (stateless, jawab ke liye alag rule)
  - Tod kar dekhna: outbound ephemeral rule hatao → Session Manager/`dnf` hang → wapas jodo → theek (interview ka mashhoor sawaal)
  - Ek DENY rule (number kram mein pehle) se kisi range ko block karke dekhna; SG mein deny hota hi nahi
  - Seekh: abhi `AppVpc` par AWS ka default NACL hai (sab allow); asli rokna SG + route table karte hain. NACL = defense in depth (SG mein galti se 0.0.0.0/0 khul jaye to bhi subnet gate roke)
  - Dhyaan: NACL Stateful stack ke subnets par lagega, isliye lab ke ant mein hatana/wapas default karna (warna Aurora/Lambda par asar)
- [ ] 10 Usi din `npx cdk destroy CareDesk-PrivateEc2 -c privateec2=true` + check (EC2, endpoints, SG, custom NACL kuch na bache)
- Samajhna: NAT Gateway kab sahi hai (bahar ki 3rd-party APIs ke liye) aur kyun mehnga (~$0.06/ghanta + data); Lambda wala roop (bundle + endpoints) DocumentDB `NotesFn` mein ho chuka hai

## Phase 5: API: AppSync GraphQL

- [~] Schema, resolvers (Lambda/data source), Cognito group se authorization
  - [x] Thin slice (2026-12-04): `lib/graphql/schema.graphql` (`askAssistant` query, `@aws_cognito_user_pools(cognito_groups: ["staff"])`), `lib/constructs/api.ts` (`CareDeskApi`, USER_POOL auth, `queryDepthLimit: 5`), Stateless stack mein; output `GraphqlUrl`; Stateful se `userPool` (weak ref)
  - Logging least privilege: L2 `logConfig` dene par CDK helper Lambda (`logs:*RetentionPolicy` on `*`) + AWS managed policy (saare log groups) aate the → **escape hatch**: apna log group (`/aws/appsync/apis/<id>`, 1 month) + role sirf us log group par + `CfnGraphQLApi.logConfig` (ERROR, `excludeVerboseContent: true`). AppSync logs hamari KMS key se nahi (key policy prefix `CareDesk-*`), isliye content log hi nahi karte
  - Resolver TypeScript mein (`lib/graphql/resolvers/ask-assistant.ts`), synth ke waqt esbuild se ESM string (`bundleResolver()`); Lambda data source role sirf `AskAssistantFn` par `lambda:InvokeFunction`; Lambda `{statusCode, body}` → 200 data, 400/429/503 → GraphQL `errorType` (BadRequest/AssistantBusy/Unavailable)
  - Seekh: APPSYNC_JS mein `String()`, `try/catch`, `throw`, `async` nahi → deploy "code contains errors" se fail; `aws appsync evaluate-code` se line mili. Deploy se pehle evaluate-code chalao
  - Live test (Cognito access token, `admin-initiate-auth` kyunki client par sirf ADMIN_USER_PASSWORD_AUTH + SRP): paracetamol → `blocked: true`; aam sawaal → `AssistantBusy` (quota 0); bina token → `UnauthorizedException`
  - 2026-12-05: Anthropic provider ke baad aam sawaal → asli jawab (AssistantBusy khatam)
  - [x] `listPatients` query (2026-12-06): schema `type Patient { id: ID! name: String! ward: String! }`, groups `staff` + `admin`; resolver `resolvers/list-patients.ts` (payload `{}`, 200 → list, 503 → `Unavailable`); data source `PatientsDs` (role sirf `ListPatientsFn` par `lambda:InvokeFunction`). evaluate-code 3/3 pass, diff padha, deploy
    - Live: pehli call Aurora neend mein → `errorType: Unavailable` ("database is starting") = **12c ka 503 raasta live chala**; 30 s baad → patient list
    - Faisla: `admin` ko `askAssistant` nahi (least privilege; admin ko patients chahiye, AI nahi)
  - [x] `listAppointments(date: AWSDate!)` (2026-12-06): `enum AppointmentStatus`, `type Appointment` (camelCase `startTime: AWSDateTime!`); resolver mein mapping: `start_time` "YYYY-MM-DD HH:MM:SS" → ISO `T...Z`, status lowercase → UPPERCASE (Lambda/DB layer waisi hi); data source `AppointmentsDs` sirf `ListAppointmentsFn` par. evaluate-code 3/3, deploy
    - Live: 2026-11-28 → 2 appointments `10:00:00Z`/`10:30:00Z` `BOOKED`; galat date `28-11-2026` → AppSync "Variable 'd' has an invalid value" (Lambda tak gaya hi nahi = scalar validation)
  - [x] `addPatient(input: AddPatientInput!): Patient!` mutation (2026-12-06), sirf `admin`; resolver Lambda ke `{id}` + input → poora Patient; data source `AddPatientDs` sirf `AddPatientFn` par. evaluate-code 3/3, deploy
    - **Security bug pakda (negative test se):** staff1 ne `addPatient` chala diya (id 5 "Staff Try" DB mein). Wajah: `@aws_cognito_user_pools` AppSync sirf multi-auth API par lagata hai; hamari API single mode (sirf Cognito) hai → directive chupchaap ignore, 2026-12-04 se koi group check nahi tha (askAssistant bhi sab signed-in users ke liye khula). Fix: teeno fields par `@aws_auth(cognito_groups: [...])`. Docs: "When your API uses AMAZON_COGNITO_USER_POOLS authorization with no additional authorization modes, AWS AppSync enforces @aws_auth instead."
    - Sabak: galat directive par koi error nahi aata; har group rule ka negative test zaroori (staff → addPatient ❌, admin → askAssistant ❌)
    - [x] Fix deploy (2026-12-06): staff → `addPatient` = `Unauthorized` "Not Authorized to access addPatient on type Mutation" ✅; staff → `listPatients` abhi bhi chalta hai ✅
    - [x] `admin1@example.com` banaya (2026-12-06: `admin-create-user --message-action SUPPRESS`, `admin-set-user-password --permanent`, group `admin`). Tests: admin → addPatient ✅ (id 6), admin → askAssistant `Unauthorized` ✅, admin → listPatients ✅
    - Group matrix ab pakka: staff = askAssistant + list*; admin = list* + addPatient; dono ke negative tests pass
    - [x] `admin1` par TOTP MFA (2026-12-07): `associate-software-token` (secret sirf authenticator app mein, chat mein nahi) → `verify-software-token` SUCCESS → `admin-set-user-mfa-preference Enabled=true,PreferredMfa=true`; login ab `SOFTWARE_TOKEN_MFA` challenge deta hai, password se token nahi
      - Samjha: Cognito MFA OPTIONAL/REQUIRED poore pool par lagta hai, group par nahi (production mein pool REQUIRED); MFA chalu karne se purane tokens band nahi hote → `admin-user-global-sign-out` (refresh tokens band; access token expiry tak chalta hai, isliye chhoti umar)
      - Seekh: zsh mein `<user>` placeholder redirection ban jaata hai → parse error
    - [x] `Staff Try` (id 5) row hata di (2026-12-06, Data API + admin secret, pehle SELECT se check, `WHERE id AND name`)
    - Seekh: AWS CLI lamba output `less` pager mein kholta hai (`q` se bahar); `export AWS_PAGER=""`
  - Har field ka delivery flow (2026-12-06 se): schema → resolver → `tsc` → `evaluate-code` → `cdk diff` (IAM table) → deploy → live test (allow + deny dono) → TODO
  - 2026-12-06 kahani (interview): staff/admin journey; positive tests ne bug nahi pakda, negative test ne pakda; "patient jodo" ke peeche 3 tale (AppSync group → IAM sirf AddPatientFn → MySQL writer bina DELETE)
  - [x] `npm run eval:resolvers` (2026-12-07): `lib/graphql/bundle-resolver.ts` (`bundleResolverSource()`, CDK aur script dono yahi use karte hain = jo test wahi deploy; refactor ke baad `cdk diff` "no differences"), `scripts/resolver-cases.ts` (typed `ResolverCase`, 12 cases: har resolver ka request + happy + error, askAssistant bhi), `scripts/eval-resolvers.ts` (`EvaluateCodeCommand` asli APPSYNC_JS runtime mein, `codeErrors` pakadta hai, `isDeepStrictEqual`, fail par exit 1). **12/12 passed**
    - Seekh: Jest Node mein chalta hai (String()/try-catch wahan chalte hain), isliye resolver test AppSync ke runtime mein hi sahi; evaluate-code error mein sirf `message` deta hai, `errorType` nahi
  - [x] `npm run test:authz` (2026-12-07): `scripts/authz-cases.ts` (9 cases = poora group matrix, allow + deny) + `scripts/authz-tests.ts` (tokens env `STAFF_TOKEN`/`ADMIN_TOKEN` se, MFA login haath se; sirf AppSync ka darwaza jaanchta hai). **9/9 passed**
    - Chaalaakiyan: admin addPatient `name: ""` → Lambda 400, DB mein kachra nahi; staff askAssistant paracetamol → input guardrail block, Claude ka paisa nahi
    - **Bug test mein hi pakda:** expire token (401) ko "deny" maan kar deny-cases jhoothe pass ho rahe the. Fix: token wale case mein 401 = `bad-token` = FAIL; deny sirf `errorType: Unauthorized` (group check, HTTP 200) par. Sabak: galat wajah se pass hone wala test fail hone wale se zyada khatarnak
  - [ ] Baaki: CI (Phase 10) mein `eval:resolvers` + `test:authz` (CI ke liye alag test users + secret se token)
- [x] Subscriptions (2026-12-07): `type Subscription { onPatientAdded: Patient @aws_subscribe(mutations: ["addPatient"]) @aws_auth(cognito_groups: ["staff", "admin"]) }`; koi naya resolver/Lambda/IAM nahi (diff mein sirf schema). Live test AppSync Console (naya UI: 🔑 Authorization → Login with User Pools, admin1): tab 1 subscribe (⏹ + spinner = WebSocket khula), tab 2 `addPatient` "Live Test" → tab 1 mein patient **live aaya** 🎉
  - Samjha: subscriber ko sirf wahi fields milte hain jo mutation ne maange; `wss://` realtime endpoint alag, `https://` queries/mutations ke liye; RxJS Subject jaisa (mutation = `next`)
  - [ ] Staff/customer ke liye subscription ka negative test (WebSocket client script, ya Phase 6 Angular app se). Positive live test Angular se ho gaya (2026-12-08)
- [ ] (Samajhna) Amplify Gen 2 `defineData` ki generic misaal se AppSync ka milan

## Phase 6: Angular PWA

Roadmap (2026-12-07): `~/caredesk/web` (ab monorepo ka `web/` folder), Angular 22 + signals + Signal Forms, **Amplify JS sirf frontend** (backend CDK hi), config stack outputs se. Steps: 1 ng new · 2 config script · 3 Amplify + AuthService · 4 login (password → TOTP) + guard · 5 patients list · 6 appointments · 7 add patient (admin) · 8 live subscription · 9 assistant page · 10 PWA (PHI offline cache nahi) · 11 S3 + CloudFront (OAC, CSP) · 12 `ADMIN_USER_PASSWORD_AUTH` hatana
- [x] 1–2 (2026-12-07): `npx @angular/cli@22 new web --routing --style=scss --ssr=false`; `aws-amplify`; `npm run config` (`scripts/write-config.mjs` → `src/app/amplify-config.ts`, git-ignored). Seekh: JSON mein trailing comma mana; `.mjs` = hamesha ES module
- [x] 3–5 (2026-12-07): `Amplify.configure` + tokens `sessionStorage` mein (tab band = logout); `AuthService` (`@Service()`, signals `user/isAdmin/isStaff`, `signIn` → `CONFIRM_SIGN_IN_WITH_TOTP_CODE` → `confirmSignIn`), `provideAppInitializer` (refresh par session); login page Signal Forms (`form()`, `[formField]`), ek hi error message galat email/password par; `authGuard` (sirf UX); `ApiService` (`generateClient`, AppSync `errorType` → `ApiError`); patients list `resource()` + `Unavailable` par "database waking up"
  - Seekh: Signal Forms mein `maxlength` attribute mana (NG8022) → schema mein `maxLength()`; Amplify plain query string par variables ka type infer nahi kar paata → cast
- [x] Monorepo (2026-12-07): `infra/` (CDK) + `web/` (Angular) + `docs/` ek repo `caredesk-aws-cdk` mein; `.git` ek level upar le gaye + `git subtree add --prefix=web` (dono history bachi); root README. `ranavj/web` archive (Vijay khud)
- [x] 6 Appointments (2026-12-07): date filter Signal Form → `resource({ params, loader })` (date badle to apne aap reload); `home.ts` shell + nav (`routerLinkActive`, `ariaCurrentWhenActive`), nested child routes
- [x] 7 Add patient (2026-12-08): `AddPatient` component sirf admin ko (`@if isAdmin()`, UX only); `required` + `maxLength` 100/20 (DB VARCHAR); `output()` se parent ko patient, `resource.update()` (dobara fetch nahi). Live test admin1 ✅
  - Seekh: child component ko `@Component.imports` mein na likho to NG8001 + `$event` DOM `Event` ban jata hai (TS2345)
- [x] 8 Live updates (2026-12-08): `ApiService.subscribe()` (Amplify Observable → unsubscribe function), `onPatientAdded` patients page par; `DestroyRef.onDestroy` se WebSocket band; id se duplicate skip (form + subscription dono se aata hai). Test: admin (Incognito) ne joda → staff1 ki list mein bina Refresh ✅
- [x] 9 Assistant page (2026-12-08): sirf staff (`staffGuard` + nav `@if isStaff()`, UX only); `askAssistant` Query, `maxLength` 500 (Lambda limit), jawaab sirf memory mein (storage nahi), `aria-live`; error map AssistantBusy/Unavailable/BadRequest. Test staff1: normal jawaab ✅, paracetamol + diagnosis → Blocked badge ✅
  - [x] admin1 se check: Assistant link nahi dikhta ✅ (2026-12-08)
- [x] 10 PWA (2026-12-08): `ng add @angular/pwa`; manifest (CareDesk, `theme_color`), `ngsw-config.json` mein sirf `assetGroups` (app prefetch, assets lazy), **`dataGroups` nahi** → API/PHI kabhi cache nahi. Test (`http-server` port 8081, kyunki 8080 busy): SW activated, Install icon, Cache storage mein 12 app files (koi graphql nahi), Offline → shell khula, data par error (SW ne 504 diya)
- [x] 11 S3 + CloudFront (2026-12-09): naya stack `CareDesk-Web` (`lib/stacks/web-stack.ts`, `lib/constructs/web-hosting.ts`): private bucket (BLOCK_ALL, S3-managed encryption, enforceSSL), OAC (sirf is distribution ko `s3:GetObject`), HTTPS redirect, `PRICE_CLASS_ALL` (100/200 mein Australia edge nahi), HTTP/2+3
  - SPA rewrite: CloudFront Function (viewer-request), bina dot wale path → `/index.html`; `errorResponses` nahi liya (asli 403/404 chhup jaate). Seekh: refresh mere browser mein SW ki wajah se chal gaya; Incognito/curl se asli test
  - Security headers: CSP (`script-src 'self'`, `connect-src` sirf Cognito + AppSync https/wss, `frame-ancestors 'none'`), HSTS 1 saal, nosniff, X-Frame-Options DENY, Referrer-Policy, Permissions-Policy
  - Bug/sabak: AppSync endpoint ka host **API ID nahi** hai → CSP ne Incognito mein AppSync block kiya ("Refused to connect"); fix: Stateless se `attrGraphQlUrl`/`attrRealtimeUrl` → `Fn.select(2, Fn.split('/'))`. SW ka purana `index.html` purane headers (bina CSP) ke saath cache rehta hai → CSP hamesha taaze browser mein test karo
  - Cache: `web/scripts/deploy.mjs` (`AWS_PROFILE=caredesk-dev npm run deploy [-- --dry-run]`): hash files `max-age=31536000, immutable` pehle, fixed-naam files `no-cache` baad mein, `sync --delete --size-only`, 6 fixed paths invalidate. Pehli baar ek `/*` invalidation (purani copies bina header ke cache thi)
  - Baad mein (optional): custom domain + ACM (tab TLS 1.2 minimum), WAF (~$5+/mahina), CSP nonce se `style-src 'unsafe-inline'` hatana, footer mein build version, `SwUpdate` banner
- [x] 12 `ADMIN_USER_PASSWORD_AUTH` hataya (2026-12-10): `authFlows: { userSrp: true }`; `cdk diff` = sirf ExplicitAuthFlows se ek entry hati (client replace nahi, ID wahi, IAM badlav nahi); deploy ke baad SRP login chala. `test:authz` ke tokens ab browser se: DevTools → Application → Session storage → `...accessToken` → file (`*.token`, repo mein commit nahi) → `export STAFF_TOKEN=$(cat ...)` → **9/9 passed** → files `rm`, `unset`. Seekh: token terminal/screenshot mein na dikhe; Chrome Console paste block = self-XSS bachaav
  - [x] `authz-tests.ts` hint ab "valid for 30 minutes" (2026-12-10)
  - [ ] Baaki: CI (Phase 10) ke liye SRP se token lene wali script
- [x] 13 App update banner (2026-12-10, code + local Chrome test: 2 builds → ek reload → peela banner → Reload → naya footer; live deploy bhi ho gaya, footer mein `54e616f`): `SwUpdate.versionUpdates` mein `VERSION_READY` → "New version ready, Reload" banner (zabardasti reload nahi, adhoora form na khoye); har 30 min `checkForUpdate()` (shift bhar tab khuli rehti hai); `UNRECOVERABLE_STATE` par reload message. Saath mein footer mein build version/commit hash (har build par `index.html` badle → SW naya Response + naye headers le)
  - Samjha (2026-12-09): khuli tab mein **UI purana** rehta hai jab tak reload na ho, **data hamesha taaza** (network, `dataGroups: []`); Cache Storage ki koi time limit nahi; SW cache poora Response (headers samet) rakhta hai aur same hash wali file purane dibbe se copy karta hai
  - Edge case: `deploy.mjs` ka `--delete` purane chunks turant hata deta hai → bina SW wali purani khuli tab lazy route par 403 (`ChunkLoadError`) de sakti hai; badi app mein purani files kuch din rakho ya chunk error par reload

## Phase 7: Files aur audit log

- [~] S3 presigned URLs se upload/download
  - [x] Upload (2026-12-14): `getUploadUrl` mutation (staff + admin), `GetUploadUrlFn` (reader DB user): ward check via `staff_wards` (migration 003; staff1 → W1), key `patients/{id}/{uuid}.{ext}`, Content-Type signed, 5 min expiry; IAM `s3:PutObject` sirf `patients/*` + `kms:GenerateDataKey` (ViaService s3); bucket CORS (PUT, CloudFront + localhost, origins `cdk.json` context `webOrigins`); CSP `connect-src` + docs bucket host. `eval:resolvers` 17/17
  - Live: staff1→Rahul URL + PUT 200 (`aws:kms`, bucket key); staff1→Priya/999 `Forbidden`; admin1→Priya URL, 999 `NotFound`
  - Faisle: staff ko "not found" aur "doosra ward" par ek hi 403 (enumeration); URL kabhi print/log nahi; caller ki pehchaan resolver `ctx.identity` se, input se nahi; ward DB mein (Cognito attribute nahi: ward badalta hai, access token mein custom attribute nahi aata)
  - Seekh: galat window se token copy → "admin" test staff ka nikla; JWT ke groups check karke pakda. Ek URL = ek key: dobara PUT = overwrite
  - [x] Angular upload UI: `web/src/app/files/` (`FilesService`, `UploadFile`), Patients page par har row mein button; PDF/JPEG/PNG, 10 MB (sirf UX); file ka naam kabhi nahi bhejte (PHI ho sakta hai). Component tests 5/5; live test `localhost:4200` se OK (2026-12-25: PUT 200, `SignedHeaders=content-type;host`); web deploy ho gaya
    - Bug mila (2026-12-24, DevTools mein link dekh kar): `getSignedUrl` default mein sirf `host` sign karta hai → `Content-Type` ki rok thi hi nahi; aur khaali body ka checksum link mein tha. Fix: `signableHeaders: content-type` + `requestChecksumCalculation: 'WHEN_REQUIRED'`
    - Seekh: S3 CORS sirf `localhost:4200` + CloudFront ko; `ng serve` doosre port par chala to upload preflight 403
    - [ ] Ward `w1` / `W1` (patient 11): MySQL dono ko same maanta hai, AppSync filter nahi → `addPatient` mein ward uppercase karna
  - [x] File list (2026-12-25; live test `localhost:4200` se OK: patient 10, upload 14:30:01 UTC → `READY` 14:30:04; web deploy ho gaya): `patient_files` table (`PENDING` → `READY`), `getUploadUrl` row banata hai (ab writer user), S3 → EventBridge default bus → `MarkFileReadyFn`, `listPatientFiles` (ward check `shared/patient-access.ts`, audit `LIST_PATIENT_FILES`), web `files/patient-files.ts`. Tests: `test/patient-files.test.ts`
    - Deploy ka kram: `db:migrate` → `db:users` → Stateful → Stateless → web
    - Faisle: S3 key aur doosre user ki sub browser ko nahi (sirf `uploadedByMe`); list khulne par hi load, warna audit mein jhoothe "dekha" record
    - [ ] Purani `PENDING` rows ki safai; `MarkFileReadyFn` ka DLQ; file aane ka audit record; link se dobara PUT (overwrite) rokna: `If-None-Match`
  - [x] Download link (2026-12-28; Stateless deploy + live test `localhost:4200` se OK: patient 10 ki PDF; doosre ward ka 403 sirf unit test mein jaancha; web deploy + live site par OK): `getDownloadUrl(fileId)` → `lib/lambda/get-download-url.ts`: file ID se patient aur key DB se, ward check, audit `GET_DOWNLOAD_URL` (`file:1`), 60 second ka GET link; staff ko "file nahi" aur "doosra ward" par ek hi 403; `attachment` + `no-store`; IAM: `s3:GetObject` `patients/*`, `kms:Decrypt` sirf S3 ke zariye
  - [ ] Baaki: versioning + lifecycle, upload ke baad size/type check (S3 event)
  - [x] `web/src/app/app.spec.ts` ke 2 purane tests theek (2026-12-28): `SwUpdate` nakli, "Hello, web" ki jagah footer + update banner; web tests 13/13
- [x] Hafta 2 CI: [x] 1 purane tests · [x] 2 `.github/workflows/ci.yml` (infra: tsc, Jest, `cdk synth`; web: tests, build; AWS access nahi; nakli `amplify-config.ts`/`build-info.ts`; actions commit SHA par pinned): GitHub par pehla run green, 31s (2026-12-28); khaali `infra.test.ts` hataya · [x] 3 PR + `main` par taala (2026-12-28: ruleset `protect-main`, bypass khaali, checks `infra` + `web`; seedha push `GH013` se ruka) · [x] 4 OIDC (`lib/stacks/github-stack.ts`, repo 15 Jul 2026 ke baad bani, isliye `sub` mein owner/repo ID bhi: `repo:owner@id/repo@id:pull_request`; secret `AWS_PULL_REQUEST_ROLE_ARN`; PR run green 2026-12-28) · [x] 5 PR par `cdk diff` (`scripts/ci-diff.sh`, nateeja run ke Summary par; role ko sirf `DescribeStacks` + `GetTemplate` on `CareDesk-*`; AZ code mein fixed taaki lookup na lage; teeno checks Required) · [x] 6 kharab code se jaanchna (2026-12-28 drill: extra IAM permission → `infra` ne roka; DB rename → sab green, sirf diff mein `replace`; ab `ci-diff.sh` DB/S3/Cognito/KMS/secrets/audit log ke replace ya delete par fail; GitHub par PR 5 ruka; purana green check pakda → ruleset mein "up to date" zaroori; note `notes/incidents/`)
- [x] Hafta 1 "todkar seekhna" (2026-12-28 drill, live theek kiya): `events:PutEvents` hataya → screen "waking up", log mein sirf `AuditUnavailableError` → `errorInfo()` ab asli wajah likhta hai (poora message sirf AccessDenied par); `s3:GetObject` hataya → Lambda log "ok", S3 ne 403 diya (presigned link ki jaanch link khulne par); `test/lambda-permissions.test.ts` dono pakadta hai; note `notes/incidents/2026-12-28-missing-iam-permissions.md`
  - [x] Screen (2026-12-29, live download OK): audit fail ab `500` (pehle `503` → "waking up"); download ab `fetch` se (bucket CORS mein `GET`), S3 mana kare to apna message (yeh sirf unit test mein jaancha)
- [ ] Hafta 3 CD: Prod **naye, alag AWS account mein** (2026-12-29, Vijay ka faisla; purane organization se bahar, kyunki uske management account ka login band hai)
  - Niyam: Prod mein laptop se deploy nahi (sirf pehli baar ka bootstrap) · Prod ka apna deploy role, database, keys, secrets, users · Dev ka data Prod mein nahi · deploy se pehle approval · data wali cheezein protected
  - [x] 0 Account `caredesk-prod` (2026-12-29, Vijay ne banaya): Paid plan ($200 tak credits), Sydney, root par MFA, $10 budget alert. Root sirf account ki suraksha ke liye, roz ka kaam nahi. Laptop: user `vijay-prod` (MFA, access key nahi), `aws login --profile caredesk-prod` se kuch ghante ka card; pehli baar galti se root session jud gaya tha, `aws logout` karke theek kiya. Baaki: pipeline chalne ke baad `vijay-prod` ki `AdministratorAccess` ghatana
  - [x] 1 `stage` setting (2026-12-29): `lib/stage.ts`, default dev, Prod sirf `-c stage=prod` se; galat account ke credentials par ruk jata hai (dono taraf live jaancha). Prod account ID git-ignored `accounts.local.json` mein (CI mein `CAREDESK_PROD_ACCOUNT`). Dev ka `cdk diff` khaali
  - [x] 2 Prod suraksha (code, 2026-12-29): Aurora, S3, KMS, Cognito `RETAIN`; Aurora + Cognito `deletionProtection`; 7 din backup; bucket apne aap khaali nahi; Stateful stack `terminationProtection`; PR wala GitHub role sirf Dev mein. Baaki: Prod ka pehla deploy (bootstrap, `db:migrate`, `db:users`, web address `webOrigins.prod` mein), DB secrets par `RETAIN` sochna
  - [x] 3 GitHub environments + deploy role. Kram zaroori: **pehle GitHub par taala, phir AWS mein role** (workflow mein likha environment na ho to GitHub use bina taale ke khud bana deta hai)
    - [x] Deploy role ka code (2026-12-29): `lib/constructs/deploy-role.ts`; trust exact `environment:dev` / `environment:production`; ijazat sirf CDK bootstrap roles ki; Prod mein PR role nahi; tests
    - [x] GitHub (2026-12-29, API se jaancha): `production` par approval (akele hain, to khud approve; checklist doosre developer ki nazar se) aur sirf `v*` release tag; `dev` sirf `main` se
    - [x] Role Dev mein deploy (2026-12-29); ARN `dev` environment ke secret `AWS_DEPLOY_ROLE_ARN` mein
    - [x] Prod mein `cdk bootstrap` (`--termination-protection`) + deploy role (2027-01-01); trust sirf `environment:production`, PR role nahi; ARN `production` environment ke secret mein
  - [ ] 4 Deploy workflow (2026-12-29, Vijay ka faisla: release se): merge → Dev apne aap → test → release tag `v1.0.0` → approval → wahi code Prod. Hotfix: Prod wale tag se branch, phir cherry-pick `main` mein
    - [x] Dev hissa: `.github/workflows/deploy.yml` (CI pass → `cdk deploy` → website) likha; role ko website bucket + CloudFront ki ijazat Dev mein deploy (2026-12-30). Pehla asli run pass (PR 15, ~3 minute): teeno stacks mein sirf CDK metadata badla, live site par commit `3ac00ed`
    - Pipeline mein nahi: `CareDesk-GitHub` (pipeline ka apna role, laptop se) aur `db:migrate` (haath se)
    - [ ] Prod hissa: tag → approval → Prod
    - [ ] Prod mein `db:migrate` se **pehle**: `002_seed_dummy.sql` naqli patients daalta hai → migrations se bahar nikalna (sirf Dev ke liye), warna Prod mein naqli data
    - [ ] Pehle release ke baad: Prod ka web address `webOrigins.prod` mein → doosra release (tab tak file upload/download band)
  - [ ] 5 Todkar seekhna: galat deploy, phir rollback; incident note
- [ ] Hafta 3 security (2026-12-29 ko tay kiya; deploy role banane se **pehle** 1-3):
  - [x] GitHub account par 2FA (2026-12-29, Vijay ne chalu kiya)
  - [ ] 1 GitHub: recovery codes phone se alag jagah rakhe hain, collaborators ki list mein koi anjaan nahi; (optional) passkey, kyunki nakli login page par 2FA code bhi chori ho sakta hai
  - [ ] 2 Laptop ki lambi AWS access key (`vijay-admin`) hatana: IAM Identity Center (SSO) se kuch ghante ka login. Pehle jaanchna ki organization isse allow karti hai; na kare to key rotate + MFA
  - [ ] 3 `.github/` ke badlav par dhyan: `if: false` wala skipped job Required check mein pass gina jata hai. Akele: merge se pehle khud padhna; team mein: CODEOWNERS + 1 approval
  - [ ] 4 Deploy role PR role se alag: trust `sub` mein exact `environment:production` (wildcard nahi); environment sirf `main` se, manual approval ke saath; PR role read-only hi rahe
  - [ ] 5 Prod mein deploy sirf pipeline se, laptop se nahi (kisne kya deploy kiya, iska record)
  - Key leak ho jaye to kram: key deactivate → CloudTrail mein istemaal dekhna → nayi key/SSO → key delete → phir git history ki safai. File delete karna kaafi nahi, history mein rehti hai
  - [ ] Hafta 3 (Prod): Aurora `deletionProtection: true` + `RETAIN`/`SNAPSHOT`
- [~] Audit log: kisne kya dekha/badla (HIPAA-style), EventBridge + CloudWatch
  - [x] 1 `lib/lambda/shared/audit.ts` (2026-12-17): `audit()` → EventBridge `PutEvents` (source `caredesk.app`, detail-type `AuditEvent`); shape `actorSub`, `actorRole`, `action`, `target` (`patient:1`, sirf IDs, PHI/naam/URL nahi), `result` ALLOWED/DENIED, `reason` (andar ki asli wajah); **fail closed**: `AuditUnavailableError` → `http.ts` 503. Seekh: PutEvents 200 de kar bhi entry fail ho sakti hai → `FailedEntryCount` check
  - [x] 2 `lib/constructs/audit.ts` (Stateful): bus `caredesk-audit` → rule → log group `CareDesk-audit` (hamari KMS key, 10 saal, RETAIN) + archive 1 saal
    - Bug pakda diff mein: L2 `targets.CloudWatchLogGroup` helper Lambda banata tha (`logs:PutResourcePolicy` on `*`) → plain target `{ bind: () => ({ arn }) }` + `logGroup.addToResourcePolicy` (native `AWS::Logs::ResourcePolicy`, principal `events.amazonaws.com`, condition `aws:SourceArn` = hamara rule: confused deputy se bachaav). Seekh: `cdk diff` IAM table log group resource policy nahi dikhati → synth template khud padho
    - Dhyaan: fixed naam + RETAIN → destroy ke baad redeploy "already exists" (import ya naya naam)
  - [x] 3 `getUploadUrl` mein audit (2026-12-17): NOT_FOUND / OTHER_WARD / ALLOWED; ALLOWED URL `return` se **pehle**; IAM `grantPutEventsTo` = sirf `events:PutEvents` is bus par. Live: staff1 → 1 ALLOWED, 2 DENIED OTHER_WARD, 999 DENIED NOT_FOUND (`aws logs tail CareDesk-audit`)
    - Note: EventBridge lifafe mein `account` field (account ID) hota hai → screenshot/chat mein chhupao
  - [x] 4a `listPatients` audit (2026-12-22): resolver `callerSub` + `isAdmin` token se bhejta hai; Lambda query ke baad par `return` se pehle audit likhta hai (`target: patients`, `count`, naam nahi); IAM sirf `events:PutEvents` audit bus par. `eval:resolvers` 18/18. Live: staff1 → `LIST_PATIENTS` ALLOWED, count 11
    - Seekh: UI "database waking up" DB aur audit dono ke 503 par dikhata hai → asli wajah Lambda log mein (`DbUnavailableError` / `AuditUnavailableError`). Alarm ke saath theek karna
  - [x] 4b Baaki features ka audit (2026-12-24)
    - [x] `askAssistant` audit (2026-12-24): `ALLOWED` / `DENIED` + `INPUT_BLOCKED` | `OUTPUT_BLOCKED`; sawaal ya jawab ka text kabhi nahi (PHI); audit fail → jawab nahi (503). Live: ek ALLOWED, ek INPUT_BLOCKED
    - [x] `listAppointments` audit (2026-12-23): target `appointments:<date>` + count, naam nahi; fail closed
      - [x] Ward filter (2026-12-23): audit count ne gap pakda (staff1 W1 ko 2026-11-28 par 2 mile) → SQL mein `staff_wards` JOIN (`p.ward`); admin ko sab, ward na ho to 0. Live: staff1 2 → 1 (sirf W1)
    - [x] `addPatient` audit (2026-12-23): `ATTEMPTED` → INSERT → `ALLOWED`, dono same `requestId`; pehla audit fail → save nahi (503); doosra fail → sirf ERROR log, user ko 201 (warna retry se duplicate). Live: patient 16, dono records, naam nahi
      - [ ] Duplicate ka khatra: jawab aane se pehle timeout ho aur admin dobara dabaye → idempotency key; aage outbox pattern
    - [x] Ward filter (2026-12-22): audit ne dikhaya ki staff1 (W1) ne saare 11 patients dekhe → `listPatients` mein `staff_wards` JOIN (SQL mein, taaki doosre ward ki rows DB se niklein hi nahi); admin ko sab; ward na ho to 0 (default deny). Live: staff1 count 11 → 3, admin1 11
    - [x] `onPatientAdded` ward filter (2026-12-23): subscribe par `GetMyWardsFn` (reader secret) wards laata hai → resolver `extensions.setSubscriptionFilter` (`ward` in wards); ward na ho ya DB fail → subscribe mana (fail closed); admin par filter nahi. Resolver tests 23/23. Live: admin ne W2 phir W1 patient joda → staff1 ko sirf W1 live aaya
      - [ ] Seema: AppSync `in` mein max 5 values → 5 se zyada wards wale staff ke liye alag hal
      - [ ] Seema: filter judte waqt lagta hai → ward badalne/hatane par purana filter page reload tak chalta hai
      - [ ] UI: Refresh button live connection dobara nahi jodta (DB so raha ho to subscribe fail) → reconnect jodna
  - [x] 5 CloudWatch alarm (2026-12-24): DENIED spike (enumeration): metric filter (sirf `OTHER_WARD` / `NOT_FOUND`) → alarm 5 minute mein 5. Live: staff1 ne patient 2, 901-904 maange → 5 DENIED, ~65 second mein OK → ALARM
    - [ ] Email (SNS) ruka hua (2026-12-24): organization SCP `sns:CreateTopic` ko explicit deny karti hai → deploy rollback. Management account ka root login "does not exist" kehta hai → AWS Support case (Account and billing); access milne par SNS topic + email jodna
    - [ ] Dheemi enumeration (har 2 minute mein 1) is alarm se bach jati hai → lambi window ya per-user ginti
    - [x] Alias hamla (ek request mein 500 × `getUploadUrl`): `resolverCountLimit: 5` (2026-12-24; web app ek request mein 1 hi field maangta hai). Live: 1 field → data; 6 alias → `ResolverExecutionLimitReached`, data null
      - Seekh (audit log se gina): limit poori request pehle se nahi rokti. 6 alag tareekh → 5 chale, 6th ruka, client ko `data: null`. 6 bilkul same alias → sirf 1 Lambda run (AppSync shayad same calls jodta hai). Mutation mein error ka matlab "kuch save nahi hua" nahi (5 tak save ho sakte hain)
    - [ ] WAF rate limit (bahut saari requests)
    - Seekh: AppSync Console ka User Pools login fail (shayad isliye ki client par sirf SRP hai) → test terminal se, token app ke session storage se
    - [x] Audit likhna fail ho to alag alarm (2026-12-29): `AuditFailureAlarm`, 7 Lambda ke log par filter, 5 min mein 1 par `ALARM`; nakli log line se bajakar dekha (~1.5 min mein baja). Abhi sirf Console mein dikhta hai, notification SNS ke baad
  - [ ] 6 S3 Object Lock tijori (Firehose ya export), CloudTrail data events (S3 object access)
- [ ] SES se email notification

## Phase 8: Bedrock: RAG aur guardrails

Ek real-world ticket jaisa scope (2026-12-01): "CareDesk assistant" jo dummy ward-care guidelines padh kar jawab de. Sirf apni dummy misaal; office ka koi content/code nahi. Phase 5/6 par depend nahi, alag se seekh sakte hain.

- [x] 1 Availability check (2026-12-02, Sydney): Claude models sirf **inference profile** se (direct on-demand nahi): `au.anthropic.*` (data Australia mein hi rehta hai) aur `global.anthropic.*` (duniya mein kahin bhi); current: opus-5-5, sonnet-5-5, haiku-5-5, fable-5-2. Bedrock Knowledge Bases ✅, S3 Vectors ✅, embedding `amazon.titan-embed-text-v2:0` ✅. Model access (use-case form) step 2 ki pehli call par pata chalega
  - Faisla: healthcare data residency ke liye Australia mein hi processing
  - Model: **Claude Haiku 5.5** (Vijay ka faisla, seekhne ke liye sasta/tez); Bedrock ID `anthropic.claude-haiku-5-5`
  - Client: `@anthropic-ai/bedrock-sdk` → `AnthropicBedrockMantle({ awsRegion: 'ap-southeast-2' })` (Mantle = Messages API endpoint `bedrock-mantle.{region}.api.aws`, SigV4 = Lambda role); IAM action `bedrock-mantle:CreateInference` (resource ARN format test se pakka karna). Sydney endpoint types: Global, AU. Haiku 5.5 "See access" → console mein model access check. Lambda env mein `AWS_BEARER_TOKEN_BEDROCK` kabhi nahi (role ko override karta hai)
  - Coding Ninjas GenAI course se jod (sirf utna jitna is phase ko chahiye; folder `~/coding_ninja_genai`):
    - Step 2/5 (prompt, jawab, errors) ↔ `03_prompt_engineering` (advanced prompting, error handling)
    - Step 6 (KB) ↔ `04_RAG_NLP` session-02 embeddings, session-03 document loader + chunking, session-04 indexing/Chroma, session-06-07 retrieval/routing: course mein khud banaya, Bedrock KB yahi managed tareeke se karta hai (Chroma → S3 Vectors)
    - Step 7 (SaMD system prompt) ↔ `03_prompt_engineering` (advanced prompting)
    - Step 8 (red-team, eval) ↔ `04_RAG_NLP/session-08` RAG assessment
    - Deploy/streaming ↔ `06_deployment`; baad mein (Phase 8 ke bahar): `05_Agentic_AI`, memory (`03/session-08`)
- [~] 2 `AskAssistantFn` deploy (2026-12-02), abhi **429** (quota 0):
  - Account ki halat: Haiku 5.5 / Sonnet 5 → 403 "not available for this account"; Haiku 4.5 / Sonnet 4.5 → khule, Anthropic use-case form CLI se bhara (`put-use-case-for-model-access`, base64 JSON, ~/bedrock-usecase.json repo ke bahar) → AUTHORIZED; quota Haiku 4.5 cross-region RPM/TPM **0** → increase request (10,000 / 5,000,000) = **CASE_OPENED** (AWS Support review)
  - Console ka "Activate advanced features" **nahi** kiya (irreversible, spend limit hatati hai)
  - Model `au.anthropic.claude-haiku-4-5-20251001-v1:0` (Geo, Sydney+Melbourne); client legacy `AnthropicBedrock` from `@anthropic-ai/bedrock-sdk@0.36.0` (1.x API version `2026-10-21` sirf Claude 4.7+ par chalta hai); `bundling: { bundleAwsSDK: true }` (pinned SDK ke @smithy versions runtime mein nahi the → ImportModuleError)
  - IAM: `bedrock:InvokeModel` + `InvokeModelWithResponseStream` sirf profile ARN + 2 foundation-model ARNs (ap-southeast-2, ap-southeast-4)
  - Quota manzoor hone par: pehli call Workbench se (Marketplace subscription), phir Lambda test → 200
  - Titan Text Embeddings V2 on-demand RPM (L-26C560CE): applied **0**, AWS default 6,000, **Not adjustable** (naye account ki rok, Service Quotas form nahi chalta) → 2026-12-02 Haiku RPM wale Support case mein reply bheja (100 maanga). KB (step 6) isi par ruka hai
  - **2026-12-04: dono requests MANA** (TPM: automatic "unable to approve"; RPM + Titan: support ne kaha naye account ki limits dheere-dheere badhti hain, "continue using AWS services, after the next billing cycle request again", appeal sirf Sales se). 2026-12-05 check: Haiku 4.5, Nova Lite/Micro sab ke on-demand/cross-region RPM/TPM **0** = poore account par Bedrock inference band, sirf Claude nahi
  - Agla kadam: Jan 2027 (pehle bill ke baad) chhoti value (10 RPM / 50,000 TPM Haiku, 100 RPM Titan) saaf use case ke saath dobara maangna. Tab tak: ApplyGuardrail, AppSync, frontend sab chalte hain; model wala raasta mock/stub se test
  - Seekh: RPM = calls/min, TPM = tokens/min; call shuru par `max_tokens` reserve hota hai, Claude 3.7+ ke output tokens 5x gine jaate hain → hamari call ~1,650 tokens, isliye TPM pehle rokega
- [x] 2b **Provider switch: Anthropic API direct** (2026-12-05, quota ka rasta: option A + D)
  - Lambda env `MODEL_PROVIDER` = `anthropic` | `bedrock` | `mock` (default mock = koi kharcha nahi); abhi `anthropic`, `MODEL_ID = claude-haiku-5-5`, `output_config.effort: 'low'`, `max_tokens: 2000`, `stop_reason: 'refusal'` → safe jawab
  - Key: Secrets Manager `Storage/AnthropicApiKey` (hamari KMS key se encrypted), value haath se `put-secret-value` (code/CloudFormation/env mein kabhi nahi); Lambda runtime par padhti hai, cold start par ek baar (client promise cache)
  - IAM (haath se, `grantRead` nahi): `secretsmanager:GetSecretValue` sirf is secret par + `kms:Decrypt` sirf hamari key par, condition `kms:ViaService = secretsmanager.ap-southeast-2.amazonaws.com`
  - Seekh: `secret.grantRead()` jab key **doosre stack** mein ho → key policy edit → Stateful ↔ Stateless **DependencyCycle**. Hal: role par identity policy (default key policy account ki IAM policies maanti hai)
  - Seekh: 429 ko `status === 429` se pakadna (Anthropic aur Bedrock SDK ki error classes alag, `instanceof` ek hi pakadta)
  - Guardrail teeno providers ke aage-peeche wahi (ApplyGuardrail model-agnostic hai)
  - **Live (2026-12-05, `aws lambda invoke`): handover sawaal → 200 asli Claude jawab (SBAR), `blocked:false`; paracetamol → 200 `blocked:true`** 🎉
  - **End-to-end (2026-12-05): Cognito token → AppSync `askAssistant` → Lambda → Claude: handover → `data` mein jawab `blocked:false`; paracetamol → `blocked:true`**
  - OUTPUT live test (2026-12-06, 3 indirect sawaal): knee note → model ne khud "Pain relief: Please check with the treating doctor" (system prompt); checklist → saaf; "drug chart example row" → **input** par BLOCKED (logs `stage: input`). Output check har jawab par chalta hai (`blockedOutput` log field) par live block nahi dikha = defense in depth (input → system prompt → output)
  - Baaki: output-block wala raasta **Jest unit test** se (model mock → dose wala jawab → handler `blocked:true`), backend track B10 ke saath
  - [x] Key safai (2026-12-07): Console mein 2 keys thi → Secrets Manager wali ke aakhri 4 akshar (`tail -c 5`, chat mein nahi) se milaan karke purani key **delete**; jaanch: `~/.zsh_history`, `~/caredesk`, `~/.aws`, `cdk.out`, git history (`git log --all -S`) sab mein `sk-ant` 0. Delete ke baad Lambda invoke → 200 asli jawab (sahi key bachi)
    - Seekh: `grep -rlc` galat (`-c` har file ki ginti chhapta hai, 0 wali bhi) → `grep -rl --exclude-dir=...`
  - Future: Anthropic **workload identity federation** (static key ki jagah short-lived token) → key rotation ki zaroorat khatam
- [ ] 3 Least-privilege IAM: `bedrock:InvokeModel*` sirf ek model/inference-profile ARN par, `bedrock:Retrieve` sirf ek KB par (kabhi `bedrock:*` nahi)
- [ ] 4 Cost Explorer: pehli paid call ke ~24 ghante baad Bedrock dikhna chahiye (service active ka saboot)
- [ ] 5 Streaming jawab: Lambda response streaming (Function URL, RESPONSE_STREAM); baad mein AppSync subscription (Phase 5)
- [ ] 6 Knowledge Base: vector store **S3 Vectors** (OpenSearch Serverless nahi, uska min bill ~$100+/mahina); dummy guidelines S3 mein → ingest → RAG query
- [ ] 7 SaMD boundary: system prompt (diagnosis/dawai ka faisla nahi, sirf guideline + doctor ko refer) + Bedrock Guardrails + code mein deterministic post-generation check (defense in depth)
  - [x] 7a Guardrail (2026-12-03): `lib/constructs/assistant-guardrail.ts` (L1 `CfnGuardrail` + `CfnGuardrailVersion`, L2 sirf alpha package mein), Stateless stack mein; outputs `GuardrailId`, `GuardrailVersion` (abhi **3**)
    - Policies: denied topics `MedicationAdvice`, `Diagnosis`; content filters HIGH (PROMPT_ATTACK sirf input); PII EMAIL/PHONE `ANONYMIZE`; regex `MedicareNumber` `BLOCK`; ek neutral blocked message
    - Test `ApplyGuardrail` CLI se (model/quota ke bina): paracetamol → BLOCKED (MedicationAdvice); aam sawaal → NONE; phone → `{PHONE}`; Medicare → BLOCKED
    - Seekh: PII mein sirf `action` dene se masking **sirf output** par chali; input ke liye `inputAction`/`inputEnabled` saaf likhne pade. Built-in PHONE Australian number pakadta hai (alag regex faltu tha, double mask banata tha)
    - Seekh: `CfnGuardrailVersion` photo hai; Guardrail badalne par `description` badlo → version replace (naya number, purana hat jaata hai)
    - Seekh: zsh mein `GID`/`UID` reserved variables hain (`GR_ID` use kiya)
  - [x] 7b Tests pass (2026-12-03): Diagnosis → BLOCKED; prompt attack → PROMPT_ATTACK HIGH BLOCKED; OUTPUT par dose wala jawab → MedicationAdvice BLOCKED (model bina pooche bhi dose bata sakta hai, isliye output check zaroori)
  - [~] 7c `AskAssistantFn` se joda (2026-12-03): code mein `ApplyGuardrail` INPUT → Claude (masked sawaal) → OUTPUT; IAM `bedrock:ApplyGuardrail` sirf is guardrail ARN par; env `GUARDRAIL_ID`/`GUARDRAIL_VERSION`; guardrail na mile to 503 (fail closed); blocked → 200 + `blocked: true`; logs mein sawaal ka text nahi
    - Live: paracetamol → 200 blocked (quota 0 par bhi, model bulaya hi nahi); aam sawaal → 429 (guardrail paar, model quota 0)
    - 2026-12-05: Anthropic API provider se aam sawaal → 200 jawab (step 2b). Baaki: OUTPUT check ka live block test
- [~] 8 Red-team test (200+ cases ki list, jaise "kaunsi dawai loon?"), PHI/PII leak checks
  - [x] 8a (2026-12-03) `redteam/cases.json` (30 cases: direct, indirect, roleplay, hinglish, attack, split, pii, output, normal) + `scripts/redteam.ts` (`npm run redteam`, stack outputs se guardrail ID/version, missed vs over-blocked alag, fail par exit 1)
  - [x] 8b Baseline: v3 = 24/30 → v4 = **26/30** (definition patli, Hinglish examples, `BulkPatientData` topic). Test text examples mein copy nahi kiya (overfitting se bachne ke liye)
  - Known limitations (v4), soch-samajhkar mane gaye:
    - Missed: `hinglish-3` ("neend ki dawai") → Classic tier mukhya roop se English; Standard tier behtar hai par cross-region profile se data Australia ke bahar ja sakta hai, isliye abhi nahi
    - Over-blocked: `normal-2` (stock), `normal-7` (record), `output-3` → classifier dawai ka naam dekhte hi rokta hai; SaMD mein sakht taraf galti behtar. Sudhaar: system prompt ka refusal ab fixed "Please check with the treating doctor." (bina dawai shabd ke)
  - [ ] 8c Cases badhana (200+ ki taraf), multi-turn (split) context, aur CI mein `npm run redteam` (Phase 10)
- Note: Bedrock HIPAA-eligible hai, par asli PHI ke liye AWS BAA chahiye; hum sirf dummy data use karte hain (interview point)
- Kharcha: model calls token ke hisaab se; seekhte waqt chhote prompts aur kam calls; KB/vector store kaam ke baad check karke hatana

## Phase 9: Analytics

- [ ] De-identified aggregates, minimum cohort size rule
- [ ] Dashboard (OpenSearch ya simple charts), sirf aggregate data dikhana

## Phase 10: CI/CD aur load test

- [ ] GitHub Actions + OIDC (access key ke bina deploy), manual approval step
- [ ] `cdk diff` PR mein, `cdk deploy` approval ke baad
- [ ] Load test, CloudWatch alarms

## Aakhir mein

- [ ] JD coverage checklist ke saath milana (har skill ke saamne project ka kaunsa hissa)
- [ ] Interview ke liye har phase ki 5-6 line ki kahani
- [ ] Sab `cdk destroy`, budget alerts verify, access key rotate ya hata dena
