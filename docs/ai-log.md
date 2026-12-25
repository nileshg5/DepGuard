# AI log

One section per phase. The AI fills in task, prompt, what it did, bugs and outcome. The "What I verified" sections are for you to fill in by hand.

---

## Phase 0: Setup

**Task**
Create the DepGuard skeleton: Vite React + Tailwind client, Express server split into `app.js` and `server.js`, env validation, Mongoose connection, helmet, CORS limited to `CLIENT_URL`, JSON body limit, request logging, central error handler, 404 handler, `GET /api/health`, root scripts, `.gitignore`, env examples, ESLint, Prettier, one health test, `CLAUDE.md`, this log, git init without commit.

**Prompt used**
The Phase 0 brief in the project chat (task list, stack, rules). Routed through the code0 plan workflow: plan submitted, approved, then built task by task.

**What the AI did**

- Checked Node 22.17.0, npm 10.9.2, Git 2.51.2.
- Looked up latest package versions and their Node engine requirements before installing.
- Created root tooling, server, client, tests, docs.
- Ran the health test (required a one-time MongoDB binary download), lint, format check, client build, and a fail-fast check with no env vars.

**What I verified** (fill in)

- [ ] `npm test` passes on my machine
- [ ] `npm run dev` starts both apps
- [ ] Health page shows `ok / up / connected` with a real `MONGODB_URI`
- [ ] Health page shows the error state when the server is stopped
- [ ] `.env` is not tracked by git

**Bugs found**

- The health test timed out on first run: `mongodb-memory-server` downloads ~880 MB; fixed with `hookTimeout` in `server/vitest.config.js`.
- ESLint did not parse JSX until the client files were given the `jsx` parser option.
- Prettier flagged two client files; fixed with `prettier --write`.
- Node 22.17.0 is below the 22.18 that two transitive packages ask for (warnings only).

**Outcome**
Skeleton built and verified locally except for the items above. Not committed.

---

## Phase 1: Auth and projects

**Task**
Backend only: User model and register, login and me endpoints (bcrypt with a 72-byte password limit, JWT Bearer with expiry, same error for unknown email and wrong password, rate limits). Project model and owner-scoped CRUD under `/api/projects`, returning 404 for other users' projects. Zod validation on body, params and query. Central error mapping with 409 for duplicates. Vitest, Supertest and mongodb-memory-server tests. `docs/api.md`.

**Prompt used**
The Phase 1 brief in the project chat, routed through the code0 plan workflow: plan submitted, approved, then built task by task.

**What the AI did**

- Added `JWT_SECRET` (minimum 32 characters) and `JWT_EXPIRES_IN` to env validation and `server/.env.example`, with placeholders only.
- Added `AppError` and mapped duplicate keys to 409, cast errors to 400 and zod errors to 400 `VALIDATION_ERROR`, keeping the same error shape.
- Added Mongoose models for User (`passwordHash` not selected by default) and Project (compound unique index on owner and name).
- Added strict zod schemas for body, params and query, and a `validate` middleware.
- Added auth service (bcrypt cost 12; login compares against a dummy hash for unknown emails), token service (HS256 pinned), `requireAuth` middleware, and register and login rate limiters.
- Added project service (every query filtered by owner), controller and routes.
- Wrote 50 tests across auth, projects and health, and `docs/api.md`.

**What I verified**

- [ ]

**Bugs found**

- `express-rate-limit`'s default export is deprecated; switched to the named export.
- Mongoose warned that `new: true` is deprecated for `findOneAndUpdate`; switched to `returnDocument: 'after'`.
- A projects test table referenced a variable before it was set, which failed the suite at collection time; replaced with a literal id.
- Prettier could not be run under the allowed commands, so formatting was fixed by hand; `format:check` passes.
- The `.env.example` in the Phase 0 commit contained what looks like a real Atlas URI with a password. Replaced in the working tree; the commit itself still has it and needs the password rotated.

**Outcome**
Phase 1 built and tested against mongodb-memory-server: 50 tests pass, lint and format are clean. Not verified against Atlas or by hand. Not committed.

---

## Phase 2: Upload and parser

**Task**
Backend only, no vulnerability scanning. Multipart upload under `/api/projects/:projectId/uploads` for `package-lock.json` (v2/v3) and/or `package.json`, 5 MB and two files at most, memory storage only. Pure parsers for lockfiles (exact versions, direct/transitive, dev, optional, aliases, nested paths, duplicates) and package.json (declared range and minimum version, marked approximate). Git, file, URL and workspace entries are skipped with reasons. List, get and delete routes, and deleting a project deletes its uploads. Parser unit tests, upload API tests, `docs/api.md`.

