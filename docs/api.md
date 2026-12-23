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

## Health

### GET /api/health

Response `200` when the database is connected, `503` otherwise:

```json
{ "status": "ok", "server": "up", "db": "connected" }
```
