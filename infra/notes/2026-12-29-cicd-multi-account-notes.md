# CareDesk: CI/CD aur multi-account notes (28-29 Dec 2026)

Learning project, public GitHub repo, saara data dummy. Isme koi password, key, token ya account number nahi hai.
CI ki gehri details: [2026-12-28-week2-ci-notes.md](2026-12-28-week2-ci-notes.md)

---

## 0. ChatGPT ke saath sawaal-jawab kaise karein

Yeh poori file ChatGPT mein daaliye, saath mein yeh message:

```text
You are my senior DevOps interviewer and teacher. The attached notes describe what I built in my own learning project.
Speak simple Hinglish, but let me practise the final answer in English.

Rules:
1. Ask ONE question at a time and wait for my answer. Never show the answer first.
2. After my answer, tell me: what was right, what was missing, and a better 2-3 line English answer.
3. If I say "pata nahi", explain it with a small everyday example, then ask the same thing in another way.
4. Go in the order of the parts in section 12. Start easy: "what is it", then "why", then "what if it breaks".
5. Use only these notes for facts about my project. Section 10 lists what is NOT built yet: never say I built it.
6. After every 5 questions, give me a score out of 10 and list my weak topics.

Start with part A, question 1.
```

---

## 1. Poori kahani ek baar mein

CareDesk ek chhoti hospital app hai (Angular + AWS). Pehle code laptop se seedha AWS mein jata tha. Do din mein yeh badla:

1. **28 Dec dopahar, CI:** har code badlav apne aap jaancha jata hai. Galat ho to `main` mein ja hi nahi sakta.
2. **28 Dec shaam, IAM drill:** jaanboojhkar ek-ek permission todi, taaki logs se wajah dhoondhna aaye.
3. **29 Dec subah, sudhaar:** screen par sahi message, aur ek alarm jo audit band hone par bajta hai.
4. **29 Dec dopahar, Prod account:** Prod ke liye bilkul alag AWS account banaya.
5. **29 Dec shaam, CD ki neev:** code ko pata hai woh Dev mein hai ya Prod mein, GitHub par taale lage, aur GitHub ke liye deploy role bana.

**Abhi baaki:** deploy karne wali pipeline khud. Yani raasta aur taale ban gaye, gaadi abhi chalani hai.

---

## 2. Shabd jo baar-baar aate hain

| Shabd | Seedha matlab |
|---|---|
| **Branch** | Code **likhne** ki jagah (GitHub) |
| **Stage / environment** | Code **chalne** ki jagah (Dev, Prod) |
| **PR (Pull Request)** | "Mera code `main` mein lo" ki request |
| **CI** (Continuous Integration) | Code ko apne aap **jaanchna** |
| **CD** (Continuous Delivery/Deployment) | Code ko apne aap **deploy** karna |
| **Ruleset** | GitHub ka taala: `main` mein kya shart poori karke ja sakte hain |
| **IAM role** | AWS ka temporary ID card: iske do hisse, *kaun le sakta hai* aur *kya kar sakta hai* |
| **Trust policy** | Role ka "kaun le sakta hai" wala hissa |
| **OIDC** (OpenID Connect) | GitHub signed token se apni pehchaan deta hai, AWS temporary card deta hai. Koi key store nahi hoti |
| **`cdk diff`** | Deploy se pehle dikhata hai ki AWS mein kya badlega |
| **`cdk bootstrap`** | Naye account ki pehli taiyaari: CDK ke deploy wale roles aur bucket banata hai |
| **Release tag** | Code ki ek khaas photo ka naam, jaise `v1.0.0` |
| **Rollback** | Purane, chalte hue code par wapas jana |
| **Drift** | Console se haath se badlav, jo code mein nahi hai |

---

## 3. CI: PR kholte hi kya hota hai

```
Laptop: nayi branch → commit → push → PR
                                       ├─ infra     types, tests, templates bante hain?
                                       ├─ web       tests, Angular build
                                       └─ cdk-diff  AWS mein kya badlega? Data delete ho to fail
                                       ▼
Ruleset protect-main: teeno hare + branch taaza → tabhi merge
```