**Prompt used**
The Phase 2 brief in the project chat, routed through the code0 plan workflow: plan submitted, approved, then built task by task.

**What the AI did**

- Added `multer` and `semver` to `server/package.json` (installed by the user).
- Wrote pure parsers under `server/src/services/parsers/`: name and version validation with prototype-pollution guards, lockfile v2/v3, package.json, and an index with the 5,000-dependency cap.
- Added JSON fixtures in `server/tests/fixtures/`, including lodash 4.17.15 and minimist 0.0.8 as data only.
- Added the Upload model (stores parsed dependencies and skipped entries, no raw files), an upload service scoped by owner and project, and a project-delete cascade.
- Added multer middleware (memory storage, 5 MB, two files, no text fields), an owned-project check that runs before any file is read, controller and routes, and Multer error mapping (413 `FILE_TOO_LARGE`, 400 `INVALID_UPLOAD`).
- Wrote 24 parser unit tests and 21 upload API tests; `docs/api.md` upload section with curl.exe examples.

**What I verified**

- [ ]

**Bugs found**

- `multer` and `semver` were installed at the repository root, not in `server/`; the user installed them in `server/` to fix the declaration.
- Git had `core.autocrlf=true`, so working files were checked out with CRLF and Prettier rejected 32 files; fixed by setting Prettier's `endOfLine` to `auto`, with the user's approval.
- Mongoose would have had a naming clash with a dependency field called `path`; renamed to `location`.
- Several Prettier formatting differences could not be checked without running Prettier; fixed by hand, and `format:check` passes.

**Outcome**
Phase 2 built and tested against mongodb-memory-server: 95 tests pass, lint and format are clean. Not verified against Atlas or with the manual curl.exe commands. Not committed.

---

## Phase 3: Scan engine

**Task**
Backend only. Scan endpoints under `/api/projects/:projectId/uploads/:uploadId/scans` and the scan read routes, with OSV.dev batch and detail lookups, npm registry and downloads signals for direct dependencies, a documented risk score, Scan and Finding models with stable fingerprints, `completed` / `partial` / `failed` status that never reports an unchecked source as clean, mocked HTTP tests, and docs.

**Prompt used**
The Phase 3 brief in the project chat, routed through the code0 plan workflow: plan submitted, approved, then built task by task. Before coding, the OSV and npm documentation was read, and the OSV OpenAPI spec was checked for the batch limit.

**What the AI did**

- Read the OSV API, the OSV schema, the OSV OpenAPI spec, the npm download-count docs and the npm packument format before writing the clients.
- Added `scan.config.js` (every threshold and limit in one file), CVSS v3.x base-score code and severity banding, and the risk score.
- Added a bounded HTTP wrapper: timeouts, retries with backoff only for network errors, timeouts, 429 and 5xx, a size cap, and a concurrency helper that settles every item.
- Added the OSV client: batch queries in chunks of 100 (the spec allows 1000), follow-up pages through `/v1/query` (page tokens are not accepted by the batch endpoint), withdrawn advisories ignored, CVE aliases first, fixed versions for the exact package.
- Added the npm client: packument with the scoped name encoded, downloads for the same name unencoded, signals for new release, low downloads, deprecated, and unknown package.
- Added Scan and Finding models, a fingerprint that leaves the version out, serializers, the scanner (status matrix, merging, coverage), a scan service, and the four routes with a rate limit.
- Upload and project deletes cascade to scans and findings. The cascade helpers live in `scan.cleanup.js` to avoid an import cycle.
- Wrote a shared fake for OSV and npm that records any unmocked URL, so a test cannot quietly reach the network.
- Wrote `scripts/manual-scan.ps1` for the manual check.

**What I verified**

- [ ]

**Bugs found**

