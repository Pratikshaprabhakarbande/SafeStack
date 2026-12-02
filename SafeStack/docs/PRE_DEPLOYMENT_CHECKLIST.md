# SafeStack — Pre-Deployment Checklist

> [!CAUTION]
> **DO NOT deploy without completing every item in this checklist.**  
> No deployment, push, or external write should occur without separate explicit approval from the project owner.

---

## 1. Environment & Secrets Preparation

- [ ] **Generate high-entropy JWT secrets** (minimum 32 bytes):
  ```bash
  # JWT_SECRET
  openssl rand -hex 32
  
  # JWT_REFRESH_SECRET
  openssl rand -hex 32
  
  # GITHUB_WEBHOOK_SECRET (if using webhooks)
  openssl rand -hex 24
  ```
- [ ] **Configure all required environment variables** (see [`.env.example`](../.env.example) and [`backend/.env.example`](../backend/.env.example))
- [ ] **Verify no real credentials exist in committed files**:
  ```bash
  # Search for potential leaked secrets
  git grep -i "api_key\|secret\|password\|token" -- '*.ts' '*.js' '*.json' '*.yml' '*.md' \
    | grep -v '.env.example' | grep -v 'placeholder' | grep -v 'your-'
  ```
- [ ] **Verify `.env` files are gitignored** — check `.gitignore` covers: `.env`, `.env.local`, `.env.production`, `frontend/.env`, `backend/.env`
- [ ] **Verify `.pem` private key files are gitignored** — check `.gitignore` covers: `*.pem`

---

## 2. Database Preparation

- [ ] **MongoDB instance provisioned** (MongoDB Atlas M10+ recommended for production, or self-hosted with authentication)
- [ ] **MongoDB authentication enabled** — production databases must require credentials (not the default unauthenticated local mode)
- [ ] **Network access configured** — allow only backend server IP(s) in MongoDB Atlas IP Access List
- [ ] **Database connection string tested**:
  ```bash
  mongosh "mongodb+srv://user:password@cluster.mongodb.net/safestack" --eval "db.runCommand('ping')"
  ```
- [ ] **Database indexes created** — Mongoose auto-creates indexes on first connection, but verify:
  ```bash
  mongosh "your-connection-string" --eval "db.getCollectionNames().forEach(c => { print(c + ':'); printjson(db.getCollection(c).getIndexes()); })"
  ```

---

## 3. Docker & Container Preparation

- [ ] **Docker daemon running** on target host
- [ ] **Build test runner image**:
  ```bash
  cd docker
  docker build -t safestack-test-runner:latest -f Dockerfile.test-runner .
  ```
- [ ] **Build backend image**:
  ```bash
  docker build -t safestack-backend:latest -f backend/Dockerfile backend/
  ```
- [ ] **Build frontend image**:
  ```bash
  docker build -t safestack-frontend:latest -f frontend/Dockerfile frontend/
  ```
- [ ] **Verify health checks pass**:
  ```bash
  docker compose -f docker/docker-compose.prod.yml up --build -d
  docker compose -f docker/docker-compose.prod.yml ps
  curl -f http://localhost:3000/api/v1/health
  curl -f http://localhost/healthz
  ```

---

## 4. Network & TLS Configuration

- [ ] **TLS certificate obtained** — Let's Encrypt, AWS Certificate Manager, or Cloudflare managed certificate
- [ ] **Reverse proxy configured** — Nginx, Caddy, AWS ALB, or Cloudflare in front of the application
- [ ] **CORS origin matches frontend domain exactly** — set `FRONTEND_URL` in backend `.env` to the exact production domain (e.g., `https://safestack.yourcompany.com`). **No wildcards.**
- [ ] **HTTP → HTTPS redirect configured** at the reverse proxy level
- [ ] **Ports restricted** — only ports 80 and 443 exposed externally; backend port 3000 is internal only

---

## 5. Application Configuration

- [ ] **`NODE_ENV=production`** set in backend environment
- [ ] **Rate limiting active** — `RATE_LIMIT_WINDOW_MS=900000` and `RATE_LIMIT_MAX_REQUESTS=100`
- [ ] **Upload size limit configured** — `MAX_UPLOAD_SIZE_MB` set to appropriate value
- [ ] **Storage volume mounted** — persistent disk at `/app/storage` to preserve uploads and working directories across container restarts
- [ ] **Frontend `VITE_API_URL`** points to the production backend API origin (e.g., `https://api.safestack.yourcompany.com/api/v1`)

---

## 6. Test Verification (Pre-Deployment)

All tests must pass with exit code `0` before deployment:

- [ ] **Backend regression tests** (36 tests):
  ```bash
  cd backend && npm test
  ```
- [ ] **Backend API integration tests** (16 tests):
  ```bash
  cd backend && npm run test:api
  ```
- [ ] **Frontend logic and accessibility tests** (14 tests):
  ```bash
  cd frontend && npm test
  ```
- [ ] **Backend TypeScript build**:
  ```bash
  cd backend && npm run build
  ```
- [ ] **Frontend production build**:
  ```bash
  cd frontend && npm run build
  ```

---

## 7. Security Hardening

- [ ] **Non-root container execution** — backend container runs as `USER safestack` (already configured in Dockerfile)
- [ ] **Docker socket not exposed externally** — Docker daemon socket (`/var/run/docker.sock`) must not be reachable from the internet
- [ ] **Helmet.js security headers active** — verify with:
  ```bash
  curl -I https://your-production-domain/api/v1/health | grep -E "(X-Frame|X-Content-Type|Strict-Transport)"
  ```
- [ ] **Secret redaction in logs** — verify API endpoints and console logs do not leak tokens or keys
- [ ] **Webhook secret configured** — if using GitHub webhooks, ensure `GITHUB_WEBHOOK_SECRET` is set

---

## 8. Monitoring & Observability (Recommended)

- [ ] **Health check monitoring** — external uptime monitor (UptimeRobot, Pingdom) polling `GET /api/v1/health`
- [ ] **Container restart policies** — `restart: unless-stopped` configured in Docker Compose
- [ ] **Disk space monitoring** — alert when `storage/` volume exceeds 80% capacity
- [ ] **Log aggregation** — consider forwarding Winston logs to a centralized system (ELK, CloudWatch, Datadog)
- [ ] **MongoDB monitoring** — Atlas built-in monitoring, or Prometheus `mongodb_exporter` for self-hosted

---

## 9. Backup Strategy

- [ ] **Database backup schedule** established:
  ```bash
  # Manual backup example
  mongodump --uri="your-connection-string" --archive=safestack_backup_$(date +%F).gz --gzip
  ```
- [ ] **Backup restoration tested** at least once:
  ```bash
  mongorestore --uri="your-connection-string" --archive=safestack_backup_2026-10-25.gz --gzip
  ```

---

## 10. Final Validation

- [ ] **Full workflow test** — upload a ZIP, scan, view results, generate AI explanation, initiate fix, verify Docker blocking (if Docker unavailable)
- [ ] **Integration status endpoint** returns expected values:
  ```bash
  curl -s https://your-domain/api/v1/integrations/status | python -m json.tool
  ```
- [ ] **404 handler works** — `GET /api/v1/nonexistent` returns proper JSON error
- [ ] **CORS verified** — frontend can reach backend without CORS errors in browser console
- [ ] **Owner has reviewed and approved deployment** — this document must be signed off before proceeding
