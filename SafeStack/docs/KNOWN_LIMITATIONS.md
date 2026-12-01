# SafeStack — Known Limitations & Production Readiness Assessment

> [!IMPORTANT]
> This document provides an honest, transparent inventory of what SafeStack **can** and **cannot** do in Version 1.0. No production readiness is claimed without empirical evidence.

---

## 1. Scope Limitations (By Design)

| Limitation | Details |
| :--- | :--- |
| **Node.js projects only** | V1 supports only `package.json` + `package-lock.json` (npm). Yarn, pnpm, Python, Java, Go, and Rust ecosystems are not supported. |
| **npm lockfile formats** | Supports v1 (legacy `dependencies` map) and v2/v3 (`packages` map). Yarn's `yarn.lock` and pnpm's `pnpm-lock.yaml` are not parsed. |
| **Single vulnerability per fix** | Each fix session targets one vulnerability at a time. Batch fixes are not supported. |
| **No background job queue** | Long-running operations (scan, fix, test) execute inline in the Express request lifecycle. No Bull, BullMQ, or Redis queue system is used. This means server restarts abort in-progress operations. |
| **No WebSocket real-time updates** | The frontend uses polling (`GET /scans/:id`, `GET /fixes/:id`) every 2–3 seconds for progress updates. No WebSocket or Server-Sent Events channel exists. |
| **No multi-user role management** | JWT-based authentication exists, but there is no admin panel, team management, or role-based access control beyond basic `user` and `admin` roles. |
| **No scheduled or webhook-triggered scans** | Scans must be initiated manually by the user. Cron-based, CI-triggered, or webhook-driven automatic scanning is not implemented. |
| **No email notifications** | Vulnerability alerts, fix completions, and PR status changes are displayed only in the web UI. Email or Slack integration does not exist. |

---

## 2. External Service Dependencies & Verification Status

| Service | Verified With Real Service? | Verified With Mocks/Simulation? | Notes |
| :--- | :--- | :--- | :--- |
| **npm audit CLI** | ✅ Yes — local `npm audit --json` execution | N/A | Requires `npm` installed on host or in Docker container |
| **Google OSV REST API** | ✅ Yes — live HTTP queries to `api.osv.dev` | N/A | Public API, no key required |
| **MongoDB** | ✅ Yes — local + Docker Compose | N/A | Required dependency; server halts if unreachable |
| **Google Gemini AI** | ✅ Yes — with valid API key (`gemini-3.5-flash`) | ✅ Yes — deterministic fallback | Works fully with live Gemini API or offline fallback |
| **GitHub repo clone** | ✅ Yes — public repos via `simple-git` | N/A | Authenticated private repos require `GITHUB_TOKEN` |
| **GitHub branch push + PR creation** | ⚠️ Controlled Preview verified | ✅ Yes — simulated PR objects in tests | Live PR creation requires a valid `GITHUB_TOKEN` with `repo` scope against an authorized remote repository |
| **GitHub webhook verification** | ✅ Yes — HMAC-SHA256 + replay defense | N/A | `crypto.timingSafeEqual` tested in automated suite |
| **Docker container test runner** | ✅ Yes — verified live with Docker Desktop (`node:22-alpine` LTS) | ✅ Yes — offline host blocking tested | Untrusted tests run inside hardened container (`--network=none`, `--security-opt=no-new-privileges`, 512MB RAM cap) |

### Honest Assessment:
- **GitHub PR creation** has been verified with branch isolation, commit verification, and preview generation. **Live pushing to remote GitHub has not been performed without explicit user approval**, and the current test credential returned `401 Bad credentials`.
- **Docker container test execution** is fully operational and was empirically validated against live Docker Desktop Engine in Phases 16 and 17. Host execution is strictly blocked when Docker is offline.

---

## 3. Security Boundary Limitations