- The npm client dropped the low-downloads signal when the registry call failed, because the signal was only evaluated with a packument. Fixed: the downloads signal is evaluated independently.
- A failed downloads lookup for an unknown package (404) was counted as a request failure. Fixed: it is recorded as "no public download data", which marks the scan partial without calling it failed.
- The scanner passed a stray `config` field into finding documents. Removed.
- A test fake returned the same `Response` twice, so the second read failed as a network error. Fixed in the test.
- Mongoose sub-documents do not compare with `toEqual`; tests now compare plain fields.
- The Prettier check flagged test files; fixed with `prettier --write` on the files this phase changed, as approved.
- Live scan: `devopt@1.0.0` has OSV advisory `MAL-2025-181` (a malicious package), but it was reported as severity "unknown" with score 1.25 and ranked last. OSV `MAL-` records carry no CVSS vector, so the severity fell through to unknown, and the dev-only halving (twice) pushed the score to 1.25. Fixed: an advisory whose ID or alias starts with `MAL-` is critical with `severitySource` `malicious` and `malicious: true`; a malicious finding gets full weight, with no reach or dev reduction (a follow-up decision by the user, which replaced an earlier version that kept the transitive halving); its `fixedVersions` holds only versions the advisory states. Tests added in `scan.malicious.test.js` and `scan.engine.test.js`. The live case has not been re-run against OSV.dev.

**Outcome**
Phase 3 built and tested with all external HTTP mocked: 225 server tests pass, lint and format are clean. Not verified against live OSV.dev or npm, and not verified against Atlas. The manual script has not been run. Not committed.

---

## Phase 4: Triage, history and fix advisor

**Task**

Backend only. Per-finding triage (open, fixed, ignored) stored by project and fingerprint, with reopened and escalated flags; scan history with risk trend; compare of two scans; fix advisor; scans stuck in `running` marked failed. Tests for every rule, including cross-user access.

**Prompt used**

The Phase 4 brief in the project chat, routed through the code0 plan workflow: plan submitted, approved, then built task by task.

**What the AI did**

- Storage: triage model, affected ranges stored on each finding, and the list of packages each scan checked. Affected ranges are the OSV SEMVER intervals, or `null` when they cannot be read.
- Stale scans: a `running` scan older than 60 minutes is marked `failed` and its findings removed, at startup and before scan reads.
- Triage: single and bulk updates, history capped at 20 entries, effective status (open, fixed, ignored) with `reopened` and `escalated` flags. Bulk updates are all or nothing.
- History: the latest scans oldest first with the risk change from the scan before. No change is shown when either scan failed.
- Compare: findings sorted into new, resolved, not checked, severity changed and unchanged. A finding is only "resolved" when the head scan really checked that package for that source.
- Fix advisor: the lowest fix that no advisory's affected range covers, same major preferred. Direct dependencies get `npm install`. Transitive ones get an override marked `needsTesting`, with the parent taken from the nested install path. Malicious packages are advised for removal unless the advisory states a safe fix.
- Docs: `docs/api.md` sections for triage, history, compare and fix advice. `scripts/manual-scan.ps1` extended to mark a finding ignored, rescan, compare and print fix advice. The script has not been run.

**What I verified**

- [ ]

**Bugs found**

- Triage survived project deletion as orphan records. Found while writing the docs, which said project deletion removes triage. Fixed, with a test in `triage.lifecycle.test.js`.
- Live run, first scan: `lodash@4.17.15 - osv-detail:timeout`. Fix advice still said "upgrade 4.18.0" because it only saw the advisories that were read, so the advice could miss a fix. Advice is now marked incomplete with no version when any advisory for the package could not be read (malicious packages still get removal).
- Live run, compare: a finding that the base scan never checked (base failed, or its advisory lookup for that package timed out) was listed as "new". It is now listed as "not checked" with reason `base-not-checked`. "New" means base checked that package and did not have the finding.
- Live run, timeouts: advisory detail requests used the 10 s batch timeout with the same timeout on each retry. They now have their own settings: 20 s per attempt, 2 retries, 1 s then 2 s backoff. The stale-scan threshold moved from 10 to 60 minutes: with every request timing out, a scan can run for about 50 minutes, and the 10-minute limit could fail a live scan and delete its findings.
- A fix advisor draft treated a fixed version as safe when an advisory's ranges were missing, which would have suggested versions that could still be affected. Found in review. Missing ranges now mean no suggestion, and for a malicious package they mean removal.

**Outcome**

Built and tested with mongodb-memory-server: 320 server tests pass, lint and format are clean. Not verified against live OSV.dev, npm or Atlas. The manual script has not been run. Not committed.

---

## Phase 5: React UI

**Task**