| Kya kiya | Kyun | Na karte to |
|---|---|---|
| Teen checks | Insaan bhoolta hai, machine nahi | Toota code `main` mein |
| Ruleset `protect-main` | Check sirf **batata** hai, ruleset **rokta** hai | Laal check ke saath bhi merge |
| "Branch up to date" zaroori | Check sirf usi `main` ke liye sach hai jis par chala | Purana hara check dhokha deta |
| `cdk-diff` mein data ka taala | Database ka naam badalna sahi code hai, par AWS use **replace** karta hai | Saara data gaya |
| OIDC, koi key nahi | Key chori ho sakti hai aur chalti rehti hai | GitHub se key leak = AWS account gaya |
| PR ka role sirf padhta hai | PR ka code review se **pehle** chalta hai | Koi bhi PR se AWS badal deta |

**Drill se seekha:** database ka naam badalne wali PR par **sab checks hare** the. Khatra sirf diff mein `replace` likha tha. Isliye: *hara check matlab "surakshit" nahi*.

---

## 4. IAM drill: ek permission hatao, wajah dhoondho

| | Case 1 | Case 2 |
|---|---|---|
| Hataya | `events:PutEvents` (audit likhna) | `s3:GetObject` (file padhna) |
| Screen | "Service waking up" (**jhooth**) | S3 ka XML error page |
| Lambda log | Sirf error ka naam, wajah nahi | "Sab theek" |
| Asli wajah | Hamara code AWS ka error nigal raha tha | Presigned link ki ijazat link **khulne par** jaanchi jati hai, banne par nahi |

**Kya sudhaara**

| Badlav | Kyun |
|---|---|
| Log mein asli wajah (poora message sirf AccessDenied par) | Database ke error mein patient ka data ho sakta hai, isliye sab kuch log nahi karte |
| `lambda-permissions.test.ts` | Permission galti se hate to CI mein hi pakdi jaye |
| Audit fail par `500` (pehle `503`) | `503` par screen "waking up" bolti thi |
| Download ab `fetch` se | User ko hamara message dikhe, S3 ka page nahi |
| Audit failure alarm | Audit band ho to 5 minute mein ek galti par bhi pata chale |

**Fail closed:** audit record na likh paye to data dete hi nahi. Hospital app mein "kisne kya dekha" ka record zaroori hai.

**Alarm Lambda ke log ko dekhta hai, audit log ko nahi:** audit toota ho to audit log khaali rehta hai, aur khaali log se alarm nahi bajta.

---

## 5. Multi-account: Dev aur Prod alag AWS accounts

**Sabse zaroori baat:** *branch ek hai (`main`), accounts do hain.*

| | Dev | Prod |
|---|---|---|
| Code | Wahi | Wahi |
| Data, users, passwords, keys | Apne (dummy) | Apne, shuru mein khaali |
| Toote to | Koi baat nahi, seekhne ki jagah | Asli user pareshan |
| Data delete ho sakta hai? | Haan | Nahi, protected |

**Alag account kyun, ek hi account mein do folder jaise kyun nahi?**

- Dev ki chaabi chori ho to Prod tak nahi pahunchti
- Dev mein galti se kuch delete ho to Prod ko asar nahi
- Bill alag dikhta hai
- Dono mein stack ke naam same reh sakte hain, takrate nahi

**Prod account mein kya kiya:** root par MFA, root ki koi key nahi, $10 ka budget alert, roz ke liye alag user `vijay-prod` (MFA ke saath, access key nahi), aur laptop par `aws login` se kuch ghante ka login.

Root ko roz istemaal nahi karte kyunki root ki ijazat kam nahi ki ja sakti.

---

## 6. Stage setting: code ko kaise pata ki woh Dev hai ya Prod

Jawab upar se neeche jata hai, jaise Angular mein parent se child ko `input()`:

