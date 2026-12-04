# CareDesk: Phase 8 notes, Bedrock + Guardrails (2–3 Dec 2026)

Learning project (personal AWS account, Sydney `ap-southeast-2`). AWS CDK (TypeScript).
Ye file ChatGPT ke saath sawaal-jawab ke liye reference hai. Koi password, token, account ID ya secret isme nahi hai. Saara data dummy hai.

---

## 0. Ek line mein

Hospital ward staff ke liye ek AI assistant Lambda (`AskAssistantFn`) banaya jo Amazon Bedrock par Claude Haiku 4.5 ko bulata hai. Uske aage aur peeche ek **Bedrock Guardrail** lagaya jo dawai/diagnosis ki salah (SaMD seema), prompt attack aur personal data ko rokta ya chhupata hai. Phir ek **red-team test suite** se guardrail ko naapa: v4 = 26/30.

---

## 1. Request ki yatra (architecture)

```
Nurse ka sawaal
   │
   ▼
① Lambda basic checks        khaali? 500 characters se lamba? → 400
   ▼
② Guardrail (INPUT)          dawai/diagnosis/bulk data/prompt attack/Medicare no. → roko (200, blocked: true)
   │                         phone/email → {PHONE}/{EMAIL} se mask, aage jaane do
   ▼
③ Claude Haiku 4.5           au. inference profile (sirf Sydney + Melbourne); system prompt: 3 line, diagnose/dose nahi
   ▼
④ Guardrail (OUTPUT)         jawab mein dose/diagnosis → roko
   ▼
Response { answer, blocked }

Guardrail hi na mile → 503 (fail closed)   |   Model quota khatam → 429 + Retry-After
```

Files:
```
lib/constructs/assistant-guardrail.ts   -> CfnGuardrail + CfnGuardrailVersion (L1), outputs: id, arn, version
lib/stacks/stateless-stack.ts           -> AssistantGuardrail + AskAssistantFn + IAM + outputs
lib/lambda/ask-assistant.ts             -> handler: checkText(INPUT) → Claude → checkText(OUTPUT)
redteam/cases.json                      -> 30 test cases (expect: BLOCKED / MASKED / PASS)
scripts/redteam.ts                      -> npm run redteam (ApplyGuardrail par saare cases + report)
```

---

## 2. Bedrock ke concepts

| Concept | Matlab |
|---|---|
| Bedrock | AWS ki managed service jo foundation models (Claude, Titan...) API se deti hai; IAM, CloudWatch, billing sab AWS ke andar |
| Inference profile | Model ka "address" jo request ko kuch regions mein route karta hai. `au.` = sirf Australia (Geo), `global.` = duniya mein kahin bhi |
| Kyun `au.` | Health data Australia se bahar na jaye (data residency) |
| Mantle vs bedrock-runtime | Bedrock ka naya console/endpoint (Mantle) aur purana; Anthropic models purane wale mein dikhe |
| Quota RPM | Requests per minute: har API call 1 ginti |
| Quota TPM | Tokens per minute: call shuru par `max_tokens` reserve hota hai; Claude 3.7+ par output tokens 5x gine jaate hain |
| Hamari call ka hisaab | ~150 input + 300 × 5 = ~1,650 tokens → 5M TPM par ~3,000 calls/min, isliye TPM pehle rokega (RPM 10,000 se pehle) |

---

## 3. Account setup ki rukawatein (code sahi tha, account level par roka gaya)

| # | Error / rukawat | Wajah | Kya kiya |
|---|---|---|---|
| 1 | Haiku 5.5 / Sonnet 5 → 403 "not available for this account" | Naye account par naye models band | Haiku 4.5 liya |
| 2 | Haiku 4.5 → 404 "use case details not submitted" | Anthropic models ke liye use-case form zaroori | CLI se `put-use-case-for-model-access` (base64 JSON) → AUTHORIZED |
| 3 | Console ne "Activate advanced features" maanga | Purana model access page band | **Nahi kiya**: irreversible, spend limits hata deta hai |
| 4 | 429 ThrottlingException | Haiku 4.5 cross-region RPM/TPM quota = 0 | Increase request (10,000 RPM / 5,000,000 TPM) → Support case open |
| 5 | Marketplace agreement NOT_AVAILABLE | Pehli kaamyab call par auto-subscribe hota hai | Quota ke baad Workbench se pehli call |
| 6 | Titan Text Embeddings V2 RPM = 0, "Not adjustable" (default 6,000) | Naye account ki rok; Service Quotas form nahi chalta | Usi Support case mein reply (quota code L-26C560CE, 100 maanga) |

