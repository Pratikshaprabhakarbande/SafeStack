/// <reference path="../../types/modules.d.ts" />
import { exec } from 'child_process';
import { promisify } from 'util';
import Docker from 'dockerode';
import path from 'path';
import fs from 'fs';
import logger from '../../utils/logger';

const execAsync = promisify(exec);

export interface DockerExecutionResult {
  available: boolean;
  executed: boolean;
  exitCode: number;
  stdout: string;
  stderr: string;
  output: string;
  durationMs: number;
  error?: string;
}

export class DockerService {
  private static docker: Docker | null = null;
  private static isDockerAvailable: boolean | null = null;
  private static lastCheckTime: number = 0;
  private static readonly CACHE_TTL_MS = 10000;
  private static testOverride: boolean | null = null;

  /**
   * Get candidate Docker connection configurations for the current platform.
   */
  private static getCandidateConfigs(): (any | undefined)[] {
    const candidates: any[] = [];

    // 1. Explicit environment variable overrides
    if (process.env.DOCKER_SOCKET) {
      candidates.push({ socketPath: process.env.DOCKER_SOCKET });
    }
    if (process.env.DOCKER_HOST) {
      const host = process.env.DOCKER_HOST;
      if (host.startsWith('npipe://')) {
        candidates.push({ socketPath: host.replace(/^npipe:\/\//, '') });
      } else if (host.startsWith('unix://')) {
        candidates.push({ socketPath: host.replace(/^unix:\/\//, '') });
      } else if (host.startsWith('tcp://') || host.startsWith('http://')) {
        try {
          const u = new URL(host.replace(/^tcp:\/\//, 'http://'));
          candidates.push({ host: u.hostname, port: parseInt(u.port, 10) || 2375 });
        } catch {
          // ignore parse errors
        }
      }
    }

    // 2. Platform-specific defaults
    if (process.platform === 'win32') {
      // Modern Docker Desktop on Windows WSL2 engine pipe
      candidates.push({ socketPath: '//./pipe/dockerDesktopLinuxEngine' });
      // Docker Desktop CLI pipe
      candidates.push({ socketPath: '//./pipe/docker_cli' });
      // Classic Windows Docker daemon pipe
      candidates.push({ socketPath: '//./pipe/docker_engine' });
      // Optional localhost TCP fallback if daemon is exposed without TLS
      candidates.push({ host: '127.0.0.1', port: 2375 });
    } else {
      // Standard UNIX socket
      candidates.push({ socketPath: '/var/run/docker.sock' });
      // Rootless Docker sockets
      if (process.env.HOME) {
        candidates.push({ socketPath: path.join(process.env.HOME, '.docker', 'run', 'docker.sock') });
        candidates.push({ socketPath: path.join(process.env.HOME, '.docker', 'desktop', 'docker.sock') });
      }
    }

    // Default dockerode constructor fallback
    candidates.push(undefined);

    return candidates;
  }

  /**
   * Check if Docker daemon is running and accessible.
   */
  static async checkAvailability(forceRecheck = false): Promise<boolean> {
    if (this.testOverride !== null) {
      return this.testOverride;
    }

    const now = Date.now();
    if (!forceRecheck && this.isDockerAvailable !== null && (now - this.lastCheckTime) < this.CACHE_TTL_MS) {
      return this.isDockerAvailable;
    }

    // Fast-path: if we already have a working Docker instance, ping it first
    if (this.docker) {
      try {
        const pingPromise = this.docker.ping();
        const timeoutPromise = new Promise((_, reject) =>
          setTimeout(() => reject(new Error('Docker ping timed out')), 1500)
        );
        await Promise.race([pingPromise, timeoutPromise]);
        this.isDockerAvailable = true;
        this.lastCheckTime = now;
        return true;
      } catch {
        this.docker = null;
      }
    }

    // Probe candidate socket/named pipe configurations
    const candidateConfigs = this.getCandidateConfigs();
    let lastError: Error | null = null;

    for (const conf of candidateConfigs) {
      try {
        const candidateInstance = conf ? new Docker(conf) : new Docker();
        const pingPromise = candidateInstance.ping();
        const timeoutPromise = new Promise((_, reject) =>
          setTimeout(() => reject(new Error('Docker ping timed out')), 1500)
        );
        await Promise.race([pingPromise, timeoutPromise]);

        this.docker = candidateInstance;
        this.isDockerAvailable = true;
        this.lastCheckTime = now;
        logger.info('Docker daemon detected and accessible', {
          socketPath: conf && 'socketPath' in conf ? conf.socketPath : 'default',
        });
        return true;
      } catch (err: any) {
        lastError = err;
      }
    }

    // CLI fallback probe: test if `docker version` responds (works with desktop-linux context)
    try {
      await execAsync('docker version', { timeout: 3000 });
      this.isDockerAvailable = true;
      this.lastCheckTime = now;
      logger.info('Docker engine detected and accessible via Docker CLI context');
      return true;
    } catch {
      // CLI not responsive or not installed
    }

    this.isDockerAvailable = false;
    this.lastCheckTime = now;
    this.docker = null;
    logger.warn('Docker daemon is not accessible, using controlled host-isolation fallback', {
      reason: lastError?.message || 'No responsive Docker daemon detected',
    });
    return false;
  }

  /**
   * For testing: override or reset Docker availability cache.
   */
  static setAvailabilityForTesting(available: boolean | null): void {
    this.testOverride = available;
  }

  /**
   * Run command in an isolated Docker container mounting the workspace.
   */
  static async runInContainer(
    workingDir: string,
    command: string = 'npm test',
    image: string = process.env.DOCKER_NODE_IMAGE || 'node:22-alpine',
    timeoutMs: number = 300000
  ): Promise<DockerExecutionResult> {
    const startTime = Date.now();
    const isAvailable = await this.checkAvailability();

    if (!isAvailable) {
      return {
        available: false,
        executed: false,
        exitCode: 1,
        stdout: '',
        stderr: 'Docker daemon is not available.',
        output: 'Docker daemon is not available.',
        durationMs: 0,
      };
    }

    try {
      const normalizedPath = path.resolve(workingDir).replace(/\\/g, '/');
      const safeCmd = command.replace(/"/g, '\\"');
      // Hardened container execution: non-privileged, drop all caps, limit RAM to 512MB, 1 CPU, 100 max PIDs, network isolation
      const securityFlags = '--security-opt=no-new-privileges --cap-drop=ALL --memory=512m --cpus=1.0 --pids-limit=100 --network=none';
      const dockerCmd = `docker run --rm ${securityFlags} -v "${normalizedPath}:/workspace" -w /workspace -e CI=true -e NODE_ENV=test ${image} sh -c "${safeCmd}"`;

      logger.info('Executing command in hardened Docker sandbox', { dockerCmd });

      const { stdout, stderr } = await execAsync(dockerCmd, {
        timeout: timeoutMs,
        maxBuffer: 5 * 1024 * 1024,
      });

      const durationMs = Date.now() - startTime;
      const output = [stdout, stderr].filter(Boolean).join('\n');

      return {
        available: true,
        executed: true,
        exitCode: 0,
        stdout,
        stderr,
        output,
        durationMs,
      };
    } catch (error: any) {
      const durationMs = Date.now() - startTime;
      const exitCode = error.code !== undefined ? error.code : 1;
      const stdout = error.stdout || '';
      const stderr = error.stderr || error.message || '';
      const output = [stdout, stderr].filter(Boolean).join('\n');

      return {
        available: true,
        executed: true,
        exitCode: typeof exitCode === 'number' ? exitCode : 1,
        stdout,
        stderr,
        output,
        durationMs,
        error: error.message,
      };
    }
  }
}
