# SafeStack — REST API Reference Specification

Base URL: `http://localhost:3000/api/v1` (Default)  
Content-Type: `application/json` (unless multipart for uploads)  
Authentication: Bearer Token via HTTP Header `Authorization: Bearer <JWT>` (or demo fallback mode)

---

## 1. System & Meta Endpoints

### `GET /api/v1/health`
Returns the operational health and uptime status of the backend API.
- **Authentication**: None
- **Response `200 OK`**:
```json
{
  "success": true,
  "message": "SafeStack API is running",
  "timestamp": "2026-10-23T10:00:00.000Z",
  "version": "1.0.0"
}
```

### `GET /api/v1/integrations/status`
Returns integration status for external services (safe: never leaks keys or secrets).
- **Authentication**: None
- **Response `200 OK`**:
```json
{
  "success": true,
  "data": {
    "gemini": {
      "configured": true,
      "mode": "gemini-1.5-pro",
      "fallbackAvailable": true
    },
    "github": {
      "tokenConfigured": true,
      "appConfigured": false
    },
    "docker": {
      "available": false,
      "isolationMode": "host_blocked_safe"
    }
  }
}
```

---

## 2. Authentication Endpoints (`/api/v1/auth`)

### `POST /api/v1/auth/register`
Creates a new user account.
- **Request Body**:
```json
{
  "email": "user@example.com",
  "password": "Password123!",
  "name": "Security Engineer"
}
```
- **Response `201 Created`**:
```json
{
  "success": true,
  "data": {
    "user": {
      "id": "60d0fe4f5311236168a109ca",
      "email": "user@example.com",
      "name": "Security Engineer"
    },
    "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
  }
}
```

### `POST /api/v1/auth/login`
Authenticates an existing user and returns access/refresh JWTs.
- **Request Body**:
```json
{
  "email": "user@example.com",
  "password": "Password123!"
}
```
- **Response `200 OK`**: Returns user profile and signed JWT tokens.

### `GET /api/v1/auth/me`
Retrieves the currently authenticated user's profile.
- **Authentication**: Required (`Bearer <token>`)
- **Response `200 OK`**: Returns active user record without password hash.

---

## 3. Project Management Endpoints (`/api/v1/projects`)

### `POST /api/v1/projects/upload`
Uploads a Node.js project archive (`.zip`). Protected by Zip-Slip extraction guards.
- **Content-Type**: `multipart/form-data`
- **Body**: Form field `project` containing the `.zip` file.
- **Response `201 Created`**:
```json
{
  "success": true,
  "data": {
    "project": {
      "id": "60d0fe4f5311236168a109cb",
      "name": "vulnerable-app",
      "type": "upload",
      "packageManager": "npm",
      "totalDependencies": 42
    }
  }
}
```

### `POST /api/v1/projects/github`
Clones a remote repository into an isolated sandbox using configured GitHub credentials.
- **Request Body**:
```json
{
  "repoUrl": "https://github.com/owner/repository",
  "branch": "main"
}
```
- **Response `201 Created`**: Cloned project object with detected dependencies.

### `GET /api/v1/projects`
Lists all projects accessible to the authenticated user (or demo projects if unauthenticated).
- **Response `200 OK`**: Array of project objects with latest scan summary.

### `GET /api/v1/projects/:id`
Retrieves single project details including dependency graph summary.
- **Response `200 OK`**: Single project object.
- **Response `404 Not Found`**: If project does not exist or user lacks access.

### `DELETE /api/v1/projects/:id`
Deletes a project record and cleans up associated working directories from disk.
- **Response `200 OK`**: Deletion confirmation.

---

## 4. Vulnerability Scanning Endpoints (`/api/v1/scans`)

### `POST /api/v1/scans`
Initiates a dual-engine vulnerability scan (`npm audit` + OSV API) for a project.
- **Request Body**:
```json
{
  "projectId": "60d0fe4f5311236168a109cb"
}
```
- **Response `202 Accepted`**:
```json
{
  "success": true,
  "data": {
    "scanId": "60d0fe4f5311236168a109cc",
    "status": "pending",
    "message": "Scan initiated successfully"
  }
}
```

