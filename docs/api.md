# DepGuard API

Base URL in development: `http://localhost:5000`. All bodies are JSON.

## Conventions

- Authenticated routes need `Authorization: Bearer <token>`.
- Errors use one shape:

  ```json
  { "error": { "code": "VALIDATION_ERROR", "message": "body.name: Name is required" } }
  ```

- Error codes: `VALIDATION_ERROR` (400), `BAD_REQUEST` (400), `UNAUTHORIZED` (401), `INVALID_CREDENTIALS` (401), `NOT_FOUND` (404), `CONFLICT` (409), `RATE_LIMITED` (429), `INTERNAL_ERROR` (500).
- Unknown body, query or params fields are rejected with 400.
- Passwords and password hashes are never returned.
- Another user's project is returned as 404 `NOT_FOUND`, the same as a project that does not exist.

## Auth

### POST /api/auth/register

Rate limit: 5 per hour per IP.

Request:

```json
{ "name": "Ada Lovelace", "email": "ada@example.com", "password": "correct-horse-battery" }
```

Rules: `name` 1–100 characters; `email` is trimmed and lowercased; `password` 8 to 72 bytes.

Response `201`:

```json
{
  "user": {
    "id": "6650f1c2a9b3d4e5f6a7b8c9",
    "name": "Ada Lovelace",
    "email": "ada@example.com",
    "createdAt": "2026-12-23T10:00:00.000Z"
  },
  "token": "<jwt>"
}
```

Errors: `400 VALIDATION_ERROR`, `409 CONFLICT` (email already registered, any letter case), `429 RATE_LIMITED`.

### POST /api/auth/login

Rate limit: 10 per 15 minutes per IP.

Request:

```json
{ "email": "ada@example.com", "password": "correct-horse-battery" }
```

Response `200`: same shape as register.

Errors: `400 VALIDATION_ERROR`; `401 INVALID_CREDENTIALS` with the message `Invalid email or password` for both an unknown email and a wrong password; `429 RATE_LIMITED`.

### GET /api/auth/me

Requires a token.

Response `200`:

```json
{
  "user": {
    "id": "6650f1c2a9b3d4e5f6a7b8c9",
    "name": "Ada Lovelace",
    "email": "ada@example.com",
    "createdAt": "2026-12-23T10:00:00.000Z"
  }
}
```

Errors: `401 UNAUTHORIZED` (missing, malformed, expired or tampered token, or the user no longer exists).

## Projects

All project routes require a token. Each user sees and changes only their own projects.

### POST /api/projects

Request:

```json
{ "name": "Storefront", "description": "Checkout service dependencies" }
```

Rules: `name` required, 1–100 characters, unique per owner (exact match, case-sensitive); `description` optional, up to 500 characters.

Response `201`:

```json
{
  "project": {
    "id": "6650f2d1a9b3d4e5f6a7b8ca",
    "name": "Storefront",
    "description": "Checkout service dependencies",
    "createdAt": "2026-12-23T10:05:00.000Z",
    "updatedAt": "2026-12-23T10:05:00.000Z"
  }
}
```

Errors: `400 VALIDATION_ERROR`, `401 UNAUTHORIZED`, `409 CONFLICT` (name already used by this owner).

### GET /api/projects

Query: `page` (default 1), `limit` (default 20, max 100). Both must be positive whole numbers.

Request:

```
GET /api/projects?page=1&limit=10
```

Response `200`:

```json
{
  "items": [
    {
      "id": "6650f2d1a9b3d4e5f6a7b8ca",
      "name": "Storefront",
      "description": "Checkout service dependencies",
      "createdAt": "2026-12-23T10:05:00.000Z",
      "updatedAt": "2026-12-23T10:05:00.000Z"
    }
  ],
  "page": 1,
  "limit": 10,
  "total": 1
}
```

Items are sorted newest first.

Errors: `400 VALIDATION_ERROR` (e.g. `page=0`, `limit=101`, `page=abc`, repeated `page`), `401 UNAUTHORIZED`.

### GET /api/projects/:id

Response `200`: `{ "project": { ... } }` with the same fields as above.

Errors: `400 VALIDATION_ERROR` (id is not a 24-character hex ObjectId), `401 UNAUTHORIZED`, `404 NOT_FOUND`.

### PATCH /api/projects/:id

Request: any of `name` and `description`; at least one is required.

```json
{ "description": "Updated scope" }
```

