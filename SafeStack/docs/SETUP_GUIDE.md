# SafeStack — Developer Setup & Installation Guide

This guide walks you through setting up a complete SafeStack development environment on Windows, macOS, or Linux.

---

## 1. System Prerequisites

Before starting, ensure you have the following installed:

| Requirement | Minimum Version | Recommended | Notes |
| :--- | :--- | :--- | :--- |
| **Node.js** | v18.0.0 LTS | v18.20.0+ | Required for backend and frontend runtimes |
| **npm** | v9.0.0 | v10.0.0+ | Bundled with Node.js |
| **MongoDB** | v6.0 | v6.0+ Community / Atlas | Required for database persistence |
| **Git** | v2.30+ | Latest | Required for repository cloning and fix branches |
| **Docker Desktop** | Latest (Optional) | Latest | Needed for isolated container testing; if offline, host test execution is safely blocked |

---

## 2. Step-by-Step Installation

### Step 2.1: Clone the Repository
```bash
git clone https://github.com/Pratikshaprabhakarbande/SafeStack.git
cd SafeStack
```

### Step 2.2: Setup Backend Application
```bash
# Navigate to backend directory
cd backend

# Install dependencies
npm install

# Create local environment configuration from template
cp .env.example .env
```

Review `backend/.env` and ensure the values match your local setup:
```env
PORT=3002
MONGODB_URI=mongodb://localhost:27017/safestack
JWT_SECRET=your-local-development-secret-key-32-chars
JWT_REFRESH_SECRET=your-local-development-refresh-secret-32-chars
FRONTEND_URL=http://localhost:5173

# Optional: Add your Google Gemini API key or leave blank for deterministic fallback
GEMINI_API_KEY=

# Optional: Add GitHub token for cloning private repos or generating real PRs
GITHUB_TOKEN=
```

### Step 2.3: Setup Frontend Application
```bash
# Navigate to frontend directory
cd ../frontend

# Install dependencies
npm install

# Create local environment configuration from template
cp .env.example .env
```

Ensure `frontend/.env` contains:
```env
VITE_API_URL=http://localhost:3002/api/v1
```

---

## 3. Starting MongoDB

### Option A: Local MongoDB Service (Windows / macOS / Linux)
- **Windows**: Start the `MongoDB` service via `services.msc` or:
  ```powershell
  net start MongoDB
  ```
- **macOS (Homebrew)**:
  ```bash
  brew services start mongodb-community@6.0
  ```
- **Linux (systemd)**:
  ```bash
  sudo systemctl start mongod
  ```

### Option B: MongoDB via Docker (Alternative)
```bash
cd docker
docker-compose up -d mongodb
```

---

## 4. Running the Development Servers

Open two separate terminal windows:

### Terminal 1: Backend API Server
```bash
cd backend
npm run dev
```
- **Backend URL**: `http://localhost:3002`
- **Health Check**: `http://localhost:3002/api/v1/health`

Expected startup logs:
```
[nodemon] starting `ts-node src/server.ts`
✅ MongoDB connected successfully
📦 Database: safestack
🚀 SafeStack Backend running on port 3002
📍 Environment: development
🌐 Frontend URL: http://localhost:5173
```

### Terminal 2: Frontend Web Client
```bash
cd frontend
npm run dev
```
- **Frontend URL**: `http://localhost:5173`

Expected startup logs:
```
  VITE v5.0.8  ready in 450 ms

  ➜  Local:   http://localhost:5173/
  ➜  Network: use --host to expose
```

---

## 5. Verification Commands

Verify that all subsystems are communicating properly:

```bash
# Verify backend health endpoint
curl -s http://localhost:3002/api/v1/health

# Verify API integration status (Gemini, GitHub, Docker)
curl -s http://localhost:3002/api/v1/integrations/status
```

---

## 6. Running Automated Tests

Run the full automated test suite to confirm your installation is sound:

```bash
# Run all backend unit and API tests (52 tests)
cd backend
npm run test:all

# Run frontend contract and logic tests (14 tests)
cd ../frontend
npm test

# Verify production builds
cd ../backend
npm run build

cd ../frontend
npm run build
```
All tests and builds should complete with exit code `0`.
