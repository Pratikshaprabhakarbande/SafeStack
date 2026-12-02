# SafeStack — System Architecture & Component Specification

SafeStack is an AI-powered software supply-chain security platform designed to detect, explain, and safely remediate open-source dependency vulnerabilities in Node.js applications without endangering production branches.

---

## 1. High-Level Architectural Diagram

```
+-----------------------------------------------------------------------------------+
|                                 USER INTERFACE                                    |
|   React 18 + TypeScript + Vite + Tailwind CSS (SPA)                               |
|   - Dashboard & Metrics      - ZIP Upload / GitHub Import   - Dependency Tree     |
|   - Vulnerability Detail     - 7-Section AI Explanations    - Fix & PR Launcher   |
+------------------------------------------+----------------------------------------+
                                           | HTTP / REST (VITE_API_URL)
                                           v
+-----------------------------------------------------------------------------------+
|                             BACKEND API SERVICE (Express)                         |
|                                                                                   |
|  [Security Middleware]                                                            |
|  - Helmet (HTTP headers)     - CORS origin check            - Rate Limiter        |
|  - JWT Authentication        - HMAC-SHA256 Webhook Auth     - Error Handler       |
|                                                                                   |
|  [Controllers & Routing]                                                          |
|  - /api/v1/projects          - /api/v1/scans                - /api/v1/auth        |
|  - /api/v1/vulnerabilities   - /api/v1/fixes                - /api/v1/pull-requests|
|  - /api/v1/webhooks          - /api/v1/integrations/status  - /api/v1/health      |
+------------------------------------------+----------------------------------------+
         |                                 |                                |
         v                                 v                                v
+------------------+             +--------------------+            +----------------+
|  DATABASE LAYER  |             | CORE SCAN ENGINES  |            | AI EXPLANATION |
|  MongoDB 6+      |             |                    |            |                |
|  - Users         |             | 1. npm audit CLI   |            | Google Gemini  |
|  - Projects      |             | 2. Google OSV REST |            | Generative AI  |
|  - Scans         |             | 3. Semver Engine   |            |                |
|  - Vulnerabilities             +---------+----------+            | Deterministic  |
|  - Fixes                                 |                       | Fallback       |
|  - PullRequests                          v                       +----------------+
|  - Webhooks                    +--------------------+
+------------------+             |  SAFE FIX PIPELINE |
                                 |                    |
                                 | - Sandbox Working  |
                                 |   Copy Isolation   |
                                 | - Fix Branching    |
                                 | - Lockfile Patch   |
                                 | - Isolated Tests   |
                                 | - Mandatory Re-Scan|
                                 | - GitHub PR Push   |
                                 +---------+----------+
                                           |
                                           v
                                 +--------------------+
                                 | CONTAINER RUNNER   |
                                 |                    |
                                 | Dockerode / Alpine |
                                 | Container Isolation|
                                 | (Blocked on host   |
                                 | if Docker offline) |
                                 +--------------------+
```

---

## 2. Component Breakdown

### 2.1 Frontend Client (`frontend/`)
- **Technology Stack**: React 18, Vite 5, TypeScript 5, Tailwind CSS 3, React Router v6.
- **Role**: Presentation and interaction layer for developer workflows.
- **Key Modules**:
  - `LandingPage`: Product overview, security principles, and entry CTA.
  - `Dashboard`: Aggregated metrics (Critical/High/Medium/Low counts), project listing, quick action bar, integration health badges (`@username` GitHub status, Gemini AI readiness).
  - `ProjectUpload`: Multi-mode input supporting drag-and-drop ZIP archives (Zip-Slip validated) and GitHub repository URLs.
  - `ScanResults`: Detailed vulnerability inventory, filterable by severity, exploitability, and package type (direct vs transitive).
  - `VulnerabilityDetail`: In-depth CVE/GHSA inspection, dependency path visualization, 7-section structured AI explanation viewer, and one-click fix trigger.