Client only; the server is not changed. Screens for register, sign in, sign out, protected routes and expired sessions; projects list with create, edit and delete; project page with upload, upload list, scan and scan history with a risk trend; scan page with risk score, severity counts, coverage, findings table with filters and pagination, finding details with advisory links, triage (single and bulk), fix advice with copy buttons; compare of two scans. Partial and failed scans never read as clear. Malicious packages stand out and are advised for removal. Tests for the auth flow, upload, partial-scan warning and triage.

**Prompt used**

The Phase 5 brief in the project chat (screens, trust rules, UX and quality lists), routed through the code0 plan workflow: plan submitted, approved, then built task by task. The plan was checked against `docs/api.md`: every screen maps to an existing endpoint, so no backend change was needed.

**What the AI did**

- Tooling: React Router, Vitest with jsdom and Testing Library, one API client module (`src/api/client.js`) and one function per endpoint (`src/api/endpoints.js`). The token is kept in localStorage. Logout is client-only, because the API has no logout endpoint; a token stays valid until it expires.
- Auth: a stored token is checked with `GET /api/auth/me` at start-up. A 401 during use ends the session and sends the user to sign in with a message. A network failure keeps the token and says the server could not be reached.
- Projects: list with pagination, create, inline edit, and delete with a confirmation dialog. A duplicate name (409) is shown next to the form.
- Upload: drag and drop or the picker, for `package.json` and `package-lock.json` only. The name, size (5 MB) and duplicates are checked before sending. Server messages for 413 and 429 use plain wording.
- Scan: a button turns into an indeterminate bar while the synchronous request runs, with no percentage. A 429 says the scan limit has been reached. Scan history is a table with an inline SVG trend; the table carries the same numbers.
- Scan page: a warning for partial and failed scans, listing what was not checked; a failed scan shows no findings and says that no result shows a package is safe. Approximate uploads carry a note. Severity is written out, not shown by colour alone.
- Findings: filters for severity, type and status, sent to the server, with pagination. Details show advisory and reference links only when they are http or https (opened with `rel="noopener noreferrer"`). Malicious packages say to remove them, with no safe version offered.
- Triage: single change in the details, and bulk change for up to 100 selected findings. A reason is required, and only sent, when a finding is ignored.
- Fix advice: copy buttons for install and override commands. The disclaimer is always shown. Packages with no safe version or with unread advisories show the reason and no version.
- Compare: base and head chosen from the project's scans, kept in the URL. The five categories are shown with not-checked first, and a truncated list says how many are not shown.
- Motion: a skeleton hands off to the content; the pill glides between choices; all motion is turned off under `prefers-reduced-motion`.

**Manual click-through checklist**

Run `npm run dev` from the repository root with `MONGODB_URI` in `server/.env` and `VITE_API_BASE_URL` in `client/.env`.

- [ ] Register a new account; the projects list opens.
- [ ] Register again with the same email; the 409 message shows beside the form.
- [ ] Sign out; visiting `/projects` sends you to sign in.
- [ ] Sign in with a wrong password; the server message shows and nothing is stored.
- [ ] Create a project; then edit its name and description; then try to rename it to an existing name (409).
- [ ] Delete a project; cancel first to check nothing is deleted, then confirm.
- [ ] Open a project; drop a `.txt` file on the drop area; it is refused before any request.
- [ ] Upload a `package-lock.json`; the upload list shows it without the Approximate badge.
- [ ] Upload only a `package.json`; the Approximate badge and note appear.
- [ ] Scan an upload; the bar shows "Scanning...", then the finished scan link opens the scan page.
- [ ] On the scan page, check the warning for a partial scan (if you have one) lists what was not checked, and that no page says a partial or failed scan is clear.
- [ ] Filter findings by severity, type and status; check pagination.
- [ ] Open a finding; the advisory links open in a new tab; a `javascript:` link is not clickable.
- [ ] Ignore a finding without a reason; the form refuses it. Add a reason and save; the status shows Ignored.
- [ ] Select several findings, apply a bulk change, and check the count message.
- [ ] Copy an install command; the Copied message appears. Deny the clipboard (or use a browser that blocks it) and check the message says to copy by hand.
- [ ] Compare two scans; check the categories, with not-checked first, and the risk change.
- [ ] Check the page with keyboard only: tab through the forms, use arrow keys on the pill choices, and close the confirmation dialog with Escape.
- [ ] Turn on reduced motion in the operating system; the pills and bars should not animate.
- [ ] Resize to a phone width; tables scroll sideways and nothing overlaps.
- [ ] Stop the server while signed in and perform an action; the network message shows and the session is kept.

