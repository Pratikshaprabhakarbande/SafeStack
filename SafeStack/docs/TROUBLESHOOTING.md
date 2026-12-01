# SafeStack — Troubleshooting & Diagnostics Manual

This manual provides diagnostic procedures and resolution steps for common issues encountered during development, testing, and deployment of SafeStack.

---

## 1. Database & Persistence Issues

### Issue 1.1: `MongooseServerSelectionError: connect ECONNREFUSED 127.0.0.1:27017`
- **Cause**: The backend cannot establish a connection with MongoDB. The MongoDB daemon is not running or is bound to a different interface.
- **Diagnostic Step**: Check if MongoDB is listening on port 27017:
  - Windows: `Get-Service MongoDB` or `Test-NetConnection -ComputerName localhost -Port 27017`
  - macOS/Linux: `sudo systemctl status mongod` or `lsof -i :27017`
- **Resolution**:
  - Start local MongoDB service:
    - Windows: `net start MongoDB`
    - macOS: `brew services start mongodb-community@6.0`
    - Linux: `sudo systemctl start mongod`
  - Or run MongoDB via Docker: `docker run -d -p 27017:27017 --name mongodb mongo:6`
  - Verify `MONGODB_URI` in `backend/.env` points to the correct connection string.

---

## 2. Port Collisions

### Issue 2.1: `Error: listen EADDRINUSE: address already in use :::3000`
- **Cause**: Another process is occupying port 3000 (often a zombie Node.js process).
- **Diagnostic Step**:
  - Windows: `netstat -ano | findstr :3000`
  - Linux/macOS: `lsof -i :3000`
- **Resolution**:
  - Windows: Kill process via PID: `taskkill /F /PID <PID>`
  - Linux/macOS: `kill -9 <PID>`
  - Alternatively, change `PORT=3002` in `backend/.env` and update `VITE_API_URL` in `frontend/.env`.

---

## 3. Docker & Isolation Warnings

### Issue 3.1: Fix Test Status: `docker_unavailable_blocked`
- **Cause**: SafeStack attempted to run compatibility tests on untrusted project code, but the Docker daemon is not active.
- **Why This Happens**: SafeStack strictly refuses to execute untrusted project scripts directly on your host operating system to protect developer workstations.
- **Resolution**:
  - Start Docker Desktop or the system Docker service (`sudo systemctl start docker`).
  - Build the test runner container image:
    ```bash
    cd docker
    docker build -t safestack-test-runner:latest -f Dockerfile.test-runner .
    ```
  - Re-run the fix in SafeStack.

---

## 4. AI & Gemini Integration Issues

### Issue 4.1: Explanations Show "Deterministic Fallback" Instead of Gemini AI
- **Cause**: The backend either does not have `GEMINI_API_KEY` configured, or the provided key is invalid or rate-limited.
- **Diagnostic Step**:
  - Check `GET /api/v1/integrations/status` to verify whether the backend reports `gemini.configured: true`.
  - Check backend console logs (keys are redacted, but operational errors will be logged).
- **Resolution**:
  - Ensure your API key is correctly defined in `backend/.env` without quotes: `GEMINI_API_KEY=AIzaSy...`
  - Restart the backend server.
  - If rate-limited by Google AI Studio, SafeStack will seamlessly continue serving deterministic structured explanations.

---

## 5. GitHub API & Pull Request Issues

### Issue 5.1: `HttpError: Bad credentials (401)` or `Not Found (404)`
- **Cause**: The configured `GITHUB_TOKEN` is invalid, expired, or lacks write access to the target repository.
- **Diagnostic Step**: Test token validity using curl:
  ```bash
  curl -H "Authorization: token YOUR_TOKEN" https://api.github.com/user
  ```
- **Resolution**:
  - Generate a new Personal Access Token on GitHub with `repo` scope.
  - Update `GITHUB_TOKEN` in `backend/.env`.
  - Ensure the authenticated user has collaborator or push access to the target repository.

---

## 6. Upload & Archive Extraction Errors

### Issue 6.1: `LIMIT_FILE_SIZE` or `413 Payload Too Large`
- **Cause**: The uploaded ZIP file exceeds the configured upload limit (default 50MB for raw uploads, or `MAX_UPLOAD_SIZE_MB=1024`).
- **Resolution**:
  - Increase `MAX_UPLOAD_SIZE_MB` in `backend/.env` (e.g. `MAX_UPLOAD_SIZE_MB=2048`).
  - Ensure the ZIP does not contain large unneeded files (such as `.git/` or `node_modules/`).

### Issue 6.2: `Zip slip path traversal detected`
- **Cause**: The archive contains filenames with path traversal elements (e.g. `../../etc/passwd`).
- **Resolution**: SafeStack will reject these files as a critical security precaution. Re-package your archive without directory climbing patterns.

---

## 7. Frontend CORS & Network Errors

### Issue 7.1: Browser Console: `Access to fetch at ... has been blocked by CORS policy`
- **Cause**: The frontend origin does not match the `FRONTEND_URL` allowed by the backend.
- **Diagnostic Step**: Inspect the `Origin` header in the browser's Network tab.
- **Resolution**:
  - Ensure `FRONTEND_URL` in `backend/.env` matches the frontend host and port:
    ```env
    FRONTEND_URL=http://localhost:5173
    ```
  - In production, specify your exact domain: `https://safestack.yourcompany.com`.