Response `200`: `{ "project": { ... } }`.

Errors: `400 VALIDATION_ERROR` (empty body, unknown field such as `owner`), `401 UNAUTHORIZED`, `404 NOT_FOUND`, `409 CONFLICT` (renaming to a name this owner already uses).

### DELETE /api/projects/:id

Response `204` with no body.

Errors: `400 VALIDATION_ERROR`, `401 UNAUTHORIZED`, `404 NOT_FOUND`.

## Uploads

Routes under `/api/projects/:projectId/uploads`. Only the project's owner can use them; for anyone else the project looks missing and the response is `404 NOT_FOUND`.

### POST /api/projects/:projectId/uploads

Send `multipart/form-data` with one or both of these file fields:

- `packageLock`: `package-lock.json` (lockfile v2 or v3)
- `packageJson`: `package.json`

Rules:

- At least one file is required. Each file is at most 5 MB, one file per field, at most two files, and no other fields.
- Files are parsed in memory and discarded. Only the parsed dependency list is stored.
- With a lockfile, versions are exact and `approximate` is `false`. Without one (package.json only), versions are the minimum each declared range allows, `declaredRange` keeps the original range, and `approximate` is `true`.
- If both files are sent, the lockfile is the source and `package.json` is only checked for validity.
- Git, file, URL and workspace dependencies are not counted; they appear in `skipped` with a reason.
- Lockfile v1 is rejected. Regenerate it with npm 7 or later.
- At most 5,000 dependencies per upload.

Response `201`:

```json
{
  "upload": {
    "id": "6650f3e0a9b3d4e5f6a7b8cd",
    "projectId": "6650f2d1a9b3d4e5f6a7b8ca",
    "sourceType": "lockfile",
    "approximate": false,
    "counts": {
      "total": 9,
      "direct": 4,
      "transitive": 5,
      "dev": 3,
      "optional": 2,
      "skipped": 4
    },
    "createdAt": "2026-12-23T10:20:00.000Z",
    "dependencies": [
      {
        "name": "lodash",
        "version": "4.17.15",
        "declaredRange": null,
        "direct": true,
        "dev": false,
        "optional": false,
        "location": "node_modules/lodash"
      }
    ],
    "skipped": [
      {
        "name": "node_modules/local-lib",
        "spec": "node_modules/local-lib",
        "reason": "workspace or linked package"
      }
    ]
  }
}
```

Errors:

- `400 INVALID_FILE`: invalid JSON, wrong shape, lockfile v1, unsupported lockfile version, no files, no registry dependencies, invalid package name or version, more than 5,000 dependencies.
- `400 INVALID_UPLOAD`: a field other than `packageJson` or `packageLock`, more than one file in a field, or a text field in the request.
- `413 FILE_TOO_LARGE`: a file over 5 MB.
- `401 UNAUTHORIZED`, `404 NOT_FOUND` (project missing or not owned).

### GET /api/projects/:projectId/uploads

Query: `page` (default 1), `limit` (default 20, max 100).

Items are summaries: no `dependencies` or `skipped` arrays.

Response `200`:

```json
{
  "items": [
    {
      "id": "6650f3e0a9b3d4e5f6a7b8cd",
      "projectId": "6650f2d1a9b3d4e5f6a7b8ca",
      "sourceType": "lockfile",
      "approximate": false,
      "counts": {
        "total": 9,
        "direct": 4,
        "transitive": 5,
        "dev": 3,
        "optional": 2,
        "skipped": 4
      },
      "createdAt": "2026-12-23T10:20:00.000Z"
    }
  ],
  "page": 1,
  "limit": 20,
  "total": 1
}
```

Errors: `400 VALIDATION_ERROR`, `401 UNAUTHORIZED`, `404 NOT_FOUND`.

### GET /api/projects/:projectId/uploads/:uploadId

Response `200`: `{ "upload": { ... } }` with the full detail shown above.

Errors: `400 VALIDATION_ERROR` (invalid id), `401 UNAUTHORIZED`, `404 NOT_FOUND`.

### DELETE /api/projects/:projectId/uploads/:uploadId

Response `204` with no body. Deleting an upload also deletes its scans and their findings. Deleting a project also deletes all its uploads, scans and findings.

Errors: `400 VALIDATION_ERROR`, `401 UNAUTHORIZED`, `404 NOT_FOUND`.

### Manual testing with curl.exe (Windows PowerShell)

