# SafeStack — Security Controls & Threat Model Specification

SafeStack is architected around a defensive security model. Because the platform analyzes, manipulates, and tests potentially untrusted code and dependencies, strict controls exist to prevent supply-chain attacks, host compromise, data leakage, and unintended repository corruption.

---

## 1. Threat Model & Security Invariants

SafeStack operates under the assumption that:
1. **Uploaded projects and cloned repositories are untrusted.** They may contain malicious lifecycle scripts (`preinstall`, `postinstall`), Zip-Slip path traversal exploits, or symlinks pointing outside the workspace.
2. **Production branches must be immutable to automated tooling.** Automated tools must never have write access to `main`, `master`, or `production`.
3. **Automated merges are dangerous.** Breaking changes and subtle dependency regressions require human oversight. SafeStack will never auto-merge.
4. **Environment secrets must never leave the server.** External AI services or client browsers must never receive API keys or private tokens.

---

## 2. The 10 Core Security Controls

### Control 1: Zero Production Branch Modification
- **Mechanism**: The backend Git abstraction strictly isolates fixes to working copies. No code paths ever execute `git checkout main`, `git checkout master`, or `git push origin main`.
- **Guarantee**: Even if a fix fails catastrophically or introduces syntax errors, the user's primary codebase and production branch remain completely untouched.

### Control 2: Ephemeral Fix Sandboxes & Dedicated Branches
- **Mechanism**: Every remediation attempt creates a clean clone in `storage/working/fix-<uuid>`.
- **Branch Naming**: Dedicated branches are formed following the pattern `safestack/security-fix-<package>-<timestamp>`.
- **Lifecycle**: Sandbox workspaces remain isolated on disk during the fix review, retry, revert, and PR workflow, allowing developers to inspect diffs and test results.

### Control 3: Mandatory Re-Scan Gating
- **Mechanism**: Editing `package.json` and lockfiles is insufficient to mark a vulnerability as resolved.
- **Enforcement**: SafeStack triggers an automated secondary scan (`npm audit` and OSV API) inside the fix sandbox.
- **Rule**: If the vulnerability is still detected or if new vulnerabilities are introduced, the fix status is flagged as failed. A fix is marked `resolved` **only** when empirical before-vs-after scan results confirm zero remaining target vulnerabilities.

### Control 4: Unsafe Dependency Downgrade Rejection
- **Mechanism**: The `VersionValidator` service inspects proposed fixes using strict semver comparison (`semver.lt`, `semver.satisfies`).
- **Protection**: If an advisory or user suggests a package version lower than the currently installed version (e.g. attempting to downgrade a package to an older, potentially vulnerable release), the operation is halted immediately with status `unsafe_downgrade`.

### Control 5: Untrusted Code Execution Blocking (Docker Offline Safeguard)
- **Mechanism**: Compatibility tests (`npm test`, build scripts) execute arbitrary project code.
- **Strict Guard**: Before running test suites, `DockerService.checkAvailability()` pings the local Docker daemon.
- **Fail-Safe Behavior**: If Docker Desktop is stopped or unavailable, SafeStack **strictly blocks** running test scripts directly on the host operating system. The test execution aborts with error code `docker_unavailable_blocked`.
- **Lockfile Hygiene**: All dependency lockfile regeneration on the host executes with the `--ignore-scripts` flag, preventing malicious lifecycle scripts from executing during dependency resolution.

### Control 6: Isolated Container Runner Constraints
- **Base Image**: `node:22-alpine` (supported LTS) with minimal tooling (`DOCKER_NODE_IMAGE` configurable).
- **Non-Root Execution**: Runs under unprivileged user `safestack` (UID 1000).
- **Resource Limits**:
  - Memory: Capped at 512 MB (`--memory=512m`).
  - CPU: Limited to 1.0 CPU core (`--cpus=1.0`).
  - Execution Timeout: Hard timeout at 10 minutes (`DOCKER_TEST_TIMEOUT=600000`).
- **Network Isolation**: Restricts container network egress to prevent data exfiltration.

### Control 7: Zip-Slip & Decompression Bomb Protection
- **Path Traversal Guards**: Every file entry inside uploaded ZIP archives is sanitized using `path.normalize()` and validated against directory escapes (`..`).
- **Symlink Prevention**: Symlinks pointing outside the extraction boundary or targeting sensitive host files (`/etc/passwd`, Windows registry) are rejected.
- **Decompression Bomb Caps**:
  - Maximum total files: 50,000 files.
  - Maximum uncompressed size: 5 GB.
  - Maximum compression ratio: 100:1 (rejects suspicious high-compression files).

### Control 8: Strict Secret Hygiene & Zero Credential Leakage
- **Log Masking**: Custom Winston formatters intercept logs and strip keys matching `token`, `secret`, `authorization`, `password`, or `key`.
- **API Cleanliness**: The `/api/v1/integrations/status` endpoint exposes boolean capability indicators (`isConfigured: true`), never raw API keys or tokens.
- **Environment Segregation**: Production secrets (`.env`) are strictly included in `.gitignore` and `.dockerignore`.

### Control 9: GitHub Webhook Authentication & Replay Protection
- **HMAC-SHA256**: Every incoming GitHub webhook is validated against `GITHUB_WEBHOOK_SECRET` using `crypto.timingSafeEqual` to prevent timing attacks.
- **Idempotency & Replay Defense**:
  - In-memory bounded cache and `WebhookDelivery` MongoDB collection track delivery UUIDs (`X-GitHub-Delivery`) with 7-day TTL expiration.
  - Replayed delivery IDs are immediately discarded with status `Event delivery already processed` (idempotent duplicate defense).
  - Unconfigured webhook secrets return 500 `WEBHOOK_NOT_CONFIGURED` in production, rejecting unsigned requests.

### Control 10: Resource Ownership & IDOR Protection
- **Authorization Enforcement**: `assertProjectAccess()` validates that the requesting user owns the targeted project.
- **Demo Mode Isolation**: The default unauthenticated demo mode operates under a restricted synthetic user boundary (`DEMO_USER_ID`), preventing demo sessions from inspecting, altering, or deleting registered user projects.