| # | File | Kya |
|---|---|---|
| 1 | `bin/infra.ts` | `-c stage=prod` padhta hai. Kuch na likho to **dev** |
| 2 | `lib/stage.ts` | **Chowkidar:** AWS login usi account ka hai? |
| 3 | `bin/infra.ts` | `keepData: isProd` neeche bhejta hai |
| 4 | `lib/stacks/stateful-stack.ts` | Database, S3, KMS, Cognito ko deta hai |
| 5 | `lib/constructs/database.ts` | Istemaal: `RETAIN` ya `DESTROY` |

**Do alag cheezein, dono milni chahiye:** `--profile` batata hai *kis account ki chaabi*, aur `-c stage=` batata hai *kaunse niyam*.

| Stage | Chaabi | Nateeja |
|---|---|---|
| dev | Dev | ✅ |
| prod | Prod | ✅ |
| dev | Prod | 🛑 Ruk jata hai |
| prod | Dev | 🛑 Ruk jata hai |

**Default dev kyun?** Insaan bhoolega to nuksaan Dev mein ho, Prod mein nahi.

**Prod mein data ki suraksha**

| Setting | Kya rokti hai |
|---|---|
| `RETAIN` | Stack delete ho to bhi database, files, users, key bache rahein |
| `deletionProtection` | Database ya user pool ko seedha delete karne ki command |
| `terminationProtection` | Poora Stateful stack delete karna |
| 7 din ka backup | Galat data likh jaye to peeche jana |

`RETAIN` purana database bachata hai, par agar CloudFormation use *replace* kare to app **naye khaali** database se jud jayegi. Isliye `replace` dikhe to approve nahi.

Prod ka account number public repo mein nahi hai: laptop par git-ignored file `accounts.local.json`, ya variable `CAREDESK_PROD_ACCOUNT`.

---

## 7. Branch aur release ka tareeka

```
feature branches → main → DEV (apne aap) → test → tag v1.1.0 → approval → PROD
```

- **Ek hi `main`.** Har stage ki alag branch nahi, kyunki phir branches mein farq aa jata hai aur Dev mein jaancha code Prod wala code nahi rehta.
- **Version `v1.2.3`** = bada badlav . naya feature . bug fix
- **Kuch toota?** Pehle **rollback** (pichhla tag deploy), phir aaram se fix. Pehle user, phir wajah.
- **Hotfix:** jab `main` mein aadhe features hon, to Prod wale **tag** se branch → fix → `v1.1.1` → Prod, phir wahi fix **cherry-pick** karke `main` mein. Yeh bhoole to agle release mein bug wapas.
- **Aadha feature Prod mein?** **Feature flag**: code jata hai, switch band rehta hai.

*Kuch purani ya badi teams `develop`/`release`/`main` branches rakhti hain. Woh bhi chalta hai, par merge zyada karne padte hain.*

---

## 8. Deploy role aur GitHub environments: do guard

**Kahani:** office ka gate. Card par koi khud "Manager" likh le, tab bhi guard **apni list** se milaata hai. Workflow file = card. Environment ke niyam = guard ki list.

| GitHub environment | Kaunsa code | Approval | Kis account mein |
|---|---|---|---|
| `dev` | Sirf `main` branch | Nahi | Dev |
| `production` | Sirf `v*` tag | Haan | Prod |

**Do guard, dono chahiye**

| Guard | Kya dekhta hai |
|---|---|
| GitHub environment | Yeh code `dev` ya `production` naam istemaal kar sakta hai? |
| AWS trust policy | Token mein theek hamari repo aur wahi environment likha hai? |

**Hamla sochkar dekho:** koi PR mein workflow badalkar `environment: dev` likhta hai.

1. PR ka workflow merge se **pehle** chalta hai, isliye `main` ka taala yahan kaam nahi aata.
2. GitHub dekhta hai code `main` se nahi aaya → job **fail**, token banta hi nahi.
3. Woh `environment` line hata de → token mein `pull_request` → AWS sirf **padhne wala** role deta hai.
4. Woh niyam badalna chahe → niyam code mein nahi, GitHub **Settings** mein hain, sirf admin badal sakta hai.