Use `curl.exe` (not the PowerShell alias `curl`). Fixtures are in `server/tests/fixtures/`.

```powershell
# upload a lockfile to a project
curl.exe -X POST "http://localhost:5000/api/projects/<projectId>/uploads" `
  -H "Authorization: Bearer <token>" `
  -F "packageLock=@server/tests/fixtures/lockfile-v3-basic.json"

# upload a package.json only (approximate results)
curl.exe -X POST "http://localhost:5000/api/projects/<projectId>/uploads" `
  -H "Authorization: Bearer <token>" `
  -F "packageJson=@server/tests/fixtures/package-json-basic.json"

# a file that is too large should return 413 (create one first)
fsutil file createnew server\tests\fixtures\too-big.tmp 5242881
curl.exe -X POST "http://localhost:5000/api/projects/<projectId>/uploads" `
  -H "Authorization: Bearer <token>" `
  -F "packageLock=@server/tests/fixtures/too-big.tmp"
Remove-Item server\tests\fixtures\too-big.tmp

# list and delete
curl.exe "http://localhost:5000/api/projects/<projectId>/uploads?limit=10" -H "Authorization: Bearer <token>"
curl.exe -X DELETE "http://localhost:5000/api/projects/<projectId>/uploads/<uploadId>" -H "Authorization: Bearer <token>"
```

## Scans

A scan checks an upload's dependencies against OSV.dev (known vulnerabilities) and, for direct dependencies, against the npm registry (risk signals). The scan runs inside the POST request, and the response comes back when it finishes.

### POST /api/projects/:projectId/uploads/:uploadId/scans

Rate limit: 20 per hour per IP. Returns `201` with the scan summary, even when the scan is partial or failed. Check `scan.status`.

Response `201`:

```json
{
  "scan": {
    "id": "6650f4a1a9b3d4e5f6a7b8ce",
    "projectId": "6650f2d1a9b3d4e5f6a7b8ca",
    "uploadId": "6650f3e0a9b3d4e5f6a7b8cd",
    "status": "completed",
    "riskScore": 40,
    "approximate": false,
    "counts": {
      "packages": 9,
      "direct": 4,
      "vulnerablePackages": 1,
      "findings": 1,
      "vulnerabilities": 1,
      "signals": 0,
      "bySeverity": { "critical": 1, "high": 0, "medium": 0, "low": 0, "unknown": 0 }
    },
    "coverage": [
      { "check": "osv", "status": "ok", "notChecked": [] },
      { "check": "npm-registry", "status": "ok", "notChecked": [] },
      { "check": "npm-downloads", "status": "ok", "notChecked": [] }
    ],
    "error": null,
    "startedAt": "2026-12-24T09:00:00.000Z",
    "finishedAt": "2026-12-24T09:00:04.000Z",
    "createdAt": "2026-12-24T09:00:00.000Z"
  }
}
```

`counts.packages` is the number of unique `name@version` pairs. `counts.direct` counts the direct pairs.

Status:

- `completed`: every check answered for everything it covers.
- `partial`: at least one check did not answer. `coverage` lists what was not checked. Findings found so far are kept.
- `failed`: no source gave an answer. There are no findings.
- `running`: the scan has not finished. This only stays visible if the server stopped during a scan.

Coverage checks:

- `osv`: every unique `name@version`.
- `npm-registry` and `npm-downloads`: direct dependencies only, one lookup per name, up to 200 names. Transitive packages get no npm signals.

`notChecked` reasons: `osv:<kind>` and `osv-detail:<kind>` for OSV, `registry:<kind>` and `downloads:<kind>` for npm, `no public download data` for a package npm does not know, `lookup limit reached` above 200 names. `<kind>` is `timeout`, `network`, `http`, `too-large` or `malformed`.

Timeouts and retries (all in `server/src/config/scan.config.js`): batch and npm requests time out after 10 s and retry twice. Advisory detail requests (`osv-detail`) time out after 20 s and retry twice, with 1 s then 2 s between attempts. A request that still fails is recorded as a gap in coverage, and the findings for the package are marked incomplete where the gap affects them.

Errors: `400 VALIDATION_ERROR`, `401 UNAUTHORIZED`, `404 NOT_FOUND` (project or upload missing or not owned, message `Upload not found`), `429 RATE_LIMITED`.

### GET /api/projects/:projectId/scans

