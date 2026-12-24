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
      "approximate": false
    }
  ],
  "page": 1,
  "limit": 20,
  "total": 1
}
```

A finding's `kind` is `vulnerability` (from OSV) or `signal` (from npm). For signals, `signalKind` is one of the kinds below and `detail` explains the signal.

Errors: `400 VALIDATION_ERROR` (unknown severity or type, unknown query field), `401 UNAUTHORIZED`, `404 NOT_FOUND`.

### How severity is chosen

0. Malicious packages: if the advisory ID or any alias starts with `MAL-`, the finding is `critical` with `severitySource` set to `malicious`, and `malicious` is `true`. This overrides the steps below. OSV `MAL-` records describe malicious packages, not vulnerabilities.
1. The CVSS v3 base score, computed from the advisory's vector: critical 9.0 to 10.0, high 7.0 to 8.9, medium 4.0 to 6.9, low below 4.0.
2. Otherwise the OSV database label: `CRITICAL`, `HIGH`, `MODERATE` (medium) or `LOW`.
3. Otherwise `unknown`.

`severitySource` says which of these was used. Withdrawn advisories are ignored. CVSS v4 vectors are not scored, so they fall back to step 2 or 3.

### Malicious packages

A malicious package is reported as critical and gets full weight: no reach reduction for being transitive, and no dev reduction. Its install scripts run on developer machines, whether the package is direct, transitive, or dev-only. A malicious finding has no suggested safe version unless the advisory itself names a fixed version: `fixedVersions` holds only versions the advisory states, and it is empty otherwise. Phase 4's fix advisor must not invent a safe version for a malicious finding.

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

A finding's `fingerprint` is a SHA-256 of the project, ecosystem, package name and advisory id (or signal kind). The installed version is not part of it, so upgrading a package keeps the same fingerprint. Triage (Phase 4) uses this to track a finding across rescans. When the same advisory affects two installed versions of one package in one upload, they become one finding with both versions in `versions`.

### Manual test (Windows PowerShell)

`scripts/manual-scan.ps1` registers a throwaway user, creates a project, uploads `server/tests/fixtures/lockfile-v3-basic.json`, scans it against the live OSV.dev and npm APIs, and prints the summary and findings. It needs the server running on `http://localhost:5000` unless you pass `-BaseUrl`.

```powershell
powershell -ExecutionPolicy Bypass -File scripts\manual-scan.ps1
powershell -ExecutionPolicy Bypass -File scripts\manual-scan.ps1 -BaseUrl http://localhost:5000
```

## Health

### GET /api/health

Response `200` when the database is connected, `503` otherwise:

```json
{ "status": "ok", "server": "up", "db": "connected" }
```