**`protect-main` aur environment mein farq:** pehla `main` ke **code** ko bachata hai, doosra AWS **account** ko.

**Deploy role (`lib/constructs/deploy-role.ts`) kya kar sakta hai?** Khud kuch nahi. Sirf CDK ke teen roles ko bula sakta hai (`deploy`, `file-publishing`, `lookup`), aur asli kaam woh karte hain. Par **sach**: unke zariye yeh kuch bhi deploy kar sakta hai. Isliye asli suraksha *kaun use le sakta hai* aur *approval* hai.

**Pehla deploy laptop se kyun?** Pipeline ko andar aane ke liye role chahiye, aur role khud ko nahi bana sakta. Ise *bootstrap problem* kehte hain. Har account mein ek baar.

**Kram:** pehle GitHub par taala, phir AWS mein role. Workflow mein likha environment na ho to GitHub use **bina taale ke** khud bana deta hai.

**Secret:** role ka ARN `dev` environment ke secret `AWS_DEPLOY_ROLE_ARN` mein hai. Yeh password nahi hai, par isme account number hai, aur repo public hai. Dono environments mein **naam ek, value alag**, isliye workflow ek hi rahega (Angular ke `environment.ts` jaisa).

**Approve karne se pehle paanch sawaal**

1. Isme kya-kya ja raha hai?
2. Dev mein chala kar dekha?
3. Diff mein delete ya replace to nahi?
4. Nayi IAM ijazat to nahi?
5. Toota to wapas kaise jayenge?

---

## 9. Kaunsi PR mein kya hua

| PR | Din | Kya |
|---|---|---|
| 1-3 | 28 | CI, OIDC login, PR par `cdk diff` |
| 4, 5 | 28 | Drill ke liye jaanboojhkar kharab, merge nahi hui |
| 6, 7 | 28 | Data delete/replace par rok, CI notes |
| 8, 9 | 28 | Log mein asli wajah, permission tests, drill ka note |
| 10 | 29 | Sahi error message |
| 11 | 29 | Audit failure alarm |
| 12 | 29 | `stage` setting, Prod mein data ki suraksha, account ka chowkidar |
| 13 | 29 | Deploy role |

Tests: infra 33, web 14.

---

## 10. Abhi kya hai, kya nahi (interview mein sach bolna)

| Bana hua aur chal raha | Code taiyaar, par deploy nahi | Abhi bana hi nahi |
|---|---|---|
| CI ke teen checks, ruleset | Prod ki data suraksha | Deploy workflow (CD) |
| OIDC, PR ka read-only role | Prod ka deploy role | Release tag, asli rollback |
| Dev mein deploy role | | Prod mein koi bhi stack |
| GitHub par `dev` aur `production` ke taale | | Prod mein `cdk bootstrap` |
| Audit failure alarm (Dev) | | Alarm ka email |

**Jaani hui kamiyan**

- Akele hain, isliye approval bhi khud ka. Galat click rukta hai, chori hua account nahi.
- `v*` tag aise code par bhi lag sakta hai jo `main` mein nahi hai. Abhi yeh approver ko dekhna hai.
- Dev laptop par abhi bhi lambi chalne wali access key hai. Use bhi hatana hai.

---

## 11. Do minute ka English jawab

> "I set up CI/CD foundations for my AWS project. Every pull request runs type checks, tests and a CDK diff, and a ruleset blocks the merge unless all of them pass. GitHub signs in to AWS with OIDC, so there are no stored keys.
>
> Dev and Prod are separate AWS accounts that run the same code from one main branch. A stage setting decides how strongly data is protected, and a guard stops the run if the credentials belong to the wrong account.
>
> For deployment I use GitHub environments. Dev accepts only the main branch. Production accepts only release tags and needs an approval. In AWS, each account trusts only its own environment. So a pull request can change the workflow file, but it still cannot get deploy credentials.
>
> The deploy workflow itself is my next step."

---

## 12. Sawaal (jawab pehle khud dein)

