import fs from 'fs';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import simpleGit, { SimpleGit } from 'simple-git';
import { Octokit } from '@octokit/rest';
import config from '../../config/environment';
import logger from '../../utils/logger';
import { findProjectRoot } from './extractionService';
import { DependencyParser } from '../scanner/dependencyParser';

export interface GitHubImportResult {
  success: boolean;
  localPath: string;
  projectRoot: string;
  hasPackageJson: boolean;
  hasPackageLock: boolean;
  defaultBranch: string;
  owner: string;
  repo: string;
  repoId?: number;
  projectInfo: { name?: string; version?: string; hasTests: boolean };
  error?: string;
  errorCode?: 'INVALID_REPO_URL' | 'AUTH_FAILED' | 'NOT_FOUND' | 'INVALID_PROJECT' | 'CLONE_FAILED' | 'TIMEOUT';
}

export function sanitizeErrorMessage(message: string): string {
  if (!message) return '';
  return message
    .replace(/https:\/\/[^@\s]+@github\.com/gi, 'https://github.com')
    .replace(/x-access-token:[^\s@]+@/gi, '')
    .replace(/github_pat_[a-zA-Z0-9_]+/gi, '[REDACTED]')
    .replace(/ghp_[a-zA-Z0-9]+/gi, '[REDACTED]');
}

