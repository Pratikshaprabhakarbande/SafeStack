# SafeStack — Production Deployment & Staging Guide

> [!CAUTION]
> **STAGING & PREPARATION STATUS**  
> This document details production readiness and deployment procedures. **No live deployment, container launching, or external DNS pointing should occur without separate, explicit user approval.**

---

## 1. Production Architecture Overview

In a production environment, SafeStack operates as a multi-tier containerized stack:

```
                  [ Internet / Developer Traffic ]
                                  |
                                  v
                  [ Reverse Proxy / Cloud CDN / TLS ]
                                  |
                 +----------------+----------------+
                 | (Port 443 / 80)                 | (Port 443 /api/v1)
                 v                                 v
   +---------------------------+     +---------------------------+
   |   Frontend Web Service    |     |    Backend API Service    |
   |   (Nginx Alpine Container)|     |   (Node.js 18 Container)  |
   |   - Static SPA Assets     |     |   - Non-root user         |
   |   - Cache-Control Headers |     |   - Strict Rate Limiting  |
   |   - Security Headers      |     |   - Upload/Working Vol    |
   +---------------------------+     +-------------+-------------+
                                                   |
                                                   v
                                     +---------------------------+
                                     |      Database Service     |
                                     |      (MongoDB 6+ / Atlas) |
                                     |   - Persistent Volume     |
                                     |   - Auth / TLS Enabled    |
                                     +---------------------------+
```

---

## 2. Production Prerequisites

Before deploying to production, prepare the following resources:

1. **Domain & DNS**: Dedicated domain name (e.g. `safestack.yourcompany.com`) with DNS A/CNAME records configured.
2. **TLS / SSL Certificate**: Managed certificate (Let's Encrypt / AWS Certificate Manager / Cloudflare).
3. **Database**: Managed MongoDB Atlas cluster (recommended for HA) or dedicated persistent MongoDB instance.
4. **Container Host**: Linux VM (Ubuntu 22.04 LTS / Debian 12 / AWS EC2) with Docker 24+ and Docker Compose 2.20+, or a serverless container platform (AWS ECS, Render, Railway, Fly.io).
5. **High-Entropy Secrets**:
   Generate cryptographically secure secrets prior to launch:
   ```bash
   # Generate JWT Secret
   openssl rand -hex 32

   # Generate JWT Refresh Secret
   openssl rand -hex 32

   # Generate GitHub Webhook Secret
   openssl rand -hex 24
   ```

---

## 3. Deployment Option A: Self-Hosted Docker Compose

This option deploys the entire production stack onto a single host using `docker/docker-compose.prod.yml`.

### Step 1: Clone Repository onto Production Host
```bash
git clone https://github.com/Pratikshaprabhakarbande/SafeStack.git
cd SafeStack
```

### Step 2: Configure Production Environment Variables
Create `.env` in the project root:
```env
NODE_ENV=production
BACKEND_PORT=3000
FRONTEND_PORT=80

# Connect to internal compose service or external MongoDB Atlas
MONGODB_URI=mongodb://mongodb:27017/safestack

# Frontend URL (Exact production origin for CORS validation)
FRONTEND_URL=https://safestack.yourcompany.com

# High-entropy secrets
JWT_SECRET=paste-generated-32-byte-hex-key-here
JWT_EXPIRES_IN=7d
JWT_REFRESH_SECRET=paste-generated-32-byte-hex-refresh-key-here
JWT_REFRESH_EXPIRES_IN=30d

# External Integrations (Optional)
GEMINI_API_KEY=your-production-gemini-key
GITHUB_TOKEN=your-production-github-token
GITHUB_APP_ID=your-production-app-id
GITHUB_WEBHOOK_SECRET=your-production-webhook-secret

# Storage limits
MAX_UPLOAD_SIZE_MB=1024
```

### Step 3: Build and Start Containers
```bash
# Build multi-stage images and start daemonized containers
docker compose -f docker/docker-compose.prod.yml up --build -d
```

### Step 4: Verify Deployment Health
```bash
# Check container status and healthchecks
docker compose -f docker/docker-compose.prod.yml ps

# Inspect backend health endpoint
curl -f http://localhost:3000/api/v1/health

# Inspect frontend health endpoint
curl -f http://localhost/healthz
```

---

## 4. Deployment Option B: Cloud Platform Distribution

For high scalability, you can decouple frontend static assets from the backend API:

### 1. Frontend Hosting (Vercel, Netlify, or AWS S3 + CloudFront)
- **Framework Preset**: Vite
- **Build Command**: `npm run build`
- **Output Directory**: `dist`
- **Environment Variables**:
  - `VITE_API_URL`: `https://api.safestack.yourcompany.com/api/v1`
- **SPA Rewrite Rule**:
  Configure `vercel.json` or Netlify `_redirects` to route `/*` to `/index.html`.

### 2. Backend Hosting (Render, Railway, Fly.io, or AWS ECS)
- **Deployment Source**: `backend/Dockerfile`
- **Port**: `3000`
- **Health Check Path**: `/api/v1/health`
- **Persistent Disk**: Mount disk to `/app/storage` to preserve ZIP uploads and fix sandboxes across container restarts.

### 3. Database (MongoDB Atlas)
- Create a MongoDB Atlas cluster (M10+ recommended for automated backups and failover).
- Configure Network Access / IP Access List to allow backend egress IPs.
- Pass the standard connection string to `MONGODB_URI` in the backend environment.

---

## 5. Security & Operational Hardening Checklist

- [ ] **Strict CORS**: Ensure `FRONTEND_URL` in backend `.env` matches the exact frontend domain (no wildcards `*`).
- [ ] **Rate Limiting**: Confirm `RATE_LIMIT_MAX_REQUESTS=100` and `RATE_LIMIT_WINDOW_MS=900000` (15 min) are active.
- [ ] **Docker Isolation**: Ensure host Docker daemon socket is NOT exposed to external networks.
- [ ] **Non-Root Execution**: Backend container must run as unprivileged user `safestack`.
- [ ] **Secret Hygiene**: Verify that `.env` files and `.pem` private keys are not committed to source control.
- [ ] **Disk Quota Monitoring**: Monitor `storage/` volume to ensure old sandbox copies are purged.

---

## 6. Backup and Recovery Procedures

### Database Backup
```bash
# Backup MongoDB database to compressed archive
docker exec -t safestack-prod-mongodb mongodump --db safestack --archive=/data/db/safestack_backup_$(date +%F).gz --gzip
```

### Database Restore
```bash
# Restore MongoDB from archive
docker exec -i safestack-prod-mongodb mongorestore --nsInclude="safestack.*" --archive=/data/db/safestack_backup_2026-10-23.gz --gzip
```