**A. Basics**
1. Branch aur environment mein kya farq hai?
2. CI aur CD mein kya farq hai? Hamare paas abhi kya hai?
3. Check aur ruleset mein kya farq hai?
4. `cdk diff` kya batata hai, aur kya nahi batata?

**B. Login aur ijazat**

5. OIDC access key se behtar kyun hai?
6. IAM role ke do hisse kaunse hain?
7. PR wale role ko deploy ki ijazat kyun nahi?
8. Role ka ARN password hai? Phir secret mein kyun rakha?

**C. Multi-account**

9. Dev aur Prod alag account kyun?
10. Prod mein code jata hai, data kyun nahi?
11. `--profile` aur `-c stage=prod` mein kya farq hai? Dono na milein to?
12. Default stage `dev` kyun hai?
13. `RETAIN` aur `deletionProtection` mein kya farq hai?

**D. Release**

14. Har stage ki alag branch kyun nahi?
15. Prod toot gaya. Pehla kaam kya, aur kyun?
16. `main` mein aadhe features hain aur Prod mein bug hai. Kya karenge?
17. Paanch features mein se ek hi Prod mein chalu karna hai. Kaise?

**E. Hamla aur suraksha**

18. PR mein koi `environment: production` likh de to kya hoga?
19. `dev` se `main` wala niyam hat jaye to AWS bacha lega?
20. GitHub par taala pehle aur AWS mein role baad mein kyun?
21. Pehla deploy role laptop se kyun banaya?

**F. Debugging**

22. Screen "waking up" bol rahi thi, asli wajah kya thi?
23. Download fail hua par Lambda ka log theek tha. Kyun?
24. Audit alarm audit log ko kyun nahi dekhta?
25. Database ke aage `replace` likha hai aur developer kehta hai "bas naam badla". Approve karenge?

---

## 13. Jawab (baad mein dekhein)

| # | Chhota jawab |
|---|---|
| 1 | Branch: code likhne ki jagah. Environment: code chalne ki jagah |
| 2 | CI jaanchta hai, CD deploy karta hai. CI poora hai, CD ki neev bani hai |
| 3 | Check nateeja batata hai, ruleset merge rokta hai |
| 4 | Pichhle deploy se kya badlega. Console se haath ke badlav aur data ki galti nahi batata |
| 5 | Kuch store nahi hota; card thodi der ka aur sirf hamari repo ke liye |
| 6 | Trust (kaun le sakta hai) aur permission (kya kar sakta hai) |
| 7 | PR ka code review se pehle chalta hai |
| 8 | Nahi. Public logs mein account number chhupane ke liye |
| 9 | Chori ya galti ka asar ek account tak rahe |
| 10 | Dev ka data dummy hai; Prod ka apna asli data hota hai |
| 11 | Profile = kis account ki chaabi, stage = kaunse niyam. Na milein to chowkidar rokta hai |
| 12 | Bhoolne par nuksaan Dev mein ho |
| 13 | `RETAIN`: stack se hatne par cheez bachti hai. `deletionProtection`: seedhi delete command rukti hai |
| 14 | Branches alag ho jati hain; jo jaancha wahi Prod mein nahi jata |
| 15 | Rollback, kyunki user pehle; wajah baad mein |
| 16 | Prod ke tag se branch, fix, `v1.1.1`, phir `main` mein cherry-pick |
| 17 | Feature flag |
| 18 | GitHub job rok dega: PR `v*` tag nahi hai. Galat tag ho to approval rokega |
| 19 | Nahi, token sahi hoga. Isliye dono guard chahiye |
| 20 | Warna beech ke samay darwaza khula; GitHub anjaan environment bina taale ke banata hai |
| 21 | Bootstrap problem: pipeline ko andar aane ke liye pehle role chahiye |
| 22 | Audit likhne ki permission nahi thi; `503` ke do matlab the aur code asli error nigal raha tha |
| 23 | Presigned link ki ijazat S3 link khulne par jaanchta hai |
| 24 | Audit toota ho to audit log khaali rehta hai |
| 25 | Nahi. Naya khaali database banega; pehle migration ka plan |