### 2.2 Backend Application (`backend/`)
- **Technology Stack**: Node.js 18 LTS, Express 4, TypeScript 5, Mongoose 8.
- **Role**: Business logic orchestration, vulnerability aggregation, fix sandboxing, and security policy enforcement.
- **Key Subsystems**:
  - `ExtractionService`: High-throughput ZIP archive processing with strict Zip-Slip protection, size/count ratio caps, and directory canonicalization.
  - `ScannerService`: Dual-scanner aggregation engine combining `npm audit --json` with the Google Open Source Vulnerabilities (`OSV`) REST API.
  - `GeminiService`: Formats structured prompts to return standardized 7-section security explanations. Features an offline deterministic rule-based fallback when the API key is not configured.
  - `FixService`: Coordinates isolated sandbox copies in `storage/working/fix-<uuid>`, checks for unsafe downgrades, updates dependency constraints, executes lockfile regenerations, and enforces mandatory re-scanning.
  - `DockerService` & `TestRunnerService`: Dispatches untrusted project test suites into isolated `safestack-test-runner` Docker containers (`node:22-alpine` LTS, configurable via `DOCKER_NODE_IMAGE`) with strict resource, memory (512MB), CPU (1.0 core), and network restrictions. **Strict Security Gate**: If Docker is unavailable, untrusted project execution is strictly blocked.
  - `PullRequestService`: Pushes fix branches (`safestack/security-fix-...`) to origin and opens GitHub Pull Requests using authenticated GitHub App or Personal Access Tokens (`@octokit/rest`).

### 2.3 Storage Subsystem (`storage/`)
- `storage/uploads/`: Persistent store for incoming compressed ZIP archives before extraction.
- `storage/working/`: Isolated sandboxes for cloned GitHub repositories and ephemeral fix working copies (`fix-<uuid>`). Working copies are automatically cleaned up upon fix completion or failure.

### 2.4 Database Subsystem (`MongoDB`)
- Mongoose schemas with indexed querying:
  - `User`: Accounts, hashed credentials (`bcrypt`), GitHub installation IDs, and demo user markers.
  - `Project`: Project metadata, source type (`upload` vs `github`), local path, repository URL, default branch.
  - `Scan`: Scan sessions, execution status (`pending`, `running`, `completed`, `failed`), and severity summary counters.
  - `Vulnerability`: Detailed vulnerability records, CVE/GHSA IDs, CVSS scores, affected packages, fixed versions, and AI explanations.
  - `Fix`: Remediation lifecycle records, target vulnerability, old/new versions, sandbox paths, compatibility test results, and delta comparisons.
  - `PullRequest`: Upstream GitHub pull request references, PR URLs, branch names, and webhook delivery status.
  - `WebhookDelivery`: Audit log for incoming GitHub webhook payloads to ensure idempotency and replay protection.

---

## 3. Core Safety Rules & Invariants

SafeStack enforces five architectural invariants that cannot be bypassed:

1. **Production Branch Invariant**: The backend code contains zero paths that execute `git push` or branch writes against `main`, `master`, or `production`. All fixes operate on isolated branches named `safestack/security-fix-<package>-<timestamp>`.
2. **Merge Invariant**: SafeStack never automatically merges pull requests. The final merge decision remains exclusively in human hands on GitHub.
3. **Re-Scan Gating Invariant**: A fix cannot transition to `resolved` status based solely on package.json edits. It requires a fresh vulnerability scan demonstrating that the targeted vulnerability is eliminated and no new vulnerabilities are introduced.
4. **Untrusted Code Execution Invariant**: If Docker isolation is unavailable, SafeStack will not execute untrusted project scripts on the host system. Test runners return `docker_unavailable_blocked`.
5. **Secret Redaction Invariant**: Logging formatters and API responses scrub API keys, tokens, and authorization credentials. Client-facing status endpoints return boolean flags (`isAvailable: true`), never raw secrets.
