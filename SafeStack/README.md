# SafeStack — AI-Powered Software Supply-Chain Security Platform

SafeStack is an AI-powered software supply-chain security platform that detects vulnerable open-source dependencies in Node.js applications and helps developers safely fix them without directly modifying their `main`, `master`, or `production` branch.

---

## 🔒 Critical Safety Rule

> [!IMPORTANT]
> **SafeStack MUST NEVER directly modify:**
> - `main`
> - `master`
> - `production`
> - User's original repository files
> 
> All automated fixes occur inside an isolated sandbox working copy on a dedicated SafeStack branch (`safestack/security-fix-<package>-<timestamp>`).
> **SafeStack NEVER automatically merges Pull Requests.** The final merge decision always belongs to the user.

```
Original Repository / Uploaded ZIP
               ↓
SafeStack creates isolated working copy
               ↓
SafeStack creates fix branch (safestack/security-fix-...)
               ↓
Controlled package.json update (smallest safe semver)
               ↓
Controlled package-lock.json update (no audit fix --force)
               ↓
Compatibility tests in Docker sandbox (fail-closed if unavailable)
               ↓
Security re-scan & Before vs After comparison
               ↓
Git commit & push to fix branch
               ↓
Create Pull Request with security context & PR preview
               ↓
USER REVIEWS & DECIDES WHETHER TO MERGE ON GITHUB
```

---

## 📌 Problem Statement

Modern web applications rely heavily on third-party npm dependencies. When security vulnerabilities (CVEs/GHSAs) are announced, developers face two major obstacles:
1. **Cryptic scanner alerts:** Tools like `npm audit` flag dozens of vulnerabilities without plain-English explanations or actionable context.
2. **Fear of breaking production:** Automated tools (or dangerous commands like `npm audit fix --force`) often introduce breaking API changes that break builds and production environments.

SafeStack solves this by pairing transparent AI-assisted vulnerability explanations with an isolated, test-verified automated fix pipeline that guarantees zero risk to the developer's main branch.

---

## ✨ Features

- **Project Input Options:**
  - **Large ZIP Uploads:** Drag-and-drop or select project ZIP archives with Zip-Slip path traversal protection, package.json validation, and streaming disk-based upload handling supporting large archives (configurable via `MAX_UPLOAD_SIZE_MB=1024`).
  - **GitHub Import & Association:** Clone public or authenticated repositories (`owner/repo` or full URL) into isolated workspace sandboxes using your configured `GITHUB_TOKEN`. Connect ZIP projects to their GitHub repo at any time.
- **Supply-Chain Dashboard & 3D Landing Experience:**
  - Interactive 3D perspective carousel landing showcase (`prefers-reduced-motion` compliant) highlighting SafeStack's end-to-end remediation pipeline.
  - Full vulnerability metrics verified against deduplicated findings: Total, Critical, High, Medium, Low, Fixable, and Manual Review.
  - Interactive Severity Tooltips, Security Score Gauge, and mobile-responsive accessible controls.
  - Integration Status Bar: Real-time Docker Engine availability, GitHub connectivity, and Gemini AI status badges.
  - Direct quick actions: `Scan Project`, `View Vulnerabilities`, `AI Explain`, `Apply Safe Fix` (rendered exclusively for eligible vulnerabilities), `Re-scan`, and `Create Pull Request`.
- **Dependency Detection:**
  - Normalized inventory of direct production, development, and transitive dependencies.
  - Supports modern npm lockfiles (`package-lock.json` v2/v3 `packages` map) and legacy lockfiles (v1).
- **Vulnerability Scanning & Accuracy:**
  - Dual scanner engine integrating `npm audit --json` and Google's `OSV API` with CVE/GHSA/alias correlation and instance-level preservation across distinct dependency versions and subtrees.
  - Authoritative advisory version range validation (rejects unsafe downgrades and marks advisories without verified patches as Manual Review).
  - Strict separation of **remediation eligibility** (`eligible_auto_fix`, `patch_unavailable`, `manual_review_required`, `already_safe`, `unsafe_downgrade`) from **fix execution state** (`pending`, `completed`, `compatibility_issue`, `docker_unavailable_blocked`, `cancelled`, `failed`).
- **Dual-Layer Educational AI Explanations:**
  - Structured explanations providing both a concise **Technical Explanation** (cybersecurity terminology, CVE/CWE context) and a **Simple Human-Readable Explanation**, plus expandable *What went wrong?*, *Why is it dangerous?*, exact affected package/version, advisory-verified patched version (never fabricated), and step-by-step guidance.
  - Powered by Google Gemini AI (with bounded transient-error retries) and an offline-capable **Deterministic Verified Fallback**, with explicit source attribution and `SafeMarkdown` XSS sanitization (blocks `javascript:`/`data:` URLs and raw HTML injection).
- **Safe Fix Engine:**
  - Creates sandbox copy in `storage/working/fix-<uuid>`.
  - Creates dedicated branch `safestack/security-fix-<pkg>-<timestamp>`.
  - Rejects unsafe downgrades and invalid versions.
  - Controlled lockfile regeneration (strictly avoids `npm audit fix --force`).