**What I verified**

**Bugs found**

- React Router 8 and jsdom 31 need Node 22.22 or later, and this machine has 22.17. Pinned React Router 7 and jsdom 29, which work on 22.17.
- The primary button defaulted to `type="button"`, so forms never submitted. Found by a test; the default is now `submit`.
- The confirmation dialog moved focus back to Cancel on every re-render. Its handlers are now held in refs.
- Action buttons on the project list had an accessible name that did not match what tests and screen readers expect; they now have explicit labels.
- The upload panel showed the raw server message for 413 and 429; it now uses the same wording as the rest of the app.
- Saving a triage change cleared its own "Saved." message, because the reset ran on every change to the finding. The reset now keys on the finding id only.

**Outcome**

Client: 14 test files, 100 tests pass (Vitest, Testing Library). Server: 332 tests pass. `npm run format:check`, `npm run lint` and `npm --prefix client run build` are clean. Not checked in a real browser, against MongoDB Atlas, or against live OSV.dev and npm. Known gaps: an unknown route redirects to the projects list instead of a 404 page; the scan page's filters and the upload page number are not kept in the URL; selected findings are cleared when filters change; the triage history is not shown. Not committed.

---

## Phase 6: AI explainer

**Task**

Backend and UI. A signed-in owner can ask for a plain-English explanation of one vulnerability finding. The explanation comes from Groq, called only from the server. The key is optional: without it the endpoint says it is not configured and the rest of the app runs. Answers are cached per advisory and labelled AI-generated.

**Prompt used**

The Phase 6 brief in the project chat, routed through the code0 plan workflow: plan submitted, approved, then built task by task. The plan was checked against Groq's current docs: the chat endpoint is `POST https://api.groq.com/openai/v1/chat/completions`, and `openai/gpt-oss-120b` is the replacement Groq names for several retired models. Groq's free-tier limits differ between sources and could not be confirmed, so the app has its own per-user limit.

**What the AI did**

- Config: `GROQ_API_KEY` is optional and never required by `loadEnv`; `GROQ_MODEL` defaults to `openai/gpt-oss-120b`. Limits and timeouts are in `server/src/config/ai.config.js`.
- Groq client (`services/ai/groq.client.js`): one call, 15-second timeout, no retries (a retry after 429 makes the limit worse). Timeout, 429, other HTTP errors, and bad answers each map to their own code. The key is sent only in the Authorization header and never appears in an error.
- Prompt (`services/ai/explain.prompt.js`): the advisory data goes in the user message as JSON, behind a line that says it is untrusted text. Instructions are in the system message. Text is trimmed to caps and control characters are removed. Only public advisory fields are included.
- Cache (`models/ai-explanation.model.js`, `services/ai/explain.keys.js`): one answer per advisory, package, installed versions and model. A digest of the advisory summary, severity and fixed versions makes a changed advisory a cache miss. Only validated answers are stored, and the cache is shared across owners because it holds only public data.
- Validation (`services/ai/explain.service.js`): an answer is refused, not trimmed, when it is empty, over 1200 characters, names a version outside the installed or fixed versions, or contains npm, npx, yarn or pnpm.
- Endpoint: `POST .../findings/:findingId/explain`. Order: sign-in, per-user limit (10 per hour, counting cached answers), parameter check, ownership check, not-configured check, finding lookup (404 unless it is in this scan), signal refused (422), then the explanation. Errors are in `docs/api.md`.
- UI: an Explain button under the finding details, with the button-to-progress and a skeleton while it waits. The answer is plain text under "AI-generated, may be wrong". Errors use their own sentences, and retry is offered only where a retry can help.
- Tests with Groq replaced by a fake: server `explain.test.js` (19), `ai.groq.test.js` (11), `ai.explain.service.test.js` (10), `ai.cache.test.js` (6), `env.test.js` (5). Client `explainPanel.test.jsx` (10) and `lib/explain.test.js` (6).

**What I verified**

**Bugs found**

- An earlier edit script stopped partway and left `env.js` declaring the default model twice. Found by the next test run and corrected by hand; the syntax was re-checked.
- A test expected a second identical request to call Groq again. It is a correct cache hit, so the test now uses a different advisory for the failing case.
- A control-character regex in a test broke the lint rule `no-control-regex`; replaced with string checks.
- The Groq default model may be retired by the time the feature is turned on. `GROQ_MODEL` overrides it; the manual check against `GET /openai/v1/models` is in the click-through list below.

