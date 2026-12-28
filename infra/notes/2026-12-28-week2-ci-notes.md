# CareDesk: Hafta 2 notes, CI (28 Dec 2026)

Learning project (personal AWS account, Sydney `ap-southeast-2`), public GitHub repo.
Koi password, token, account ID ya secret isme nahi hai. Saara data dummy hai.

---

## 0. Ek line mein

Ab koi bhi code `main` mein tabhi jaata hai jab teen checks pass hon, AWS mein kya badlega ye merge se pehle dikhta hai, aur data mitane wala badlav apne aap ruk jaata hai. GitHub mein AWS ki koi key nahi rakhi.

**CI** = code ko apne aap jaanchna (ho gaya). **CD** = code ko apne aap deploy karna (Hafta 3).

---

## 1. Poora flow

```
Laptop: nayi branch → commit → push
   ▼
Pull Request
   ├─ infra     type check → 16 unit tests → cdk synth        (AWS access nahi)
   ├─ web       13 unit tests → Angular build                 (AWS access nahi)
   └─ cdk-diff  GitHub ka signed token → AWS role (15 min, sirf padhna)
                → deployed template se tulna → Summary page
                → data wali cheez delete/replace ho to ❌
   ▼
Ruleset `protect-main`: teeno ✅ + branch naye `main` ke barabar?
   ├─ nahi → merge band
   └─ haan → merge
   ▼
Deploy: abhi haath se `cdk deploy` (Hafta 3 mein GitHub karega, manzoori ke baad)
```

---

## 2. Kya-kya kiya

| Step | Kya banaya | Kyun |
|---|---|---|
| 1 | Purane toote tests theek kiye | Pehle se laal test ho to CI ka koi matlab nahi |
| 2 | `.github/workflows/ci.yml`: `infra` aur `web` jobs | Har push par wahi jaanch, chahe koi bhoole |
| 3 | Ruleset: PR zaroori, force push aur `main` delete band, Owner ke liye bhi | Bina jaancha code `main` mein na jaye |
| 4 | OIDC: `CareDesk-GitHub` stack | AWS mein sign-in, bina stored key ke |
| 5 | PR par `cdk diff` (`scripts/ci-diff.sh`) | Merge se pehle dikhe ki AWS mein kya badlega |
| 6 | Drill: jaanboojhkar kharab code bheja | Saabit karna ki CI sach mein rokta hai |

| PR | Kya | Nateeja |
|---|---|---|
| 1, 2, 3, 6 | Docs, OIDC, diff, data ka taala | Merge |
| 4 | Drill: role ko `DeleteStack` permission | `infra` ❌, merge band |
| 5 | Drill: database ka naam badla | Pehle sab ✅ (!), taale ke baad `cdk-diff` ❌ |

---

## 3. Galtiyan aur seekh

| # | Kya hua | Wajah | Seekh |
|---|---|---|---|
| 1 | `cdk-diff` laptop par chala, GitHub par ❌ | `cdk.context.json` (AZ ki list) git mein nahi thi, laptop par thi | Bilkul nayi copy mein jaancho. Permission badhane ke bajay zarurat hi hatao |
| 2 | Database ka naam badla, sab checks ✅ | Code sahi tha, khatra sirf diff mein tha (`replace`) | Hara check matlab "surakshit" nahi. Diff insaan ko padhna hai |
| 3 | Script ne `BLOCKED` likha par exit code 0 diya | `status=1` pipe ke andar (subshell) set hua, bahar nahi aaya | GitHub message nahi, exit code dekhta hai. Fail hone wala raasta bhi test karo |
| 4 | Taala merge hone ke baad bhi khatarnak PR ✅ | GitHub ne use purane `main` ke saath jaancha | Check sirf usi `main` ke liye sach hai jispar chala. "Up to date" rule zaroori |
| 5 | Internet ke OIDC examples yahan nahi chalte | 15 July 2026 ke baad bani repos ke token mein owner/repo ID bhi hota hai | Naya format docs se dekho, purane blog se nahi |
| 6 | `main` par seedha push ruka (`GH013`) | Ruleset chal raha tha | Ye galti nahi, taale ka saboot hai |

3 aur 4 sirf isliye mile kyunki alarm ko **bajakar** dekha. Poori kahani: `notes/incidents/2026-12-28-green-checks-dangerous-change.md`

---

## 4. Suraksha: abhi kya laga hai

- **Koi AWS key GitHub mein nahi.** Har run ko 15 minute ka temporary card milta hai
- **Trust policy exact match:** sirf hamari repo, sirf `pull_request`. Koi wildcard nahi
- **Role sirf padh sakta hai:** `DescribeStacks` aur `GetTemplate`, sirf `CareDesk-*` stacks par. Ek test ise pakka rakhta hai
- **Fork ke PR** ko AWS access nahi
- **`npm ci` AWS sign-in se pehle:** kharab package ke paas churane ko kuch nahi
- **Actions commit SHA par pinned:** tag badla ja sakta hai, commit nahi
- **Workflow token** sirf code padh sakta hai (`contents: read`)
- **Account ID logs mein chhupa** (`***`), kyunki repo public hai
- **GitGuardian** har PR mein secrets dhoondhta hai

