# SafeStack — Quality Assurance & Testing Guide

This guide details the automated test suites, testing commands, scenario coverage, and known testing boundaries for the SafeStack platform.

---

## 1. Test Architecture Overview

SafeStack utilizes lightweight, native test runners to avoid framework bloat and heavy devDependency overhead:
- **Backend Unit & Regression**: Executed via `ts-node` targeting `backend/tests/runAllTests.ts`.
- **Backend API Integration**: Executed via `ts-node` targeting `backend/tests/apiTests.ts` against an ephemeral Express server on port 0.
- **Frontend Logic & Accessibility**: Executed via Node's native `node:test` and `node:assert/strict` targeting `frontend/tests/runFrontendTests.mjs`.

---

## 2. Test Execution Commands & Expected Results

| Test Suite | Working Directory | Command | Test Count | Expected Exit Code |
| :--- | :--- | :--- | :--- | :--- |
| **Backend Unit / Regression** | `backend/` | `npx ts-node tests/runAllTests.ts` | 37 passed / 0 failed | `0` |
| **Backend HTTP API** | `backend/` | `npx ts-node tests/apiTests.ts` | 20 passed / 0 failed | `0` |
| **Phase 3–5 Verification Scripts** | `backend/` | `npx ts-node scripts/verify_phase{3,4,5}_*.ts` | 19 passed / 0 failed (8 + 7 + 4) | `0` |
| **Frontend Contract & Logic** | `frontend/` | `node tests/runFrontendTests.mjs` | 16 passed / 0 failed | `0` |
| **Backend TypeScript Build** | `backend/` | `npm run build` | Clean `tsc` compilation | `0` |
| **Frontend Production Build** | `frontend/` | `npm run build` | Clean Vite bundle | `0` |

---

## 3. Detailed Suite Breakdown

### 3.1 Backend Regression Suite (`backend/tests/runAllTests.ts`)
Validates core security invariants and service logic across 37 deterministic regression, integration, and security scenarios:
1. **Scenario 1 — Clean Project Validation**: Confirms projects with zero vulnerabilities return status `completed` and `vulnerableCount: 0`.
2. **Scenario 2 — Vulnerability Detection**: Tests `npm audit` and OSV parser extraction, verifying fixed version identification and CVE/GHSA mapping.
3. **Scenario 3 — Dependency Tree Parsing**: Verifies extraction of production, development, and transitive dependencies from v1, v2, and v3 lockfiles.
4. **Scenario 4 — AI Explanations & Fallback**: Validates 7-section prompt formatting and verifies deterministic rule-based fallback when Gemini API key is absent.
5. **Scenario 5 — Safe Fix Pipeline & Downgrade Prevention**: Proves that unsafe dependency downgrades are strictly rejected (`status: 'unsafe_downgrade'`) and verifies that fixes operate only on dedicated branches (`safestack/security-fix-...`).
6. **Scenario 6 — Docker Isolation & Host Offline Blocking**: Validates that when Docker is offline, untrusted project code execution is strictly blocked (`docker_unavailable_blocked`), and lockfiles regenerate with `--ignore-scripts`.
7. **Scenario 7 — Security Re-Scan & Delta**: Verifies that a fix requires a clean re-scan (`isResolved: true`) and produces a Before-vs-After severity delta table before marking resolved.
8. **Scenario 8 — Pull Request Simulation**: Confirms that PR generation creates branch references without executing automatic merges.
9. **Scenario 9 — Zip-Slip Traversal Protection**: Validates that path traversal sequences (`../../evil.sh`) and symbolic links pointing outside the extraction root are rejected.
10. **Scenario 10 — Secret Hygiene**: Asserts that tokens, passwords, and API keys are redacted from log outputs.

### 3.2 Backend API Integration Suite (`backend/tests/apiTests.ts`)
Launches an ephemeral instance of the Express API on port 0 and tests real HTTP request/response cycles:
- Health check endpoint (`GET /api/v1/health`)
- API root discovery endpoint (`GET /api/v1/`)
- Public integration status check (`GET /api/v1/integrations/status`)
- Authentication registration and login validation
- Project creation validation and payload size caps
- Scan initiation and status querying
- Vulnerability detail and explanation generation
- Fix initiation and unsafe downgrade handling
- Pull request querying and ownership boundaries
- Webhook signature verification and replay defense
- 404 handler for unknown routes

### 3.3 Frontend Logic & Accessibility Contract Suite (`frontend/tests/runFrontendTests.mjs`)
Validates client-side data transformations, formula boundaries, XSS sanitization, and static accessibility attributes across 16 checks:
- **Calculation, Dual-Layer AI & Security Logic (14 checks)**:
  - Severity metric clamping, Security Score formula (`0–100%`, Grade `A–F`), and severity badge mapping.
  - AI explanation parsing (legacy headers + Phase 5 Technical / Simple dual-layer format and source badge).
  - `SafeMarkdown` XSS URL sanitizer (blocks `javascript:` / `data:` links while allowing safe `https:` links).
  - Fix execution status mapping and severity category filtering.
- **Accessibility Contracts (2 checks)**:
  - Contract check for modal dialogs (`role="dialog"`, `aria-modal="true"`, focus boundaries).
  - Contract check for tooltip helpers (`role="tooltip"`, `tabIndex=0`).

---

## 4. Frontend Test Scope & Limitations

> [!IMPORTANT]
> **Distinction Between Static Contract Tests and Browser Automation**  
> SafeStack's frontend test suite runs inside Node.js. It performs **unit testing of business logic, formulas, parsers, and static accessibility contracts**.
> - It **does not** spin up a real browser (Chrome/Firefox).
> - It **does not** simulate a DOM tree with JSDOM or mount full React components.
> - Full end-to-end user experience, interactive keyboard navigation, color contrast rendering, and visual regression require real browser testing (e.g. Playwright / Cypress / Chrome DevTools).