Query: `page` (default 1), `limit` (default 20, max 100). Items are summaries, newest first.

Response `200`: `{ "items": [ ... ], "page": 1, "limit": 20, "total": 1 }`.

Errors: `400 VALIDATION_ERROR`, `401 UNAUTHORIZED`, `404 NOT_FOUND`.

### GET /api/projects/:projectId/scans/:scanId

Response `200`: `{ "scan": { ... } }` with the same fields as the POST response.

Errors: `400 VALIDATION_ERROR` (invalid id), `401 UNAUTHORIZED`, `404 NOT_FOUND` (message `Scan not found`).

### GET /api/projects/:projectId/scans/:scanId/findings

Query:

- `page` (default 1), `limit` (default 20, max 100).
- `severity`: `critical`, `high`, `medium`, `low` or `unknown`. Signals have no severity, so this filter returns only vulnerabilities.
- `type`: `vulnerability` or `signal`.
- `status`: `open`, `fixed` or `ignored`. This filters on the effective triage status (see Triage), so it is applied after triage is looked up.

Items are sorted by `score` (highest first), then by id.

Response `200`:

```json
{
  "items": [
    {
      "id": "6650f5b2a9b3d4e5f6a7b8cf",
      "scanId": "6650f4a1a9b3d4e5f6a7b8ce",
      "kind": "vulnerability",
      "signalKind": null,
      "fingerprint": "3f2a9c0e...",
      "packageName": "lodash",
      "ecosystem": "npm",
      "versions": ["4.17.15"],
      "direct": true,
      "dev": false,
      "osvId": "GHSA-35jh-r3h4-6jhm",
      "aliases": ["CVE-2021-23337"],
      "summary": "Command injection in lodash",
      "detail": null,
      "severity": "critical",
      "severitySource": "cvss3",
      "malicious": false,
      "fixedVersions": ["4.17.21"],
      "references": [
        { "type": "ADVISORY", "url": "https://github.com/advisories/GHSA-35jh-r3h4-6jhm" }
      ],
      "score": 40,
      "approximate": false,
      "status": "open",
      "reopened": false,
      "escalated": null,
      "triage": null
    }
  ],
  "page": 1,
  "limit": 20,
  "total": 1
}
```

A finding's `kind` is `vulnerability` (from OSV) or `signal` (from npm). For signals, `signalKind` is one of the kinds below and `detail` explains the signal.

`status`, `reopened`, `escalated` and `triage` are the effective triage view. See the Triage section.

Errors: `400 VALIDATION_ERROR` (unknown severity, type or status, unknown query field), `401 UNAUTHORIZED`, `404 NOT_FOUND`.

Scans stuck in `running` for more than 60 minutes are marked `failed`. The limit is longer than a slow but live scan can take in the worst case, so a live scan is not failed by mistake. A crashed scan therefore shows as failed up to an hour later (with the error "Scan did not finish; the server stopped during the scan.") and their findings are removed. This happens when the server starts and before scan reads, so a crashed scan never stays `running`.

### How severity is chosen

0. Malicious packages: if the advisory ID or any alias starts with `MAL-`, the finding is `critical` with `severitySource` set to `malicious`, and `malicious` is `true`. This overrides the steps below. OSV `MAL-` records describe malicious packages, not vulnerabilities.
1. The CVSS v3 base score, computed from the advisory's vector: critical 9.0 to 10.0, high 7.0 to 8.9, medium 4.0 to 6.9, low below 4.0.
2. Otherwise the OSV database label: `CRITICAL`, `HIGH`, `MODERATE` (medium) or `LOW`.
3. Otherwise `unknown`.

`severitySource` says which of these was used. Withdrawn advisories are ignored. CVSS v4 vectors are not scored, so they fall back to step 2 or 3.

### Malicious packages

A malicious package is reported as critical and gets full weight: no reach reduction for being transitive, and no dev reduction. Its install scripts run on developer machines, whether the package is direct, transitive, or dev-only. A malicious finding has no suggested safe version unless the advisory itself names a fixed version: `fixedVersions` holds only versions the advisory states, and it is empty otherwise. The fix advisor never invents a safe version for a malicious finding; it advises removal instead.

### Signals

- `new-release`: the installed version was published within the last 30 days.
- `low-downloads`: fewer than 1000 downloads in the last week.
- `deprecated`: npm marks the installed version as deprecated. `detail` holds npm's message.
- `unknown-package`: the name is not on the public npm registry, for example a private or misspelled package.

