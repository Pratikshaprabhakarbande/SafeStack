# SafeStack — Integration Status & External Services Matrix

This document provides a transparent, empirical breakdown of SafeStack's integrations with external services. It clearly distinguishes what has been verified with live external services versus what is mocked, locally simulated, or gated by optional credentials.

---

## 1. Integration Verification Matrix

| Service / Integration | Status | Verification Method | Live Service Behavior | Fallback / Offline Behavior |
| :--- | :--- | :--- | :--- | :--- |
| **npm audit CLI** | **Verified Real** | Local process execution (`child_process.execFile`) | Executes `npm audit --json` against project directory | Returns structured error if npm CLI missing |
| **Google OSV API** | **Verified Real** | Live HTTP requests (`axios.post` to `https://api.osv.dev`) | Queries Open Source Vulnerabilities database in real-time | Fails gracefully; falls back to `npm audit` results |
| **MongoDB Database** | **Verified Real** | Active database connection via Mongoose | Performs live CRUD operations, transactions, and indexing | Backend halts startup with descriptive error if DB unreachable |
| **Google Gemini AI** | **Verified Real + Fallback** | Live API (`gemini-3.5-flash`) + deterministic rule fallback | Calls `@google/generative-ai` (`gemini-3.5-flash`) with live key | Automatically uses deterministic 7-section rule-based generator |
| **GitHub Repo Clone** | **Verified Real** | Local Git execution via `simple-git` | Clones public repos and authenticated private repos via token | Fails gracefully if repository unreachable |
| **GitHub PR Creation** | **Verified Preview & Safeguard** | Local Git branch isolation + PR preview generator | Prepares branch and preview; pushes when token has `repo` write permissions | Preview generated safely; remote write prevented without explicit approval |
| **GitHub Webhooks** | **Verified Real** | Crypto verification with `crypto.timingSafeEqual` | Validates live HMAC-SHA256 signatures and delivery UUIDs | Rejects invalid signatures with `401 Unauthorized` |
| **Docker Test Runner** | **Verified Real & Hardened** | Live container execution (`node:22-alpine` LTS) + offline host blocker | Runs tests in isolated container with `--network=none`, dropped capabilities, memory/CPU caps | **Blocks host test execution** (`docker_unavailable_blocked`) |

---

## 2. Detailed Integration Analysis

### 2.1 Google Gemini AI (`GeminiService`)
- **Real Service State**: The backend integration uses Google's official `@google/generative-ai` SDK configured for model `gemini-3.5-flash` (updated and verified live in Phase 15 & 17).
- **Credential Requirement**: Requires a valid `GEMINI_API_KEY` in `backend/.env`.
- **Offline / Zero-Key Behavior**: When `GEMINI_API_KEY` is empty, unset, or set to placeholder text, the service does not crash or fail the request. Instead, it engages `generateFallbackExplanation()`, generating a high-quality, student-friendly 7-section structured explanation derived directly from vulnerability advisory metadata.
- **Evidence**: Verified live with real API generation (Phase 15 & Phase 17) and verified with deterministic fallback in test suite (`runAllTests.ts`).

### 2.2 GitHub Repository Import & Pull Request Service
- **Real Service State**: Uses `simple-git` for Git operations and `@octokit/rest` for GitHub REST API calls.
- **Credential Requirement**: Requires a valid `GITHUB_TOKEN` with `repo` permissions to push branches and open pull requests against repositories.
- **Current Token Diagnosis**: The configured token returns `401 Bad credentials` (expired or revoked). SafeStack gracefully generates a comprehensive local PR preview with diff and safety guarantees without attempting invalid writes.
- **Safety Safeguard**: SafeStack strictly creates new branches (`safestack/security-fix-...`). SafeStack **never pushes to default branches (`main`/`master`) and never automatically merges pull requests**. Merging remains strictly under the user's manual control.
- **Evidence**: Branch isolation and PR generation verified in automated tests (`runAllTests.ts`) and end-to-end fix verification (`phase17_e2e_fix_verification.ts`).

### 2.3 Docker Isolated Container Runner (`DockerService` & `TestRunnerService`)
- **Real Service State**: Spawns ephemeral containers using `node:22-alpine` LTS (`DOCKER_NODE_IMAGE` configurable) with strict security constraints (`--security-opt=no-new-privileges`, `--cap-drop=ALL`, `--memory=512m`, `--cpus=1.0`, `--pids-limit=100`, `--network=none`). Verified operational with Docker Desktop.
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