- **Isolated Compatibility Testing:**
  - Hardened Docker container execution (`node:22-alpine` LTS, configurable via `DOCKER_NODE_IMAGE`) with dropped capabilities (`--cap-drop=ALL`), non-root execution (`--security-opt=no-new-privileges`), memory limit (512MB), CPU limit (1.0), PID limits, and network isolation (`--network=none`).
  - Automatic named-pipe discovery on Windows (`//./pipe/dockerDesktopLinuxEngine` and `//./pipe/docker_engine`).
  - **Fail-Closed Host Safeguard:** If Docker Desktop is inactive, untrusted project test code is strictly BLOCKED on the host (`docker_unavailable_blocked`), and lockfiles regenerate with `--ignore-scripts`.
- **Failed Fix Resolution:**
  - If tests fail, SafeStack flags `compatibility_issue` and provides user options:
    - `[Try Recommended Compatible Version]` (semver minor/patch fallback)
    - `[Revert Fix]` (clean restore to original dependencies)
    - `[Review Manually]` (live terminal logs inspection)
- **Security Re-Scan & Delta:**
  - Verifies vulnerability elimination on the updated workspace.
  - Computes Before vs After severity comparison table (e.g. Total: 10 → 0).
- **Pull Request Creation & Preview:**
  - Previews complete PR title, body, diff, and verification evidence.
  - Requires explicit user confirmation before pushing any remote branch or creating a GitHub PR.
  - Never modifies `main` or production branches; never auto-merges.

---

## 📚 Documentation Library

Exhaustive guides and technical specifications are available in the [`docs/`](./docs) directory:

- [**System Architecture & Pipeline**](./docs/ARCHITECTURE.md): Comprehensive system layers, component interactions, and data models.
- [**REST API Reference**](./docs/API_REFERENCE.md): Full OpenAPI/REST specification for all 22+ endpoints with request/response schemas.
- [**Security Controls & Threat Model**](./docs/SECURITY_CONTROLS.md): The 10 core security controls, invariants, and mitigation mechanisms.
- [**Developer Setup Guide**](./docs/SETUP_GUIDE.md): Local development setup guide for Windows, macOS, and Linux.
- [**Production Deployment & Staging**](./docs/DEPLOYMENT_GUIDE.md): Multi-stage Docker configurations, cloud hosting options, and staging checklists.
- [**Quality Assurance & Testing Guide**](./docs/TESTING_GUIDE.md): Detailed breakdown of backend and frontend automated test suites and boundaries.
- [**Integration Status Matrix**](./docs/INTEGRATION_STATUS.md): Empirical status matrix comparing verified live services vs simulated/mocked services.
- [**Troubleshooting Manual**](./docs/TROUBLESHOOTING.md): Diagnostic and resolution runbook for MongoDB, Docker, Gemini AI, GitHub API, and CORS.
- [**Known Limitations & Readiness Assessment**](./docs/KNOWN_LIMITATIONS.md): Transparent inventory of scope boundaries, testing gaps, and what remains unverified.
- [**Pre-Deployment Checklist**](./docs/PRE_DEPLOYMENT_CHECKLIST.md): Step-by-step verification checklist required before any production deployment.

---

## 🛠️ Technology Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 18, Vite, TypeScript, Tailwind CSS, React Router v6, Lucide Icons, React Hot Toast |
| **Backend** | Node.js 18+, Express, TypeScript, Mongoose, MongoDB |
| **Security & Scanning** | `npm audit --json`, OSV REST API, Helmet.js, Express Rate Limit |
| **Git & GitHub** | `simple-git`, `@octokit/rest` |
| **AI / ML** | Google Gemini API (`@google/generative-ai`) with deterministic fallback |
| **Testing & Isolation** | Hardened Docker container runner (`node:22-alpine` LTS), `dockerode`, ts-node test suite |

---

## 🚀 Installation & Setup

### 1. Prerequisites
- **Node.js**: v18.0.0 or higher
- **npm**: v9.0.0 or higher
- **MongoDB**: v6.0 or higher (running locally on port 27017 or remote URI)
- **Docker Desktop** *(Optional)*: If running, SafeStack executes tests in isolated containers; otherwise, untrusted project code execution is safely blocked.

### 2. Clone and Install Dependencies

```bash
cd CybersecurityProject/SafeStack

# Install backend dependencies
cd backend
npm install

# Install frontend dependencies
cd ../frontend
npm install
```

### 3. Configure Environment Variables

**Backend (`backend/.env`):**
```env
NODE_ENV=development
PORT=3002

# MongoDB Connection (explicit IPv4 127.0.0.1 avoids IPv6 ::1 port collisions with Docker Desktop containers)
MONGODB_URI=mongodb://127.0.0.1:27017/safestack

# JWT Security (Generate high-entropy secrets in production)
JWT_SECRET=your-jwt-secret-key-here
JWT_EXPIRES_IN=7d
JWT_REFRESH_SECRET=your-jwt-refresh-secret-here
JWT_REFRESH_EXPIRES_IN=30d

# Gemini AI (Optional - leave empty for deterministic fallback)
GEMINI_API_KEY=your_gemini_api_key_here

# GitHub Token (Optional - for authenticated repo clone, branch push & PR creation)
GITHUB_TOKEN=your_github_personal_access_token_here

# Frontend URL
FRONTEND_URL=http://localhost:5173

# Large Upload Storage Configuration
UPLOAD_DIR=./storage/uploads
WORKING_DIR=./storage/working
MAX_UPLOAD_SIZE_MB=1024
```