Thresholds are in `server/src/config/scan.config.js`.

### Risk score

Each finding:

```
score = min(100, (severity weight + signal weight) x reach x dev)
```

- Severity weight: critical 40, high 25, medium 10, low 3, unknown 5. Signal findings have none.
- Signal weight: `new-release` 10, `low-downloads` 10, `deprecated` 15, `unknown-package` 5.
- Reach: direct 1, transitive 0.5.
- Dev: 0.5 when the package is only a dev dependency, otherwise 1.
- Malicious findings (see Malicious packages) skip both reach and dev: their score is the severity weight alone, 40 for critical.

The scan score is `min(100, sum of finding scores)`. Examples: a critical direct vulnerability scores 40. A high transitive dev-only vulnerability scores 6.25. A malicious transitive dev-only package scores 40 (critical 40, with no reach or dev reduction).

### Fingerprints and merging

A finding's `fingerprint` is a SHA-256 of the project, ecosystem, package name and advisory id (or signal kind). The installed version is not part of it, so upgrading a package keeps the same fingerprint. Triage uses this to track a finding across rescans. When the same advisory affects two installed versions of one package in one upload, they become one finding with both versions in `versions`.

### Manual test (Windows PowerShell)

`scripts/manual-scan.ps1` registers a throwaway user, creates a project, uploads `server/tests/fixtures/lockfile-v3-basic.json`, scans it against the live OSV.dev and npm APIs, and prints the summary and findings. It then marks the first vulnerability as ignored, rescans, compares the two scans and prints fix advice. It needs the server running on `http://localhost:5000` unless you pass `-BaseUrl`. It has not been run yet.

```powershell
powershell -ExecutionPolicy Bypass -File scripts\manual-scan.ps1
powershell -ExecutionPolicy Bypass -File scripts\manual-scan.ps1 -BaseUrl http://localhost:5000
```

## Triage

Each finding can be marked `open`, `fixed` or `ignored`. Triage is stored per project and fingerprint, not per scan or upload, so it survives rescans and deleting an upload. Deleting the project deletes its triage.

Every triage change appends to the record's `history` (who, when, status, reason, note). The last 20 entries are kept.

### PATCH /api/projects/:projectId/scans/:scanId/findings/:findingId

Body:

```json
{ "status": "ignored", "reason": "Only used in tests", "note": "Revisit after the release" }
```

- `status`: `open`, `fixed` or `ignored`.
- `reason`: required when `status` is `ignored` (3 to 200 characters). Not allowed for any other status.
- `note`: optional, up to 500 characters.

Marking a finding `fixed` records when. Marking it `ignored` records the severity and malicious flag at that moment, so later changes can be flagged (see below).

Response `200`:

```json
{
  "finding": {
    "id": "6650f5b2a9b3d4e5f6a7b8cf",
    "packageName": "lodash",
    "status": "ignored",
    "reopened": false,
    "escalated": null,
    "triage": {
      "status": "ignored",
      "reason": "Only used in tests",
      "note": "Revisit after the release",
      "updatedAt": "2026-12-24T10:00:00.000Z"
    }
  }
}
```

Errors: `400 VALIDATION_ERROR` (missing or unexpected reason, unknown status), `401 UNAUTHORIZED`, `404 NOT_FOUND` (not your finding, or not in this scan).

### POST /api/projects/:projectId/findings/triage

Marks several findings at once.

```json
{ "findingIds": ["6650f5b2a9b3d4e5f6a7b8cf"], "status": "fixed" }
```

- `findingIds`: 1 to 100 unique ids, all findings in this project.
- The same `status`, `reason` and `note` rules as the single route.

All or nothing: if any id is not one of your findings in this project, nothing changes and the response is `404 NOT_FOUND`.

Response `200`: `{ "updated": 1 }`.

### The effective status

The `status` on a finding is what the user has decided, adjusted for the scan it appears in:

- `open`: never triaged, or reset to open.
- `fixed`: marked fixed, and this scan started before the fix.
- `ignored`: marked ignored.
- `reopened: true` (status `open`): marked fixed, but this scan started after the fix and still lists the finding.
- `escalated` (only on ignored findings): `became-malicious` when the finding is now malicious and was not at the decision, otherwise `severity-rose` when its severity is higher than at the decision. `null` otherwise.

The findings list accepts `?status=open|fixed|ignored` to filter on this effective status.

