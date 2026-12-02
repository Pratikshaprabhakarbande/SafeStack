# SafeStack — Integration Status & External Services Matrix

This document provides a transparent, empirical breakdown of SafeStack's integrations with external services. It clearly distinguishes what has been verified with live external services versus what is mocked, locally simulated, or gated by optional credentials.

---

## 1. Integration Verification Matrix

| Service / Integration | Status | Verification Method | Live Service Behavior | Fallback / Offline Behavior |
| :--- | :--- | :--- | :--- | :--- |
| **npm audit CLI** | **Verified Real** | Local process execution (`child_process.execFile`) | Executes `npm audit --json` against project directory | Returns structured error if npm CLI missing |
| **Google OSV API** | **Verified Real** | Live HTTP requests (`axios.post` to `https://api.osv.dev`) | Queries Open Source Vulnerabilities database in real-time | Fails gracefully; falls back to `npm audit` results |
| **MongoDB Database** | **Verified Real** | Active database connection via Mongoose | Performs live CRUD operations, transactions, and indexing | Backend halts startup with descriptive error if DB unreachable |
| **Google Gemini AI** | **Verified Real + Fallback** | Live API (`gemini-3.5-flash`) + deterministic fallback | Calls `@google/generative-ai` (`gemini-3.5-flash`) with bounded retries (verified HTTP 200 live OK) | Uses `deterministic_fallback` dual-layer generator on 503/unconfigured states |
| **GitHub Repo Clone** | **Verified Real** | Local Git execution via `simple-git` | Clones public repos and authenticated private repos via Fine-Grained PAT (`HTTP 200`) | Fails gracefully if repository unreachable |
| **GitHub PR Creation** | **Verified Auth/Perms; Push Staged** | `GitHubService.checkRepoPermissions` (`hasAccess: true, canPush: true`) + PR preview | Authenticated as `Pratikshaprabhakarbande` (`HTTP 200`); remote push/PR creation staged awaiting approval | Preview generated safely; remote write blocked without explicit user approval |
| **GitHub Webhooks** | **Verified Real** | Crypto verification with `crypto.timingSafeEqual` | Validates live HMAC-SHA256 signatures and delivery UUIDs | Rejects invalid signatures with `401 Unauthorized` |
| **Docker Test Runner** | **Verified Real & Hardened** | Live container execution (`node:22-alpine` LTS) + offline host blocker | Runs tests in isolated container with `--network=none`, dropped capabilities, memory/CPU caps | **Blocks host test execution** (`docker_unavailable_blocked`) |

---

## 2. Detailed Integration Analysis

### 2.1 Google Gemini AI (`GeminiService`)
- **Real Service State**: Uses Google's official `@google/generative-ai` SDK configured for `gemini-3.5-flash` with bounded transient retries (`503`/`429` backoff) and dual-layer JSON output (**Technical Explanation** + **Simple Human-Readable Explanation**).
- **Credential Requirement**: Requires a valid `GEMINI_API_KEY` in `backend/.env`.
- **Offline / Zero-Key / Transient Outage Behavior**: When `GEMINI_API_KEY` is absent or upstream returns `503 Service Unavailable`, SafeStack preserves availability via `deterministic_fallback` (`usingFallback: true`), generating structured explanations strictly from verified advisory metadata without fabricating CVE/patch strings.
- **Evidence**: Verified live HTTP 200 (`gemini-3.5-flash`) response (`2026-12-02`) as well as automatic deterministic fallback on upstream `503` and in `verify_phase5_ai_explanations.ts`.

### 2.2 GitHub Repository Import & Pull Request Service
- **Real Service State**: Uses `simple-git` for Git operations and `@octokit/rest` for GitHub REST API calls.
- **Credential & Permission Verification**: Verified active Fine-Grained PAT authentication (`GET /user` -> HTTP `200`, login `Pratikshaprabhakarbande`) and repository permissions via `GitHubService.checkRepoPermissions('Pratikshaprabhakarbande', 'SafeStack')` (`{ hasAccess: true, canPush: true }`, repository role `admin/maintain/push/triage/pull: true`).
- **Remote Push & PR Status**: Controlled branch push and PR creation remain staged awaiting explicit user approval (never pushing remotely without confirmation; fine-grained write scopes `Contents: Read & write` and `Pull requests: Read & write` are exercised only on approved push/PR creation).
- **Safety Safeguard**: SafeStack strictly creates new branches (`safestack/security-fix-...`). SafeStack **never pushes to default branches (`main`/`master`/`production`) and never automatically merges pull requests**. Merging remains strictly under the user's manual control.
- **Evidence**: Public repo shallow clone verified live (`expressjs/cors`), token auth & repo permissions verified live (`2026-12-02`), and PR preview/isolation verified in `runAllTests.ts` and `verify_phase3_fix_engine.ts`.

### 2.3 Docker Isolated Container Runner (`DockerService` & `TestRunnerService`)
- **Real Service State**: Spawns ephemeral containers using `node:22-alpine` LTS (`DOCKER_NODE_IMAGE` configurable) with strict security constraints (`--security-opt=no-new-privileges`, `--cap-drop=ALL`, `--memory=512m`, `--cpus=1.0`, `--pids-limit=100`, `--network=none`). Verified operational against Docker Engine `29.7.2` (`DockerService.checkAvailability() === true`).
- **Requirement**: Requires Docker Desktop or the Linux `dockerd` daemon to be running.
- **Host Protection Safeguard**: If the Docker daemon is offline or stopped, SafeStack **strictly halts** rather than falling back to running untrusted project test scripts on the developer's host machine.
- **Evidence**: Live container execution and host blockage verified in automated tests and Phase 16/17 verification reports.

---

## 3. Manual Prerequisites for End-to-End Live Demonstration

To execute a complete live demo connecting to all external providers simultaneously:
1. **Docker**: Start Docker Desktop and build the base runner image:
   ```bash
   cd docker
   docker build -t safestack-test-runner:latest -f Dockerfile.test-runner .
   ```
2. **Google Gemini**: Obtain a free API key from Google AI Studio and configure `GEMINI_API_KEY` in `backend/.env`.
3. **GitHub**: Generate a fine-grained or classic Personal Access Token with `repo` permissions and configure `GITHUB_TOKEN` in `backend/.env`.
