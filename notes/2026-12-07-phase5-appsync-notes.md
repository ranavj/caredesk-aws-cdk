# CareDesk: Phase 5 notes, AppSync GraphQL API + tests (5–7 Dec 2026)

Learning project (personal AWS account, Sydney `ap-southeast-2`). AWS CDK (TypeScript).
Ye file ChatGPT ke saath sawaal-jawab ke liye reference hai. Koi password, token, account ID ya secret isme nahi hai. Saara data dummy hai.

---

## 0. Ek line mein

AI assistant ko Anthropic API par chalaya (Bedrock quota 0 tha), phir AppSync GraphQL API mein patients, appointments aur `addPatient` jode. Negative test se ek **asli security bug** pakda (group checks 2 din se lag hi nahi rahe the), use theek kiya, aur do test scripts banayi: `npm run eval:resolvers` (resolver logic) aur `npm run test:authz` (kaun kya kar sakta hai).

---

## 1. Request ki yatra (architecture)

```
Angular app (Phase 6 mein banega)
   │  Cognito login (password + MFA) → access token (cognito:groups: ["staff"] ya ["admin"])
   ▼
① AppSync: token check            token nahi / expire → HTTP 401
   ▼
② AppSync: group check (@aws_auth) group allowed nahi → errorType "Unauthorized" (Lambda chalti hi nahi)
   ▼
③ Scalar validation               AWSDate galat (28-11-2026) → "Variable has an invalid value"
   ▼
④ Resolver (APPSYNC_JS)           request(): GraphQL args → Lambda payload
   ▼
⑤ Lambda (Data API)               reader user: SELECT / writer user: INSERT (DELETE nahi)
   ▼
⑥ Aurora Serverless v2            so raha ho → Lambda 503 → errorType "Unavailable"
   ▼
④ Resolver response()             {statusCode, body} → GraphQL data ya error; DB shape → API shape
```

---

## 2. Schema aur group rules

```graphql
type Query {
  askAssistant(question: String!): AssistantAnswer!   @aws_auth(cognito_groups: ["staff"])
  listPatients: [Patient!]!                           @aws_auth(cognito_groups: ["staff", "admin"])
  listAppointments(date: AWSDate!): [Appointment!]!   @aws_auth(cognito_groups: ["staff", "admin"])
}
type Mutation {
  addPatient(input: AddPatientInput!): Patient!       @aws_auth(cognito_groups: ["admin"])
}
```

| Field | staff | admin |
|---|---|---|
| askAssistant | ✅ | ❌ (least privilege: admin ko AI nahi chahiye) |
| listPatients | ✅ | ✅ |
| listAppointments | ✅ | ✅ |
| addPatient | ❌ | ✅ |

Design faisle:
- `startTime: AWSDateTime!` camelCase (DB mein `start_time`); `enum AppointmentStatus { BOOKED DONE CANCELLED }` (DB mein lowercase)
- Mapping resolver mein: `"2026-11-28 10:00:00"` → `"2026-11-28T10:00:00Z"`, `"booked"` → `"BOOKED"`. Lambda/DB layer waisi hi rahi
- `addPatient` mein `input` type (kal naye fields judein to signature na badle); Lambda sirf `{id}` deti hai, resolver input jod kar poora `Patient` lautata hai
- Har Lambda ka alag data source = alag IAM role, sirf usi ek function par `lambda:InvokeFunction`

---

## 3. Security bug (sabse bada sabak)

- **Kya hua:** staff user ne `addPatient` chala diya, jabki sirf admin ko allowed tha.
- **Wajah:** schema mein `@aws_cognito_user_pools(cognito_groups: [...])` likha tha. AWS docs: *"AWS AppSync enforces @aws_cognito_user_pools only when your API uses additional authorization modes."* Hamari API mein sirf Cognito hai (single mode), isliye AppSync ne directive chupchaap ignore kiya. Koi error nahi, deploy theek, bas tala laga hi nahi tha. 2 din tak har signed-in user har field call kar sakta tha.
- **Fix:** `@aws_auth(cognito_groups: [...])`, jo single-mode Cognito API par lagta hai.
- **Kaise pakda:** positive tests (staff padh sakta hai) sab pass the; sirf negative test (staff jod nahi sakta) ne pakda.
- **Teen tale "patient jodo" ke peeche:** AppSync group → IAM (sirf AddPatientFn) → MySQL writer user (DELETE nahi).

---

## 4. Test scripts

