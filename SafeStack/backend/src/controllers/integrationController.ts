import { Request, Response } from 'express';
import { GitHubService } from '../services/project/githubService';
import { GeminiService } from '../services/ai/geminiService';
import { DockerService } from '../services/fix/dockerService';

/**
 * GET /api/v1/integrations/status
 * Returns safe (no secrets) integration configuration status.
 */
export const getIntegrationStatus = async (_req: Request, res: Response) => {
  const githubToken = process.env.GITHUB_TOKEN;
  const githubConfigured = !!(githubToken && githubToken.length > 10);

  let dockerAvailable = false;
  try {
    dockerAvailable = await DockerService.checkAvailability();
  } catch {
    dockerAvailable = false;
  }

  // Try a lightweight auth check if token present
  let githubAuthenticated = false;
  let githubAuthError: string | undefined;

  if (githubConfigured) {
    try {
      const octokit = GitHubService.getOctokit();
      if (octokit) {
        const { data } = await octokit.users.getAuthenticated();
        githubAuthenticated = true;
        // Only log, never return the login in prod — but for demo UX, safe to show username
        githubAuthError = undefined;
        res.json({
          success: true,
          data: {
            github: {
              configured: true,
              authenticated: true,
              login: data.login,
            },
            gemini: {
              configured: GeminiService.isAvailable(),
            },
            docker: {
              available: dockerAvailable,
              status: dockerAvailable ? 'available' : 'offline',
              guidance: dockerAvailable
                ? 'Docker Desktop is connected and ready for containerized test isolation.'
                : 'Docker Desktop is offline. SafeStack enforces fail-closed isolation and blocks host execution of untrusted scripts. Start Docker Desktop to run tests in container isolation.',
            },
          },
        });
        return;
      }
    } catch (err: any) {
      githubAuthenticated = false;
      const status = err?.status || err?.response?.status;
      const msg = String(err?.message || '');
      githubAuthError =
        status === 401 || msg.includes('401') || msg.includes('Bad credentials')
          ? 'Invalid or expired GitHub token (HTTP 401)'
          : status === 403 || msg.includes('403')
          ? 'GitHub token lacks required permissions (HTTP 403)'
          : 'GitHub authentication failed';
    }
  }

  res.json({
    success: true,
    data: {
      github: {
        configured: githubConfigured,
        authenticated: githubAuthenticated,
        ...(githubAuthError ? { error: githubAuthError } : {}),
      },
      gemini: {
        configured: GeminiService.isAvailable(),
      },
      docker: {
        available: dockerAvailable,
        status: dockerAvailable ? 'available' : 'offline',
        guidance: dockerAvailable
          ? 'Docker Desktop is connected and ready for containerized test isolation.'
          : 'Docker Desktop is offline. SafeStack enforces fail-closed isolation and blocks host execution of untrusted scripts. Start Docker Desktop to run tests in container isolation.',
      },
    },
  });
};