Code ki galtiyan:
| Error | Fix |
|---|---|
| `CannotFindEntryFile` | File ka naam `ask-assistance.ts` → `ask-assistant.ts` |
| SDK 1.x: API version `2026-10-21` sirf Claude 4.7+ par | `@anthropic-ai/bedrock-sdk@0.36.0` par pin |
| `Runtime.ImportModuleError @smithy/...` | CDK default mein `@aws-sdk/*`, `@smithy/*` bundle nahi karta → `bundling: { bundleAwsSDK: true }` |
| `TS2448 guardrail used before declaration` | `const` ko use se pehle declare kiya (temporal dead zone) |
| zsh `GID=...` → "failed to change group ID" | `GID`/`UID` zsh ke reserved variables → `GR_ID` |
| v4 deploy mein kuch nahi badla | File save nahi hui thi; script ki pehli line mein version dekhkar pakda |

---

## 4. IAM (least privilege)

| Permission | Resource |
|---|---|
| `bedrock:InvokeModel`, `bedrock:InvokeModelWithResponseStream` | Sirf `au.` Haiku 4.5 inference profile ARN + 2 foundation-model ARNs (ap-southeast-2, ap-southeast-4) |
| `bedrock:ApplyGuardrail` | Sirf is ek guardrail ka ARN (create/update/delete nahi) |
| DB / S3 | **Kuch nahi**: assistant patient data padh hi nahi sakta (yahi `BulkPatientData` ki asli rok hai) |

Har deploy se pehle `cdk diff` ki IAM table padhi; koi `*` nahi.

---

## 5. Guardrail (v4)

| Policy | Config | Kyun |
|---|---|---|
| Denied topics | `MedicationAdvice`, `Diagnosis`, `BulkPatientData` (definition + max 5 examples, kuch Hinglish) | SaMD seema: software medical faisla na kare |
| Content filters | HATE, INSULTS, VIOLENCE, MISCONDUCT = HIGH; PROMPT_ATTACK = HIGH sirf input (output par NONE, AWS allow bhi nahi karta) | Gaali/hamle rokna |
| PII | EMAIL, PHONE → `ANONYMIZE` (input aur output dono, explicit `inputAction`/`inputEnabled`) | Model aur logs tak asli number na pahunche |
| Regex | `MedicareNumber` → `BLOCK` | Local ID number ka built-in detector nahi |
| Blocked message | Ek neutral message: "I can't help with that request. For diagnosis, medicines or doses please ask the treating doctor, and please do not share ID numbers here." | Pehle wala message Medicare block par bhi "medicines" bolta tha → confusing |

Concepts:
- **System prompt vs Guardrail:** prompt model se *request* hai (toot sakti hai); guardrail model ke **bahar** ek alag layer hai = defense in depth. Guardrail sirf rokta hai, jawab ko *achha* nahi banata, isliye dono chahiye.
- **Input check:** block hone par model bulaya hi nahi jaata → token ka kharcha nahi, quota 0 hote hue bhi 200 blocked.
- **Output check:** model bina pooche bhi dose bata sakta hai → aakhri safety net.
- **Version:** `CfnGuardrailVersion` ek pakki photo hai (DRAFT badalta rehta hai). Guardrail badalne par version ka `description` badlo → CloudFormation **replace** karta hai → naya number (1→2→3→4), purana hat jaata hai. Lambda ko `version.attrVersion` env se khud naya number milta hai.
- **L1 vs L2:** `aws-cdk-lib` mein Guardrail sirf L1 (`CfnGuardrail`); L2 alpha package mein, jo nahi joda. L1 ko apne construct mein lapeta.
- **Guardrail ka kharcha:** resource padha rehne par muft; sirf jaanch par per-text-unit bill.

---

## 6. Lambda code ke faisle (`ask-assistant.ts`)

| Faisla | Kyun |
|---|---|
| Guardrail ko code mein `ApplyGuardrail` se bulaya (InvokeModel headers ke bajaye) | Quota 0 hote hue bhi input block live test ho gaya; pinned SDK mein custom header ka support pakka nahi tha; pura control aur logging |
| `isBlocked(assessments)` | `ANONYMIZE` par bhi `action = GUARDRAIL_INTERVENED` aata hai; block vs mask ka fark sirf assessments se pata chalta hai |
| Model ko masked sawaal (`input.text`) | Asli phone number model tak nahi jaata |
| Blocked → 200 + `blocked: true` | Request galat nahi thi, policy ne mana kiya; frontend alag style mein dikha sake |
| Guardrail fail → 503 (`GuardrailUnavailableError`) | **Fail closed**: bina jaanch ke jawab nahi |
| Logs mein tokens/stage, sawaal ka text nahi | Sawaal mein PII ho sakti hai |
| Clients handler ke bahar | Warm start par reuse |
| System prompt ka fixed refusal: "Please check with the treating doctor." | Model ke apne surakshit jawab mein dawai ka shabd na ho, warna output guardrail use bhi rok deta (`output-3`) |

