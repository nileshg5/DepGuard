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

**Prompt used**

**What the AI did**

**What I verified**

- [ ]

**Bugs found**

**Outcome**

---

## Phase 4: Triage, history and fix advisor

**Task**

**Prompt used**

**What the AI did**

**What I verified**

- [ ]

**Bugs found**

**Outcome**

---

## Phase 5: React UI

**Task**

**Prompt used**

**What the AI did**

**What I verified**

- [ ]

**Bugs found**

**Outcome**

---

## Phase 6: AI explainer

**Task**

**Prompt used**

**What the AI did**

**What I verified**

- [ ]

**Bugs found**

**Outcome**

---

## Phase 7: Export

**Task**

**Prompt used**

**What the AI did**

**What I verified**

- [ ]

**Bugs found**

**Outcome**

---

## Phase 8: Testing, docs and deploy

**Task**

**Prompt used**

**What the AI did**

**What I verified**

- [ ]

**Bugs found**

**Outcome**