### `npm run eval:resolvers` (12/12)
- Resolver ko AppSync ke **asli APPSYNC_JS runtime** mein chalata hai (`EvaluateCode` API, muft, read-only)
- Jest kyun nahi: Jest Node mein chalta hai, wahan `String()`, `try/catch` sab chalte hain; APPSYNC_JS mein nahi. Jest pass, deploy fail ho sakta tha
- `bundleResolverSource()` ek shared function: CDK construct aur script dono wahi bundle use karte hain = jo test wahi deploy (refactor ke baad `cdk diff` "no differences")
- Seema: `evaluate-code` error mein sirf `message` deta hai, `errorType` nahi

### `npm run test:authz` (9/9)
- Poora group matrix: har field × staff/admin/no-token, allow aur deny
- Tokens env (`STAFF_TOKEN`, `ADMIN_TOKEN`) se; MFA login haath se (script code nahi daal sakti)
- Chaalaakiyan: admin `addPatient` khaali `name` ke saath → Lambda 400, DB mein kachra nahi; staff `askAssistant` paracetamol → input guardrail block, Claude ka paisa nahi
- **Test ka bug:** expire token (HTTP 401) ko "deny" maan kar deny-cases jhoothe pass ho rahe the. Fix: token wale case mein 401 = `bad-token` = FAIL; deny sirf `errorType: Unauthorized` (HTTP 200) par

---

## 5. Anthropic provider switch (5 Dec)

- Bedrock par naye account ka quota 0 → Lambda env `MODEL_PROVIDER` = `anthropic` | `bedrock` | `mock`
- API key Secrets Manager mein (hamari KMS key se encrypted), Lambda runtime par padhti hai, cold start par ek baar
- `secret.grantRead()` ne Stateful ↔ Stateless **DependencyCycle** banaya (key doosre stack mein, key policy edit). Hal: role par identity policy, `kms:Decrypt` sirf `kms:ViaService = secretsmanager...` condition ke saath
- Guardrail teeno providers ke aage-peeche wahi (ApplyGuardrail model-agnostic)

---

## 6. Cost check (7 Dec)

- AWS email: "forecast $60.57 > limit $20". Asli gross istemaal 1–7 Dec ~$0.74 → mahina ~$3.3. Forecast shuruaati din ka galat andaza
- Default `UnblendedCost` mein credits ghat jaate hain (sab ~0); asli istemaal ke liye filter `RECORD_TYPE = Usage`
- ~70% fixed idle cost: Secrets $0.40/secret/mahina, KMS key $1/mahina

---

## 7. ChatGPT se poochne ke sawaal

**AppSync / GraphQL**
1. `@aws_auth` aur `@aws_cognito_user_pools` mein farq kya hai? Multi-auth (API key + Cognito) API mein kya badlega?
2. `userPoolConfig.defaultAction` ALLOW vs DENY: DENY rakhne ke fayde/nuksaan kya hain? Nested types (jaise `Patient.name`) par kya asar padta hai?
3. Mapping (snake_case → camelCase, DB date → ISO) resolver mein karna sahi hai ya Lambda mein? Industry mein kya chalta hai?
4. JS resolver vs VTL vs direct Lambda resolver: kab kaunsa?
5. Mutation se poora object lautana kyun achha hai (frontend cache, Apollo/Amplify)?
6. GraphQL `ID` hamesha string kyun hota hai, jabki DB mein number hai?
7. N+1 problem GraphQL mein kab aata hai, aur AppSync mein batch resolver se kaise bachte hain?

**Security / testing**
8. Galat directive ne koi error nahi diya. Aisi "silent misconfiguration" ko CI mein kaise pakdein (schema lint, policy-as-code)?
9. Authorization tests ke liye CI mein MFA wale users kaise handle karte hain (alag test users, Secrets Manager, OIDC)?
10. "Test galat wajah se pass hua" (false pass): isse bachne ke general patterns kya hain?
11. Field-level authorization (jaise staff ko patient ka phone na dikhe) AppSync mein kaise karte hain?

**Cost / ops**
12. AWS forecast shuruaati din mein itna galat kyun hota hai? Budgets vs project spend limit mein farq?
13. Secrets Manager ki jagah SSM Parameter Store (SecureString) kab sasta aur theek hai?
14. Aurora Serverless v2 auto-pause ke saath pehli call 503 deti hai: production mein ise kaise handle karte hain (min ACU, warmer, retry UI)?

**Interview**
15. Is hafte ki kahani 5–6 line mein kaise sunaun (STAR format)?
