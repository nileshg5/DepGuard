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

**Prompt used**

**What the AI did**

**What I verified**

- [ ]

**Bugs found**

**Outcome**

---

## Phase 2: Upload and parser

**Task**

**Prompt used**

**What the AI did**

**What I verified**

- [ ]

**Bugs found**

**Outcome**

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