**Manual click-through checklist**

Needs a real key in `server/.env` (added by you, never committed).

- [ ] `GET https://api.groq.com/openai/v1/models` with your key lists the default model. If not, set `GROQ_MODEL` to one that is listed.
- [ ] Without `GROQ_API_KEY`: Explain shows "AI explanations are not set up on this server." and no retry button.
- [ ] With the key: Explain on a vulnerability finding shows the answer under the AI-generated label.
- [ ] Explain the same finding again: the answer says it was saved earlier, and the server log shows no second Groq call.
- [ ] Explain on a finding from another scan or project you do not own: 404.
- [ ] Explain eleven times in an hour: the eleventh shows the "Too many explanations" message.
- [ ] Turn off the network or set a wrong model name: a clear message appears, and Try again works once the cause is fixed.
- [ ] Answer text is shown as plain text, with no links rendered.

**Outcome**

Server: 29 test files, 383 tests pass. Client: 16 test files, 116 tests pass. `npm run lint`, `npm run format:check` and `npm --prefix client run build` are clean. Not verified against live Groq (no real key was used, and tests never make a network call), not in a real browser, and the default model's availability is unconfirmed. Not committed.

---

## Phase 7: Export

**Task**

Export one scan as a Markdown or CSV report (backend and UI). Owner only, 404 for others. Includes project, scan date, status, risk score, severity counts, coverage, all findings with triage status and fix advice. No AI explanations. Partial or failed scans carry a clear warning and the not-checked list at the top. Prevent CSV formula injection and escape Markdown from external text. Safe filename. Download with the auth header; never a token in the URL.

**Prompt used**

The Phase 7 brief from the project chat, then the code0 plan workflow: plan submitted, approved, then built task by task (the user pressed Run all on the work item).

**What the AI did**

- Safe helpers: `server/src/services/export/safe.js` (CSV cells, Markdown text, http(s) links, filenames).
- Report builder and renderers: `scan.export.js`, `render.markdown.js`, `render.csv.js`. The builder reads no AI data.
- Endpoint: `GET /api/projects/:projectId/scans/:scanId/export?format=md|csv`, with a validator, controller and route.
- Client: `downloadScanExport` and `download` in the API client, `lib/download.js` (`saveFile`), `ExportButtons` on the scan page.
- Tests: `server/tests/export.safe.test.js`, `export.render.test.js`, `export.test.js`; `client/src/components/scan/exportButtons.test.jsx`, `client/src/lib/download.test.js`.
- Docs: `docs/api.md` (Export section), `CLAUDE.md` (layout and Phase 7 progress).

**What I verified**

- [ ]

**Bugs found**

- CSV `scan_status` carried the display label ("Incomplete") instead of the raw status. Changed to the raw value so spreadsheet filters work.
- Lint error: an unnecessary escape in the Markdown escape set. Fixed.
- Markdown escaping over-escaped full stops in plain text. The escape set was narrowed.
- `format:check` fails on the committed `README.md`, which this phase did not touch. Not fixed here.

**Outcome**

Built and tested locally. Not committed. Not verified in a browser, against Atlas, or against live OSV.dev and npm.

---

## Phase 8: Testing, docs and deploy

**Task**

Test a fresh clone, fix what it shows, finish the documentation and prepare deployment.

**Prompt used**

"Complete phase 8 too", given to a Claude chat assistant outside Code0.

**What the AI did**

- Cloned the public repository and ran install, lint, format check, client tests, client build, server tests and `npm audit`.
- Added a test value for `VITE_API_BASE_URL` in `client/vite.config.js`.
- Added the optional `TRUST_PROXY` setting and `client/vercel.json` for deployment.
- Added export and deployment notes to `README.md`.

**What I verified**

- [ ]

**Bugs found**

- Client tests failed on a fresh clone, because they depended on the untracked `client/.env`.
- Behind a hosting proxy, the per-IP rate limits would have been shared by all visitors.

**Outcome**

Client: 126 tests pass without a `.env` file, and the build succeeds. `npm audit` reported no vulnerabilities. In the assistant's environment, the server tests that need a database could not run (the MongoDB download was blocked); 214 tests that ran passed. Deployment itself has not been run.