**Frontend (`frontend/.env`):**
```env
VITE_API_URL=http://localhost:3002/api/v1
```

---

## 🖥️ Running SafeStack (Windows PowerShell)

### Start Backend (Terminal 1)
```powershell
cd C:\CybersecurityProject\SafeStack\backend
npm run dev
```
Backend runs on: **`http://localhost:3002`**  
Health check: **`http://localhost:3002/api/v1/health`**

### Start Frontend (Terminal 2)
```powershell
cd C:\CybersecurityProject\SafeStack\frontend
npm run dev
```
Frontend runs on: **`http://localhost:5173`**

---

## 🧪 Running Automated Tests

Run the automated test and phase-verification suites sequentially:

```bash
# 1. Run backend core regression suite (37 tests)
cd SafeStack/backend
npx ts-node tests/runAllTests.ts

# 2. Run backend HTTP API security & validation suite (20 tests)
npx ts-node tests/apiTests.ts

# 3. Run targeted phase verification suites (Phase 3: 8, Phase 4: 7, Phase 5: 4)
npx ts-node scripts/verify_phase3_fix_engine.ts
npx ts-node scripts/verify_phase4_accuracy.ts
npx ts-node scripts/verify_phase5_ai_explanations.ts

# 4. Run frontend logic, SafeMarkdown XSS, and accessibility contracts (16 tests)
cd ../frontend
node tests/runFrontendTests.mjs

# 5. Verify production builds
cd ../backend
npm run build

cd ../frontend
npm run build
```

---

## 🎯 Recruiter & Reviewer Demonstration Guide

Follow this 5-minute walkthrough to demonstrate SafeStack end-to-end with zero risk to any production repository:

1. **Confirm Prerequisites:** Start local MongoDB (`127.0.0.1:27017`), start **Docker Desktop** (for live sandboxed container execution), and launch the backend (`127.0.0.1:3002`) and frontend (`http://127.0.0.1:5173`).
2. **Explore the 3D Landing & Architecture Showcase:** Open `http://127.0.0.1:5173/` to review the interactive pipeline carousel, security guarantees, and live integration indicators.
3. **Upload a Controlled Vulnerable Project or Import Public GitHub Repo:**
   - Upload a `.zip` containing a vulnerable dependency such as `lodash@4.17.20` and a lightweight `npm test` script, **or** open **Connect GitHub** and import a public repository (e.g., `https://github.com/expressjs/cors`, branch `master`).
4. **Inspect Dual-Layer AI Explanations & Accurate Scan Counts:**
   - Click **Scan Project** to reconcile `npm audit` and `OSV` findings without duplicates while preserving distinct dependency instances.
   - Click **AI Explain** on any finding to view both the **Technical Explanation** and **Simple Explanation**, plus explicit source attribution (`gemini` or `deterministic_fallback`).
5. **Run Isolated Automated Safe Fix (Requires Docker Desktop):**
   - Verify the **Apply Safe Fix** action appears only for `eligible_auto_fix` findings.
   - Launch the workflow modal, click **Apply Safe Automated Fix**, and observe live progress stages: isolated workspace creation, `safestack/security-fix-...` branch creation, `--ignore-scripts` lockfile update, hardened `node:22-alpine` LTS container compatibility test (`--network=none`, `--cap-drop=ALL`), and Before/After re-scan delta.
6. **Review Genuine PR Preview (Zero Auto-Merge):**
   - Open **Create Pull Request** to inspect the complete Git diff, branch target (`safestack/security-fix-... -> main`), and verification summary. Pushing remotely requires valid `GITHUB_TOKEN` credentials and explicit confirmation.

---

## 🛡️ Security Architecture & Safety Guarantee

- **Zip-Slip Prevention:** Archive extractions validate file paths against canonical root directories before writing to disk.
- **Path Traversal Protection:** Working directories resolve through strict containment checks preventing `..` escape.
- **Large Upload Disk Streaming:** Uploads stream directly to disk with configurable `MAX_UPLOAD_SIZE_MB=1024` and explicit `FILE_TOO_LARGE` error reporting.
- **Non-destructive Fixes:** `npm audit fix --force` is strictly prohibited. Controlled package version pinning is used instead.
- **Credential Protection:** Tokens, passwords, and GitHub secrets are sanitized from logs and never transmitted to the frontend bundle or responses.
- **Main Branch Protection:** Automated fixes run strictly inside `safestack/security-fix-...` branches. SafeStack never auto-merges code.
- **Docker Fail-Closed Isolation:** Untrusted project test code is strictly forbidden from running directly on the host if Docker is unavailable.

---

## 📄 License

MIT License. Developed for SafeStack Software Supply Chain Security Platform.
