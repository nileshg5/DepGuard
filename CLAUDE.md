# DepGuard

DepGuard lets a developer upload `package.json` / `package-lock.json`, scans npm dependencies for known vulnerabilities (OSV.dev) and risk signals (very new or rarely downloaded packages, via npm APIs), and tracks fixes.

## Features (planned, by phase)

- JWT login, project CRUD
- File upload and parsing (lockfile v2/v3; `package.json` alone gives "approximate" results)
- Scan engine with risk score
- Triage: open / fixed / ignored (with reason)
- Scan history and comparison
- Fix advisor: safe version and `npm install` command
- AI risk explainer (OpenRouter free model, cached)
- Report export (Markdown / CSV)

## Phases

0. Setup (current)
1. Auth and projects
2. Upload and parser
3. Scan engine
4. Triage, history and fix advisor
5. React UI
6. AI explainer
7. Export
8. Testing, docs and deploy

## Stack

- JavaScript (ES modules), Node 22+
- Server: Express 5, MongoDB Atlas with Mongoose, helmet, cors, morgan, dotenv
- Client: React 19, Vite, Tailwind CSS 4
- Tests: Vitest, Supertest, mongodb-memory-server
- Lint and format: ESLint (flat config), Prettier
- Deploy later: Render (server), Vercel (client)
- Windows / PowerShell for all scripts

## Layout

- `server/src/config` env validation, database connection
- `server/src/models` Mongoose models
- `server/src/routes` route definitions
- `server/src/controllers` request and response handling
- `server/src/services` business logic
- `server/src/services/scan` scan engine: OSV.dev and npm clients, HTTP wrapper, CVSS severity, risk score, scanner, stale-scan cleanup, history, compare, fix advisor
- `server/src/services/triage` triage decisions and the effective finding status
- `server/src/services/ai` AI explainer: Groq client, prompt and output checks, cache keys, explain service
- `server/src/config/ai.config.js` every AI limit and setting
- `server/src/middleware` notFound, errorHandler, and later auth
- `server/src/validators` input validation
- `server/src/utils` shared helpers
- `server/src/app.js` Express app factory (`createApp`), used by tests
- `server/src/server.js` loads env, connects DB, listens
- `server/tests` Vitest tests
- `client/src/api` one API client module (`client.js`: requests, errors, 401 handler) and one function per endpoint (`endpoints.js`)
- `client/src/auth` token storage, auth context, route guard, where to go after sign-in
- `client/src/components` `ui` shared controls, `scan` scan and finding views, `project` and `upload` views, `AppLayout`
- `client/src/hooks` `useAsyncData`
- `client/src/lib` error wording, safe links, clipboard, upload and triage rules, gap reasons
- `client/src/pages` routes: login, register, projects, project, scan, compare
- `client/src/test` Vitest setup and mock API helpers
- `docs/ai-log.md` per-phase log of AI work and manual verification

## Conventions

- Request flow: routes -> controllers -> services -> models. Controllers do not touch Mongoose directly.
- Errors: throw or pass to `next(err)`; the central handler returns `{ "error": { "code", "message" } }`.
- Env: every required variable is listed in `loadEnv` in `server/src/config/env.js`; the server refuses to start if one is missing. Secrets go in `server/.env` (git-ignored); only placeholders go in `.env.example` files.
- Tests import `createApp` from `server/src/app.js` and do not need a real database.
- Comments only where the reason is not obvious. Prettier decides formatting.

## Commands

- `npm run dev` runs the server and client together (from the repository root)
- `npm test` runs the server test suite
- `npm run lint`, `npm run format`, `npm run format:check`

## Progress

- Phase 0: skeleton in place. Health endpoint and test pass; client builds. Not yet committed. Not yet verified against a real MongoDB Atlas database (needs `MONGODB_URI` in `server/.env`) or in a browser.
- Phase 1: auth (register, login, me) and owner-scoped project CRUD implemented, with rate limits and zod validation. 50 server tests pass against mongodb-memory-server. Not yet verified against Atlas. API reference in `docs/api.md`. Not committed.
- Phase 2: multipart upload of `package-lock.json` (v2/v3) and/or `package.json`, stored as parsed dependency lists (no raw files). Pure parsers in `server/src/services/parsers`. 95 server tests pass. Not yet verified against Atlas; manual curl.exe checks not yet run. Not committed. No vulnerability scanning yet (Phase 3).
- Phase 3: scan engine. POST `/api/projects/:projectId/uploads/:uploadId/scans` checks each dependency against OSV.dev (batch query plus detail fetch), and direct dependencies against the npm registry and downloads API (new release, low downloads, deprecated, unknown package). Scans and findings are stored with stable fingerprints; each scan has a documented risk score and a `completed`, `partial` or `failed` status that lists what was not checked. External HTTP is mocked in all tests. Deleting an upload deletes its scans and findings. Not yet verified against live OSV.dev or npm (use `scripts/manual-scan.ps1`). Not committed.
- Phase 4: triage (open, fixed, ignored) per project and fingerprint, with reopened and escalated flags, single and bulk routes; scan history with risk trend; compare of two scans (new, resolved, not checked, severity changed, unchanged); fix advisor (lowest safe version, npm install for direct, overrides marked for testing for transitive, malicious advised for removal); scans stuck in `running` for over 60 minutes marked failed. Backend only. 320 server tests pass. Not verified against live OSV.dev, npm or Atlas, and the manual script has not been run. Not committed. API in `docs/api.md`.
- Phase 5: React UI (client only, no server changes). Routes: login, register, projects, project (upload, uploads, scan, history with risk trend), scan (risk, coverage warning, findings with filters, details, triage single and bulk, fix advice), compare. Partial and failed scans never read as clear. Token in localStorage; logout is client-only. 100 client tests and 332 server tests pass; lint, format and client build clean. Not verified in a real browser, against Atlas, or against live OSV.dev and npm. Manual checklist in `docs/ai-log.md`. Not committed.
- Phase 6: AI explainer. POST `.../findings/:findingId/explain` (owner only, 10 per user per hour) asks Groq (server-side only; `GROQ_API_KEY` optional, `GROQ_MODEL` default `openai/gpt-oss-120b`) to explain one vulnerability in plain English. Only public advisory data is sent; answers are checked for invented versions and commands, cached per advisory, and labelled AI-generated. UI: Explain button in finding details. 383 server tests and 116 client tests pass; lint, format and client build clean. Not verified against live Groq or in a browser. Not committed.