## History

### GET /api/projects/:projectId/history

The most recent scans of the project, oldest first. Query: `limit` (default 50, 1 to 200).

```json
{
  "items": [
    {
      "scanId": "6650f4a1a9b3d4e5f6a7b8ce",
      "uploadId": "6650f3a1a9b3d4e5f6a7b8cd",
      "status": "completed",
      "approximate": false,
      "startedAt": "2026-12-24T09:00:00.000Z",
      "finishedAt": "2026-12-24T09:00:04.000Z",
      "riskScore": 40,
      "riskDelta": 40,
      "vulnerabilities": 1,
      "vulnerablePackages": 1
    }
  ]
}
```

`riskDelta` is the change from the scan before it in this list. It is `null` for the first scan, and whenever either scan `failed` or is still `running`, because those have no meaningful score.

Errors: `400 VALIDATION_ERROR` (limit outside 1 to 200), `401 UNAUTHORIZED`, `404 NOT_FOUND`.

## Compare

### GET /api/projects/:projectId/compare?base=<scanId>&head=<scanId>

Compares two scans of the same project. Findings are matched by fingerprint.

```json
{
  "base": { "scanId": "...", "status": "completed", "riskScore": 30, "createdAt": "..." },
  "head": { "scanId": "...", "status": "completed", "riskScore": 40, "createdAt": "..." },
  "riskDelta": 10,
  "categories": {
    "new": {
      "count": 1,
      "truncated": false,
      "items": [{ "fingerprint": "...", "packageName": "qs" }]
    },
    "resolved": { "count": 1, "truncated": false, "items": [] },
    "notChecked": { "count": 0, "truncated": false, "items": [] },
    "severityChanged": { "count": 0, "truncated": false, "items": [] },
    "unchanged": { "count": 0, "truncated": false, "items": [] }
  }
}
```

- `new`: in head, not in base, and base did look at that package for that source. This is the only case where a finding is reported as new.
- `resolved`: in base, not in head, and head looked at that package for that source and did not fail. A finding is never called resolved just because the head scan missed it.
- `notChecked`: a finding we cannot classify, each with a `reason`:
  - `base-not-checked`: in head, not in base, but base did not check that package for that source (base failed, the advisory lookup for the package timed out, or the package was not in base). Base missing it is not evidence that it is new.
  - `head-not-checked`: in base, not in head, but head did not check it. We cannot say whether it was fixed.
- `severityChanged`: in both, with a different severity (`fromSeverity`, `toSeverity`).
- `unchanged`: in both, same severity.

Each list holds at most 200 items. `count` is the true total, and `truncated` is `true` when items were cut off. `riskDelta` is `null` when either scan failed.

Errors: `400 VALIDATION_ERROR` (missing `base` or `head`), `401 UNAUTHORIZED`, `404 NOT_FOUND` (a scan is not in this project, or not yours).

## Fix advice

### GET /api/projects/:projectId/scans/:scanId/fix-advice

One item per vulnerable package in the scan. The advice comes from known advisories only.

```json
{
  "scanId": "6650f4a1a9b3d4e5f6a7b8ce",
  "disclaimer": "Based on known advisories only. A suggested version is not guaranteed safe.",
  "items": [
    {
      "packageName": "lodash",
      "installed": ["4.17.15"],
      "dependency": "direct",
      "action": "upgrade",
      "suggestedVersion": "4.17.21",
      "majorChange": false,
      "command": "npm install lodash@4.17.21",
      "override": null,
      "parent": null,
      "malicious": false,
      "advisories": ["GHSA-35jh-r3h4-6jhm"],
      "reason": null
    }
  ]
}
```

How the suggestion is chosen:

- A fixed version is suggested only if no advisory for that package affects it. The advisory's affected ranges are checked, so a version that fixes one advisory but is still inside another is not suggested.
- The lowest such version is picked. A version in the same major is preferred. If the only safe version is in a newer major, `majorChange` is `true`.
- If the advisory's ranges cannot be read, no version is suggested (`reason: "unverifiable-ranges"`).
- If the scan could not read every advisory for the package (`incomplete: true`, which happens when OSV timed out or failed on one of its advisories), no version is suggested (`reason: "advisories-not-read"`). An unread advisory could name a different fix, so a version from the others could be wrong. Run the scan again to get a complete answer.
- `action` is `upgrade`, `remove` or `none`. `none` comes with a `reason` such as `no-fixed-version`, `no-safe-version` or `invalid-name`.