export class GitHubService {
  /**
   * Clone a GitHub repository into an isolated workspace directory.
   */
  static async importRepository(
    repoUrl: string,
    branch?: string
  ): Promise<GitHubImportResult> {
    const targetDir = path.resolve(config.storage.workingDir, `github-${uuidv4()}`);

    try {
      // Branch name validation: prevent command flag injection or path traversal in branch parameter
      if (branch) {
        const trimmedBranch = branch.trim();
        if (
          !/^[a-zA-Z0-9_.\-\/]+$/.test(trimmedBranch) ||
          trimmedBranch.startsWith('-') ||
          trimmedBranch.includes('..') ||
          trimmedBranch.includes('@{')
        ) {
          return {
            success: false,
            localPath: targetDir,
            projectRoot: targetDir,
            hasPackageJson: false,
            hasPackageLock: false,
            defaultBranch: 'main',
            owner: '',
            repo: '',
            projectInfo: { hasTests: false },
            errorCode: 'INVALID_REPO_URL',
            error: 'Invalid branch name. Branch name must not start with a dash or contain path traversal sequences.',
          };
        }
      }

      // Parse and strictly validate owner and repo name from URL (SSRF & injection protection)
      const { owner, repo } = this.parseRepoUrl(repoUrl);
      if (!owner || !repo) {
        return {
          success: false,
          localPath: targetDir,
          projectRoot: targetDir,
          hasPackageJson: false,
          hasPackageLock: false,
          defaultBranch: branch || 'main',
          owner: '',
          repo: '',
          projectInfo: { hasTests: false },
          errorCode: 'INVALID_REPO_URL',
          error: 'Invalid GitHub repository URL. Must be a valid github.com repository (e.g. https://github.com/owner/repo or owner/repo). Non-GitHub hosts are rejected for SSRF protection.',
        };
      }

      fs.mkdirSync(targetDir, { recursive: true });

      // Configure simpleGit with non-interactive prompt and execution timeout
      process.env.GIT_TERMINAL_PROMPT = '0';
      process.env.GIT_ASKPASS = 'echo';
      const git: SimpleGit = simpleGit({
        timeout: { block: 45000 },
      });
      const targetBranch = branch || 'main';
      const hasToken = Boolean(process.env.GITHUB_TOKEN && process.env.GITHUB_TOKEN.trim().length > 10);
      const publicCloneUrl = `https://github.com/${owner}/${repo}.git`;
      let cloneUrl = hasToken ? this.buildCloneUrl(owner, repo) : publicCloneUrl;

      logger.info('Cloning GitHub repository into isolated workspace (shallow clone)', {
        owner,
        repo,
        branch: targetBranch,
        targetDir,
        authenticated: hasToken,
      });

      // Optimized shallow clone helper with --single-branch and --no-tags for 5-10x speedup
      const attemptClone = async (url: string) => {
        try {
          await git.clone(url, targetDir, [
            '--depth', '1',
            '--single-branch',
            '--no-tags',
            '--branch', targetBranch,
          ]);
        } catch (branchError: any) {
          logger.warn(`Could not clone branch "${targetBranch}", attempting default branch`, {
            error: sanitizeErrorMessage(branchError.message),
          });
          if (fs.existsSync(targetDir)) {
            try {
              fs.rmSync(targetDir, { recursive: true, force: true });
            } catch {
              // ignore
            }
          }
          fs.mkdirSync(targetDir, { recursive: true });
          await git.clone(url, targetDir, ['--depth', '1', '--single-branch', '--no-tags']);
        }
      };

      try {
        await attemptClone(cloneUrl);
      } catch (cloneErr: any) {
        const rawError = cloneErr.message || '';
        const isAuthError = /authentication failed|could not read Username|401|403|Invalid username or password|Bad credentials/i.test(rawError);

        // If authenticated clone failed on a public repository (e.g. token expired/revoked),
        // fallback to public unauthenticated clone
        if (hasToken && isAuthError) {
          logger.warn('Cloning with configured GITHUB_TOKEN failed with authentication error; retrying with unauthenticated public clone', {
            owner,
            repo,
          });

          if (fs.existsSync(targetDir)) {
            try {
              fs.rmSync(targetDir, { recursive: true, force: true });
            } catch {
              // ignore
            }
          }
          fs.mkdirSync(targetDir, { recursive: true });

          try {
            await attemptClone(publicCloneUrl);
            logger.info('Unauthenticated public clone succeeded', { owner, repo });
          } catch (publicCloneErr: any) {
            throw publicCloneErr;
          }
        } else {
          throw cloneErr;
        }
      }

      // Check current checked-out branch
      const repoGit = simpleGit(targetDir);
      let actualBranch = targetBranch;
      try {
        const branchSummary = await repoGit.branchLocal();
        actualBranch = branchSummary.current || targetBranch;
      } catch {
        actualBranch = targetBranch;
      }

      // Locate project root containing package.json
      const projectRoot = findProjectRoot(targetDir);
      const hasPackageJson = fs.existsSync(path.join(projectRoot, 'package.json'));
      const hasPackageLock = fs.existsSync(path.join(projectRoot, 'package-lock.json'));

      if (!hasPackageJson) {
        if (fs.existsSync(targetDir)) {
          try {
            fs.rmSync(targetDir, { recursive: true, force: true });
          } catch {
            // ignore
          }
        }
        return {
          success: false,
          localPath: targetDir,
          projectRoot: targetDir,
          hasPackageJson: false,
          hasPackageLock: false,
          defaultBranch: actualBranch,
          owner,
          repo,
          projectInfo: { hasTests: false },
          errorCode: 'INVALID_PROJECT',
          error: 'No package.json found in the repository or its subdirectories. SafeStack currently supports Node.js projects.',
        };
      }

      const projectInfo = DependencyParser.getProjectInfo(projectRoot);

      // Attempt to fetch GitHub numeric repo ID and canonical owner/repo
      const metadata = await this.fetchRepoMetadata(owner, repo);
      const canonicalOwner = metadata?.owner || owner;
      const canonicalRepo = metadata?.name || repo;

      logger.info('GitHub repository imported successfully', {
        owner: canonicalOwner,
        repo: canonicalRepo,
        repoId: metadata?.id,
        branch: actualBranch,
        projectRoot,
        projectName: projectInfo.name,
      });

      return {
        success: true,
        localPath: targetDir,
        projectRoot,
        hasPackageJson,
        hasPackageLock,
        defaultBranch: actualBranch,
        owner: canonicalOwner,
        repo: canonicalRepo,
        repoId: metadata?.id,
        projectInfo,
      };
    } catch (error: any) {
      const sanitized = sanitizeErrorMessage(error.message || '');
      logger.error('Failed to import GitHub repository', { repoUrl, error: sanitized });

      // Clean up directory on failure
      if (fs.existsSync(targetDir)) {
        try {
          fs.rmSync(targetDir, { recursive: true, force: true });
        } catch {
          // ignore cleanup errors
        }
      }

      let errorCode: 'AUTH_FAILED' | 'NOT_FOUND' | 'TIMEOUT' | 'CLONE_FAILED' = 'CLONE_FAILED';
      let userFriendlyError = 'Failed to clone repository: ' + sanitized;

      if (/authentication failed|could not read Username|401|403|Bad credentials/i.test(sanitized)) {
        errorCode = 'AUTH_FAILED';
        userFriendlyError = 'Authentication failed. Please verify your GitHub token has repository read permissions.';
      } else if (/repository '.*' not found|remote: Repository not found|not found/i.test(sanitized)) {
        errorCode = 'NOT_FOUND';
        userFriendlyError = 'Repository not found or access denied. For private repositories, ensure a valid GITHUB_TOKEN is configured.';
      } else if (/timed out|timeout/i.test(sanitized)) {
        errorCode = 'TIMEOUT';
        userFriendlyError = 'Clone operation timed out. Please check network connectivity and repository size.';
      }

      return {
        success: false,
        localPath: targetDir,
        projectRoot: targetDir,
        hasPackageJson: false,
        hasPackageLock: false,
        defaultBranch: branch || 'main',
        owner: '',
        repo: '',
        projectInfo: { hasTests: false },
        errorCode,
        error: userFriendlyError,
      };
    }
  }