### `GET /api/v1/scans/:id`
Retrieves scan execution status and summary counters.
- **Response `200 OK`**:
```json
{
  "success": true,
  "data": {
    "id": "60d0fe4f5311236168a109cc",
    "status": "completed",
    "summary": {
      "critical": 1,
      "high": 2,
      "medium": 0,
      "low": 1,
      "total": 4,
      "fixable": 3
    }
  }
}
```

### `GET /api/v1/scans/:id/results`
Returns comprehensive list of vulnerabilities detected during the scan.

---

## 5. Vulnerability Details & AI Explanations (`/api/v1/vulnerabilities`)

### `GET /api/v1/vulnerabilities/:id`
Retrieves vulnerability details including affected versions, advisory IDs, and CVSS score.

### `POST /api/v1/vulnerabilities/:id/explain`
Generates or retrieves a 7-section structured explanation powered by Google Gemini AI (or deterministic fallback if API key is not configured).
- **Response `200 OK`**:
```json
{
  "success": true,
  "data": {
    "explanation": {
      "whatHappened": "...",
      "whyItMatters": "...",
      "affectedPackage": "...",
      "recommendedVersion": "...",
      "safeStackRecommendation": "...",
      "whatSafeStackWillTest": "...",
      "safetyGuarantee": "SafeStack will never modify your main/master branch."
    },
    "source": "gemini" 
  }
}
```

---

## 6. Safe Fix Engine (`/api/v1/fixes`)

### `POST /api/v1/fixes`
Launches the automated safe fix pipeline for a specific vulnerability.
- **Safety Invariant**: Strictly operates in `storage/working/fix-<uuid>` on a dedicated `safestack/security-fix-...` branch. Rejects unsafe downgrades.
- **Request Body**:
```json
{
  "vulnerabilityId": "60d0fe4f5311236168a109cd",
  "targetVersion": "4.17.21"
}
```
- **Response `200 OK`**: Fix session details including before/after comparison and compatibility test status.

### `GET /api/v1/fixes/:id`
Returns current fix status, compatibility test logs, and re-scan validation results.

### `POST /api/v1/fixes/:id/retry`
Retries fix using an alternative semver-compatible minor or patch version.

### `POST /api/v1/fixes/:id/revert`
Cleans up the sandbox working directory and aborts the fix.

---

## 7. Pull Request Generation (`/api/v1/pull-requests`)

### `POST /api/v1/pull-requests`
Pushes the verified fix branch to the remote GitHub repository and opens a pull request.
- **Safety Invariant**: SafeStack never automatically merges pull requests.
- **Request Body**:
```json
{
  "fixId": "60d0fe4f5311236168a109ce",
  "title": "fix(security): resolve CVE-2021-23337 in lodash",
  "description": "SafeStack automated dependency update."
}
```
- **Response `201 Created`**:
```json
{
  "success": true,
  "data": {
    "pullRequest": {
      "id": "60d0fe4f5311236168a109cf",
      "prNumber": 12,
      "prUrl": "https://github.com/owner/repo/pull/12",
      "branchName": "safestack/security-fix-lodash-1700000000",
      "status": "open"
    }
  }
}
```

---

## 8. Webhooks (`/api/v1/webhooks`)

### `POST /api/v1/webhooks/github`
Receives GitHub App / repository webhook events.
- **Headers**:
  - `X-Hub-Signature-256`: `sha256=<hmac>` (verified with `timingSafeEqual`)
  - `X-GitHub-Delivery`: Unique UUID for replay attack prevention
  - `X-GitHub-Event`: Event name (`pull_request`, `push`, etc.)
- **Response `200 OK`**: `{ "received": true }`
- **Response `401 Unauthorized`**: If HMAC signature fails or delivery ID is replayed.