| Area | Current State | Potential Risk |
| :--- | :--- | :--- |
| **npm install on host** | Lockfile regeneration uses `--ignore-scripts` when Docker is offline | If Docker is available, `npm install` runs inside containers with resource limits. Scripts in containers still execute. |
| **Git credential handling** | `GITHUB_TOKEN` is passed as an environment variable. No encrypted secrets manager (Vault, AWS Secrets Manager) integration exists. | In production, environment variables on shared hosts may be readable by other processes. |
| **MongoDB authentication** | Development setup uses unauthenticated local MongoDB. | Production MongoDB **must** use authentication (username/password or x509). |
| **HTTPS/TLS** | Not handled by SafeStack directly. | A reverse proxy (Nginx, Cloudflare, AWS ALB) with TLS certificates **must** be placed in front of the application in production. |
| **Session management** | JWT tokens have configurable expiry but no server-side token revocation list. | Compromised tokens remain valid until expiry. Implement a token blacklist or short-lived tokens with refresh rotation for hardened deployments. |
| **Rate limiting** | Global rate limiting via `express-rate-limit` (100 requests / 15 minutes). | No per-user or per-endpoint differentiation. Upload endpoints and scan endpoints share the same limit pool. |

---

## 4. Performance & Scalability Limitations

- **Single-process Node.js server**: No clustering, PM2, or horizontal scaling configured. A single backend process handles all requests.
- **Synchronous scan operations**: Vulnerability scans block the request handler until completion. Very large projects with thousands of dependencies may cause request timeouts.
- **Storage on local filesystem**: Uploaded ZIPs and working directories are stored on the local filesystem (`storage/`). No S3, GCS, or distributed storage integration exists.
- **No CDN for frontend**: In development, Vite serves the frontend. In production Docker Compose, Nginx serves static files directly. No edge CDN (CloudFront, Cloudflare) is configured.
- **No database connection pooling tuning**: Mongoose uses default connection pool settings.

---

## 5. Testing Gaps

| Gap | Impact | Mitigation |
| :--- | :--- | :--- |
| **No browser-based E2E tests** | Interactive UI flows (drag-and-drop, keyboard navigation, visual regression) are not tested. | Manual testing checklist exists in [COMPLETE_IMPLEMENTATION.md](./COMPLETE_IMPLEMENTATION.md). Playwright or Cypress could be added. |
| **No load/stress testing** | Concurrent upload, scan, and fix performance is unknown. | Use tools like `autocannon` or `k6` before production deployment. |
| **No mutation testing** | Test suite quality (mutation score) is unknown. | Consider `Stryker` for mutation testing coverage analysis. |
| **Frontend tests run in Node.js** | DOM rendering, React component mounting, and CSS rendering are not tested. | Tests validate business logic, formulas, and static accessibility contracts only. |

---

## 6. Documentation Gaps (Addressed in Phase 11)

- [x] Architecture documentation — comprehensive
- [x] API reference — covers all endpoints
- [x] Security controls — 10 controls documented
- [x] Setup guide — Windows, macOS, Linux covered
- [x] Deployment guide — Docker Compose + cloud options
- [x] Testing guide — all commands and scenarios
- [x] Integration status matrix — verified vs mocked
- [x] Troubleshooting manual — common issues covered
- [x] Known limitations — this document
- [x] CI/CD pipeline — GitHub Actions workflow
- [x] Environment variable reference — consolidated `.env.example`

---

## 7. Upgrade Path & Future Considerations

These items are **not blockers** for V1 demonstration/portfolio use but would be required for a production SaaS deployment:

1. **Background job queue** (Bull/BullMQ + Redis) for scan and fix operations
2. **WebSocket/SSE** for real-time progress updates
3. **Multi-language support** (Python `pip audit`, Java dependency-check, Go `govulncheck`)
4. **Secrets manager integration** (HashiCorp Vault, AWS Secrets Manager)
5. **Observability stack** (OpenTelemetry, Prometheus, Grafana)
6. **Database migrations** (version-controlled schema changes)
7. **Automated E2E test suite** (Playwright/Cypress)
8. **Horizontal scaling** (PM2 cluster mode or Kubernetes)
9. **Content delivery network** for frontend static assets
10. **Audit logging** for compliance (who scanned what, when)