  /**
   * Strictly validates and parses owner and repository name from various URL formats.
   * Enforces strict host validation (SSRF protection) and character whitelisting
   * (command injection protection).
   */
  static parseRepoUrl(url: string): { owner: string; repo: string } {
    if (!url || typeof url !== 'string') {
      return { owner: '', repo: '' };
    }

    const trimmed = url.trim();

    // Check for command injection / flag injection characters
    if (/[\r\n\t;|&$`><]/i.test(trimmed) || trimmed.startsWith('-')) {
      logger.warn('Rejected GitHub URL containing illegal control characters or injection sequence', { url: trimmed });
      return { owner: '', repo: '' };
    }

    // Pattern 1: owner/repo format: "owner/repo" or "owner/repo.git"
    if (/^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+(\.git)?$/i.test(trimmed)) {
      const clean = trimmed.replace(/\.git$/i, '');
      const parts = clean.split('/');
      if (parts.length === 2 && parts[0] && parts[1]) {
        return { owner: parts[0], repo: parts[1] };
      }
    }

    // Pattern 2: HTTPS / HTTP full URL: strictly enforce hostname === 'github.com'
    if (trimmed.startsWith('https://') || trimmed.startsWith('http://')) {
      try {
        const parsed = new URL(trimmed);
        const hostname = parsed.hostname.toLowerCase();
        // Strict SSRF guard: Reject localhost, 127.0.0.1, internal IPs, AWS metadata, or foreign domains
        if (hostname !== 'github.com' && hostname !== 'www.github.com') {
          logger.warn('SSRF Protection: Rejected non-GitHub repository host', { host: parsed.hostname, url: trimmed });
          return { owner: '', repo: '' };
        }

        // Pathname must be /owner/repo or /owner/repo.git
        const segments = parsed.pathname.replace(/^\/+|\/+$/g, '').split('/');
        if (segments.length >= 2) {
          const owner = segments[0];
          const repo = segments[1].replace(/\.git$/i, '');
          if (/^[a-zA-Z0-9_.-]+$/i.test(owner) && /^[a-zA-Z0-9_.-]+$/i.test(repo)) {
            return { owner, repo };
          }
        }
      } catch (e) {
        return { owner: '', repo: '' };
      }
    }

    // Pattern 3: SSH format: git@github.com:owner/repo.git
    const sshMatch = trimmed.match(/^git@github\.com:([a-zA-Z0-9_.-]+)\/([a-zA-Z0-9_.-]+?)(\.git)?$/i);
    if (sshMatch) {
      return { owner: sshMatch[1], repo: sshMatch[2] };
    }

    return { owner: '', repo: '' };
  }

  /**
   * Build HTTPS clone URL (incorporating token if configured).
   */
  private static buildCloneUrl(owner: string, repo: string): string {
    const token = process.env.GITHUB_TOKEN;
    if (token) {
      return `https://x-access-token:${token}@github.com/${owner}/${repo}.git`;
    }
    return `https://github.com/${owner}/${repo}.git`;
  }

  /**
   * Helper to get an authenticated Octokit client if credentials are configured.
   */
  static getOctokit(): Octokit | null {
    const token = process.env.GITHUB_TOKEN;
    if (token) {
      return new Octokit({ auth: token });
    }
    return null;
  }

  /**
   * Fetch repository metadata (numeric ID, canonical owner/name, default branch)
   * from GitHub REST API.
   */
  static async fetchRepoMetadata(
    owner: string,
    repo: string
  ): Promise<{ id?: number; owner?: string; name?: string; defaultBranch?: string } | null> {
    try {
      const client = this.getOctokit() || new Octokit();
      const res = await client.repos.get({ owner, repo });
      return {
        id: res.data.id,
        owner: res.data.owner?.login || owner,
        name: res.data.name || repo,
        defaultBranch: res.data.default_branch,
      };
    } catch (err: any) {
      logger.warn('Could not fetch repo metadata from GitHub API (offline/rate-limited fallback)', {
        owner,
        repo,
        error: err.message,
      });
      return null;
    }
  }

  /**
   * Check if configured GitHub token has access and push permissions for a repo.
   */
  static async checkRepoPermissions(
    owner: string,
    repo: string
  ): Promise<{ hasAccess: boolean; canPush: boolean; error?: string }> {
    try {
      const octokit = this.getOctokit();
      if (!octokit) {
        return {
          hasAccess: true,
          canPush: false,
          error: 'No GITHUB_TOKEN configured; repository access is unauthenticated/read-only',
        };
      }

      const res = await octokit.repos.get({ owner, repo });
      const permissions = (res.data as any).permissions || { push: false, admin: false };
      const canPush = !!(permissions.push || permissions.admin);

      return {
        hasAccess: true,
        canPush,
      };
    } catch (err: any) {
      return {
        hasAccess: false,
        canPush: false,
        error: err.message,
      };
    }
  }
}
