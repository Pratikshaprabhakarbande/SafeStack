# ==============================================================================
# SafeStack Backend - Production Dockerfile (Multi-stage)
# ==============================================================================

# --- Stage 1: Build ---
FROM node:18-alpine AS builder

WORKDIR /app

# Copy package manifests
COPY package*.json ./

# Install all dependencies (including devDependencies for TypeScript compilation)
RUN npm install

# Copy TypeScript configuration and source code
COPY tsconfig.json ./
COPY src/ ./src/

# Compile TypeScript to JavaScript in /app/dist
RUN npm run build

# --- Stage 2: Production Runner ---
FROM node:18-alpine AS runner

# Install git (required for repository cloning and branching) and curl (healthchecks)
RUN apk add --no-cache git curl bash

WORKDIR /app

# Create unprivileged application user
RUN addgroup -S safestack && adduser -S safestack -G safestack

# Copy package manifests and install only production dependencies
COPY package*.json ./
RUN npm install --omit=dev && npm cache clean --force

# Copy compiled JavaScript from builder stage
COPY --from=builder /app/dist ./dist

# Create storage directories and set proper permissions
RUN mkdir -p storage/uploads storage/working && \
    chown -R safestack:safestack /app

# Switch to non-root user
USER safestack

# Environment defaults
ENV NODE_ENV=production
ENV PORT=3000
ENV UPLOAD_DIR=./storage/uploads
ENV WORKING_DIR=./storage/working

EXPOSE 3000

# Health check against SafeStack health endpoint
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD curl -f http://localhost:3000/api/v1/health || exit 1

# Start SafeStack backend server
CMD ["node", "dist/server.js"]
