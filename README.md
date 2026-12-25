# DepGuard

DepGuard is a MERN application that scans the npm dependencies of a project for known vulnerabilities, malicious packages and risk signals, then helps you decide what to fix.

**Live demo:** https://dep-guard-theta.vercel.app

Free hosting sleeps when idle, so the first request can take about a minute.

## The problem

Modern JavaScript projects pull in hundreds of packages, most of them indirectly. A developer needs to know which of them are dangerous, what to upgrade to, and what has already been reviewed. A scanner also has to be honest: if a lookup fails, the result must not look clean.

## Features

- **Accounts and projects:** register, sign in (JWT), and manage your own projects.
- **Upload:** `package-lock.json` (v2/v3) and/or `package.json`. A `package.json` alone is marked **approximate**.
- **Scanning:** vulnerabilities from [OSV.dev](https://osv.dev); npm signals for direct dependencies (new release, low downloads, deprecated, unknown package).
- **Malicious packages:** `MAL-` advisories are always critical and advised for removal.
- **Honest results:** scans are `completed`, `partial` or `failed`, and list what was not checked.
- **Triage:** open, fixed or ignored (a reason is required), kept across rescans.
- **History and compare:** risk trend, and new / resolved / not checked findings between two scans.
- **Fix advisor:** suggested version and `npm install` command.
- **Report export:** download a scan as Markdown or CSV. Partial and failed scans carry a warning, and CSV cells are protected against formula injection.
- **AI explainer (optional):** plain-English explanation of a finding through Groq, labelled as AI-generated.

## Screenshots

| Projects                                      | Upload                                    |
| --------------------------------------------- | ----------------------------------------- |
| ![Projects](docs/screenshots/01-projects.png) | ![Upload](docs/screenshots/02-upload.png) |

| Scan history                                          | Scan result                                         |
| ----------------------------------------------------- | --------------------------------------------------- |
| ![Scan history](docs/screenshots/03-scan-history.png) | ![Scan result](docs/screenshots/04-scan-result.png) |

| Findings                                      | Fix advice                                        |
| --------------------------------------------- | ------------------------------------------------- |
| ![Findings](docs/screenshots/05-findings.png) | ![Fix advice](docs/screenshots/06-fix-advice.png) |

**AI explanation**

![AI explanation](docs/screenshots/07-ai-explanation.png)

## Technologies

| Layer         | Used                                                            |
| ------------- | --------------------------------------------------------------- |
| Frontend      | React 19, React Router 7, Vite, Tailwind CSS 4                  |
| Backend       | Node.js, Express 5, Zod, Multer, semver                         |
| Database      | MongoDB (Atlas), Mongoose                                       |
| Security      | bcrypt, JSON Web Tokens, Helmet, CORS, rate limiting            |
| Testing       | Vitest, Supertest, mongodb-memory-server, React Testing Library |
| External APIs | OSV.dev, npm registry and downloads, Groq (optional)            |

## Architecture

```mermaid
flowchart LR
  UI[React client] -->|REST + Bearer token| R[Routes and middleware]
  R --> C[Controllers]
  C --> S[Services]
  S --> M[(MongoDB)]
  S --> OSV[OSV.dev]
  S --> NPM[npm APIs]
  S --> AI[Groq]
```

```text
client/src/     api, auth, components, hooks, lib, pages
server/src/     config, routes, controllers, services, models, middleware, validators
server/tests/   API and unit tests, JSON fixtures
docs/           API reference, AI log, screenshots
```

Design decisions:

- Every query is filtered by owner. Another user's data returns 404.
- Uploaded files are parsed in memory. Nothing is written to disk or installed.
- Parsers, risk scoring and the fix advisor are separate from Express, so they can be tested directly.
- A finding has a stable fingerprint, so triage survives rescans.

The full API reference is in [docs/api.md](docs/api.md).

## Setup

**You need:** Node.js 22.13 or later (developed on 22.17), Git, and a MongoDB database (a free Atlas cluster works).

```powershell
git clone https://github.com/nileshg5/DepGuard.git
cd DepGuard
npm install
npm --prefix server install
npm --prefix client install
Copy-Item server/.env.example server/.env
Copy-Item client/.env.example client/.env
```

On macOS or Linux, use `cp` instead of `Copy-Item`.

Edit `server/.env`:

| Variable         | Value                                                            |
| ---------------- | ---------------------------------------------------------------- |
| `PORT`           | `5000`                                                           |
| `CLIENT_URL`     | `http://localhost:5173`                                          |
| `MONGODB_URI`    | your connection string, with a database name such as `/depguard` |
| `JWT_SECRET`     | at least 32 random characters                                    |
| `JWT_EXPIRES_IN` | `1h`                                                             |
| `GROQ_API_KEY`   | optional, enables the AI explainer                               |
| `GROQ_MODEL`     | optional model override                                          |

To generate a secret:

```powershell
node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"
```

## Run

```powershell
npm run dev
```

Open http://localhost:5173. The API runs on http://localhost:5000.

To try it quickly, copy `server/tests/fixtures/lockfile-v3-basic.json` to a folder outside the project, rename it to `package-lock.json`, upload it and scan. It lists old vulnerable versions and one package name reported as malicious. **Do not run `npm install` on it.** The scan will be `partial` because two of its package names are made up.

## Deployment

The API can run on [Render](https://render.com) and the client on [Vercel](https://vercel.com).

**API (Render web service):** root directory `server`, build command `npm install`, start command `npm start`. Set the variables from the table above except `PORT`, which Render provides. Set `TRUST_PROXY=1` so that rate limits count each visitor. MongoDB Atlas must accept connections from Render.

**Client (Vercel):** root directory `client`, framework Vite, with `VITE_API_BASE_URL` set to the Render URL. `client/vercel.json` keeps page refreshes working.

Then set `CLIENT_URL` on Render to the Vercel URL, without a trailing slash.

## Testing

```powershell
npm test                    # server tests
npm --prefix client test    # client tests
npm run lint
npm run format:check
```

At the end of development: 428 server tests and 126 client tests passed. External APIs are mocked, so tests use no network. The first server test run downloads a large MongoDB binary.

Checked by hand against live services:

- Lockfile upload of this project's server: 237 dependencies (15 direct, 222 transitive).
- `package.json` upload marked approximate; broken JSON rejected with `400`.
- Live OSV.dev and npm scans, including timeouts reported as "not checked".
- An ignored finding stayed ignored after a rescan.
- AI explanation of a malicious package advised removal.

## Known limitations

- npm only. Lockfile v1 is not supported.
- npm signals cover direct dependencies only.
- Scans run inside the HTTP request, so large projects or a slow network take a while. An unstable network gives partial scans.
- A suggested version is based on known advisories only and is not guaranteed safe.
- The token is stored in `localStorage`, and sign-out does not revoke it on the server.
- Rate limits are kept in memory and reset on restart.
- AI answers can be wrong. The fix advisor is the source of truth.
- No hosted demo.
- An unknown URL redirects to the projects list, and triage history is not shown in the UI.

## AI development experience

I built DepGuard in phases with the **Code0** VS Code extension. For each phase, Code0 proposed a plan, I approved it, and its agent built it task by task. I used a Claude chat assistant outside Code0 to plan the phases, write the phase briefs and help with debugging. The full record is in [docs/ai-log.md](docs/ai-log.md).

What I learned: passing tests are not enough. All tests mocked the external APIs, so some serious problems only appeared when I ran the application against the real ones.

### Tasks done with Code0

| Task                                 | How Code0 helped                                                                                                                  | What I verified                                                                                              | Outcome                                                        |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------- |
| **1. Auth and project APIs**         | Built models, validation, JWT auth, owner-scoped CRUD and tests. It also flagged a database password in a committed example file. | Ran the git history checks and moved `main` off the affected local commit before pushing.                    | Secure API base. No password found in the pushed history.      |
| **2. Upload and parser**             | Wrote lockfile and `package.json` parsers with prototype-pollution guards.                                                        | Uploaded real files with `curl.exe` and checked the counts.                                                  | Exact and approximate modes work.                              |
| **3. Scan engine and a ranking bug** | Built the OSV and npm clients and the risk score, after reading the API docs.                                                     | A live scan showed a malicious package (`MAL-2025-181`) ranked last as "unknown". I confirmed it on osv.dev. | Fixed: malicious packages are critical with full weight.       |
| **4. Fix advisor and compare**       | Built triage, history, comparison and upgrade advice.                                                                             | A live run showed advice given from incomplete data, and unchecked findings listed as "new".                 | Both fixed: advice is withheld and findings are "not checked". |
| **5. React UI**                      | Built the screens, states and component tests.                                                                                    | Used the app in the browser: upload, scan, findings, fix advice and AI explanation.                          | Complete workflow in the browser.                              |