What to do with it:

- A direct dependency gets `command`: `npm install <name>@<version>`. If `majorChange` is `true`, expect breaking changes.
- A transitive dependency gets no command. It gets `override` (for `package.json` `overrides`) with `needsTesting: true`, and `parent` when the lockfile shows what pulls it in. Test the overrides before relying on them.
- A malicious package gets `action: "remove"` unless its advisory states a safe fixed version. Its `command` is `npm uninstall <name>` for a direct dependency. For a transitive one, remove the parent instead.

Errors: `400 VALIDATION_ERROR`, `401 UNAUTHORIZED`, `404 NOT_FOUND`.

## AI explainer

### POST /api/projects/:projectId/scans/:scanId/findings/:findingId/explain

Explains one vulnerability finding in plain English, using Groq. The answer is AI-generated and may be wrong; the fix advice is the source of truth.

- Needs a signed-in user who owns the project. Anyone else gets `404 NOT_FOUND`.
- Rate limit: 10 requests per user per hour, counting cached answers too (`RATE_LIMITED`, 429).
- Only public advisory data is sent to Groq: package name, installed versions, advisory ID, summary (cut to 500 characters), severity and fixed versions. No user, project or file data.
- The feature is off unless the server has `GROQ_API_KEY`. Without it the endpoint returns `503 AI_NOT_CONFIGURED`.
- Answers are cached per advisory, package, installed versions and model. A changed advisory gets a new answer. Failures are never cached.

Response `200`:

```json
{
  "explanation": {
    "text": "Attackers can pollute objects through minimist. Your 1.2.5 install is affected. Upgrade to 1.2.6 or later.",
    "model": "openai/gpt-oss-120b",
    "generatedAt": "2026-12-24T10:00:00.000Z",
    "cached": false
  },
  "disclaimer": "AI-generated and may be wrong. The fix advice is the source of truth."
}
```

The answer is checked before it is returned: it must be short, must name only the installed or fixed versions, and must not contain a package-manager command. An answer that fails the check is an error, not a trimmed answer.

Errors:

- `400 VALIDATION_ERROR`: invalid ID.
- `401 UNAUTHORIZED`: not signed in.
- `404 NOT_FOUND`: project, scan or finding missing, not owned, or the finding is not in this scan.
- `422 NOT_EXPLAINABLE`: the finding is a signal, or has no advisory ID.
- `429 RATE_LIMITED`: this user has used the hourly limit.
- `429 AI_RATE_LIMITED`: Groq is busy. Try again later.
- `502 AI_UNAVAILABLE`: Groq could not be reached, or returned an error.
- `502 AI_BAD_RESPONSE`: Groq's answer was empty, not JSON, too long, or failed the checks above.
- `503 AI_NOT_CONFIGURED`: no `GROQ_API_KEY` on the server.
- `504 AI_TIMEOUT`: Groq did not answer within 15 seconds.

No request is retried automatically.

---

## Export

### GET /api/projects/:projectId/scans/:scanId/export?format=md|csv

Downloads one scan as a report: Markdown (`format=md`) or CSV (`format=csv`).

- Needs a signed-in user who owns the project. Anyone else gets `404 NOT_FOUND`. A missing or unknown `format` gets `400 VALIDATION_ERROR`.
- Contains the project name, scan date, status, risk score, severity counts, coverage, every finding with its triage status, and fix advice. AI explanations are never included.
- A partial or failed scan starts with a warning and the list of packages that were not checked. In CSV every row repeats `scan_status` and `scan_warning`.
- Cells that start with `=`, `+`, `-`, `@`, tab or CR are prefixed with `'` so spreadsheets do not run them as formulas. Markdown escapes external text.
- Response headers: `Content-Type` is `text/markdown` or `text/csv` (UTF-8); `Content-Disposition: attachment; filename="depguard-<project>-<scanId>.md|csv"`.
- The CSV has one table. `record_type` says whether a row is the `scan`, a `not_checked` package, a `finding`, or a `fix_advice` item. It uses CRLF line endings and no byte-order mark.
- No rate limit beyond the auth check.

Use the Bearer header; the token is never put in the URL.

## Health

### GET /api/health

Response `200` when the database is connected, `503` otherwise:

```json
{ "status": "ok", "server": "up", "db": "connected" }
```