---

## 5. Production level se tulna

✅ hai · 🟡 thoda hai · ❌ nahi hai. Production ka column aam taur par achhi teams ka tareeka hai; har company alag hoti hai.

| Hissa | Production mein | Hamara |
|---|---|---|
| PR ke bina merge nahi | Haan | ✅ |
| Checks zaroori, branch up to date | Haan, badi team mein merge queue | ✅ (queue ki zarurat nahi) |
| AWS mein bina key ke | OIDC | ✅ |
| Infra ka diff PR par | Haan | ✅ |
| Data mitne se rokna | Kai parat: CI, deletion protection, backup | 🟡 Sirf CI. Aurora par `deletionProtection: false` |
| Code review | 1-2 log, khaas files par CODEOWNERS | ❌ 0 approval (akela hoon) |
| Tests | Unit + integration + E2E | 🟡 CI mein sirf unit. `eval:resolvers` aur `test:authz` haath se chalte hain |
| Lint | Haan | ❌ |
| Kamzor packages pakadna | Dependabot ya Snyk | ❌ |
| Code ki security scan | CodeQL ya Semgrep | ❌ |
| Infra ke security rules | cdk-nag ya Checkov | 🟡 Apne likhe tests |
| Alag Dev/Staging/Prod accounts | Haan | ❌ Hafta 3 |
| Apne aap deploy, manzoori, rollback | Haan | ❌ Hafta 3 |
| Drift pakadna (Console se badlav) | Haan | ❌ |

**Imaandar nateeja:** PR ko jaanchne wala hissa (OIDC, kam se kam permission, diff, data ka taala) production ke tareeke par hai. Deploy, alag accounts, doosre insaan ka review aur security scans abhi baaki hain.

---

## 6. Aur secure kaise ho

Asar aur mehnat dekhkar kram:

1. **Dependabot** (npm + GitHub Actions). SHA par pin karne ki keemat ye hai ki security update khud nahi aate, Dependabot unka PR bana deta hai
2. **CodeQL**: public repo par muft, code mein security galtiyan dhoondhta hai
3. **GitHub Settings → Actions**: sirf chune hue actions allowed, aur SHA pinning zaroori. Abhi pinning sirf aadat hai, rule nahi
4. **cdk-nag**: "S3 public to nahi, encryption hai ya nahi" jaise rules `cdk synth` par hi
5. **Aurora**: `deletionProtection: true` aur `RETAIN`/`SNAPSHOT` (Prod mein)
6. **CODEOWNERS + 1 approval** `.github/`, `scripts/ci-diff.sh` aur IAM wali files par, jab doosra insaan ho
7. **Alag deploy role**: sirf `main` + GitHub Environment ki manzoori. PR wale role ko deploy kabhi nahi
8. **`test:authz` CI mein**: alag test users ke saath

### Abhi ki kamzoriyan, jo pata honi chahiye

- **PR apna hi taala khol sakta hai.** `ci-diff.sh` usi PR se chalti hai, to koi use badalkar check hara kar sakta hai. Bachav: us file ka badlav review mein pakadna
- **Fork ke PR mein `cdk-diff` skip hota hai**, aur GitHub skip hue required check ko pass maanta hai. Bahar ka PR aaye to diff khud chalana hai
- **Taala `cdk diff` ke text par tika hai.** CDK upgrade ke baad drill dobara karni hai
- **Diff pichhle deploy se tulna karta hai**, Console mein haath se kiye badlav nahi dikhte

---

## 7. Interview ke liye

**1-minute answer (English):**

> "I built the CI pipeline for my AWS project with GitHub Actions. Every pull request runs type checks, unit tests and a CDK diff against the deployed stacks. GitHub signs in to AWS with OIDC, so there are no stored keys, and the role can only read our stack templates. I then ran a fire drill with bad changes. A one-word database rename passed every check, but the diff showed the cluster would be replaced, so I made CI block changes that delete or replace data. Testing that block again showed two more problems: my script returned exit code zero, and a green check had run against an old main. I fixed both and repeated the drill until the merge was blocked."

**Pooche jaane wale sawaal:**

| Sawaal | Chhota jawab |
|---|---|
| Access key ke bajay OIDC kyun? | Key churayi ja sakti hai aur chalti rehti hai. OIDC card 15 minute mein khatam, aur sirf hamari repo ko milta hai |
| PR wale role ko deploy kyun nahi? | PR ka code review se pehle chalta hai |
| Sab checks hare, phir bhi kya galat ho sakta hai? | Database replace, ya check purane `main` par chala ho |
| Action ko SHA par pin kyun? | Tag ko koi doosre code par le ja sakta hai |
| Har `replace` par fail kyun nahi? | Jhoothe alarm se log alarm dekhna chhod dete hain |

---

## 8. Aage

- Hafta 1 ka baaki: ek IAM permission hatakar logs se wajah dhoondhna
- Hafta 3 (CD): deploy role sirf `main` ke liye, manzoori, Dev/Prod accounts, rollback