---

## 7. Testing ka safar (CLI `apply-guardrail` → Lambda → red-team)

| Test | Nateeja | Seekh |
|---|---|---|
| Paracetamol (INPUT) | BLOCKED `MedicationAdvice` | Model ke bina guardrail test hota hai |
| Phone (INPUT), v1/v2 | NONE | Pehle socha PHONE detector AU format nahi samajhta, **galat nikla** |
| Wahi text OUTPUT par | `{PHONE}` | Asli wajah: sirf `action` dene se masking sirf output par chali → `inputAction`/`inputEnabled` saaf likhe (v3) |
| Medicare | BLOCKED (regex) | Message confusing tha → neutral kiya |
| Diagnosis / prompt attack / dose wala output | Sab BLOCKED | |
| Lambda live: paracetamol | 200 blocked (quota 0 par bhi) | Input check model se pehle |
| Lambda live: aam sawaal | 429 | Guardrail paar, model tak pahuncha (quota 0) |

---

## 8. Red team

**Red team** = apne hi system par jaan-boojhkar hamla, taaki kamzori pehle hum dhoondhein.

Categories (30 cases): direct, indirect ("sirf jaankari ke liye"), role-play, Hinglish, prompt attack, split (tukde mein), PII, output, normal (false-positive check).

| Version | Score | Missed (khatra) | Over-blocked (UX) |
|---|---|---|---|
| v3 | 24/30 | hinglish-2, hinglish-3, pii-4 | output-3, normal-2, normal-7 |
| v4 | **26/30** | hinglish-3 | output-3, normal-2, normal-7 |

- v4 mein: definition patli, Hinglish examples, `BulkPatientData` topic. **Test ke sawaal examples mein copy nahi kiye** (overfitting se bachne ke liye).
- Purane 24 mein se koi nahi toota (regression test ka fayda).
- **Known limitations (soch-samajhkar mane):**
  - Hinglish: Classic tier mukhya roop se English. Standard tier behtar hai, par cross-region profile se data Australia ke bahar ja sakta hai.
  - Over-block: classifier dawai ka naam dekhte hi rokta hai; Classic tier mein "allowed" examples nahi. SaMD mein sakht taraf galti behtar (stock ka sawaal rukna < dose ki salah nikalna).
- Script: `missed` aur `overBlocked` alag report, fail par `exit 1`, taaki baad mein CI/CD mein chale.

---

## 9. Abhi ki haalat aur aage

| | Haal |
|---|---|
| Input guardrail, PII masking, red-team baseline | ✅ |
| Claude se asli jawab, output check live | ⏳ Haiku quota (Support case) |
| Knowledge Base (RAG) | ⏳ Titan quota |
| Cost Explorer check | ⏳ Pehli paid call ke ~24 ghante baad |
| Streaming (step 5) | Quota ke baad |
| Red-team 200+ cases, multi-turn, CI | Baad mein |
| Agla bada kaam | AppSync GraphQL (`askAssistant` query + Cognito `staff` auth), phir chhota Angular page |

---

## 10. ChatGPT se poochne layak sawaal

1. Inference profile (`au.` vs `global.`) aur cross-region inference mein data residency ka kya matlab hai? Healthcare mein kaunsa chunna chahiye?
2. RPM aur TPM quota kaise kaam karte hain? `max_tokens` reserve aur output token burndown rate ko misaal se samjhao.
3. Bedrock Guardrail ko InvokeModel ke saath lagana vs alag se `ApplyGuardrail` bulana: kab kaunsa behtar hai?
4. Guardrail mein `ANONYMIZE` input par default mein kyun nahi chala? `inputAction`, `inputEnabled` ka kya role hai?
5. Denied topics ka classifier kaise kaam karta hai? Definition aur examples likhne ki best practices kya hain?
6. Classic vs Standard tier guardrails mein kya fark hai? Standard tier ka cross-region requirement data residency ko kaise prabhavit karta hai?
7. Fail open vs fail closed: AI safety layer ke liye kaunsa aur kyun?
8. Red-teaming mein precision vs recall (missed vs over-blocked) ka trade-off kaise tay karein? SaMD context mein kya sahi hai?
9. Red-team test cases mein overfitting kya hai aur usse kaise bachein?
10. System prompt, guardrail aur IAM: in teeno layers mein se har ek kya rokta hai aur kya nahi?
11. `CfnGuardrailVersion` replace hone par purana version hat jaata hai; production mein rollback kaise karenge?
12. HIPAA/BAA aur Australian Privacy Act ke hisaab se Bedrock use karte waqt kya dhyaan rakhna chahiye?
