import { Router, Request, Response } from 'express';
import mongoose from 'mongoose';
import projectRoutes from './projects';
import scanRoutes from './scans';
import vulnerabilityRoutes from './vulnerabilities';
import fixRoutes from './fixes';
import pullRequestRoutes from './pullRequests';
import authRoutes from './auth';
import webhookRoutes from './webhooks';
import { getIntegrationStatus } from '../controllers/integrationController';
import { DockerService } from '../services/fix/dockerService';
import { GeminiService } from '../services/ai/geminiService';

const router = Router();

// Health check handler (dependency-aware)
export const healthCheckHandler = async (_req: Request, res: Response) => {
  const isDbConnected = mongoose.connection.readyState === 1;
  let isDockerRunning = false;
  try {
    isDockerRunning = await DockerService.checkAvailability(true);
  } catch {
    isDockerRunning = false;
  }
  const isGeminiConfigured = GeminiService.isAvailable();
  const githubToken = process.env.GITHUB_TOKEN;
  const isGitHubConfigured = Boolean(githubToken && githubToken.length > 10);

  const status = isDbConnected ? 'healthy' : 'degraded';

  res.status(isDbConnected ? 200 : 503).json({
    success: isDbConnected,
    status,
    message: isDbConnected ? 'SafeStack API is running' : 'SafeStack API is running with degraded dependencies',
    version: '1.0.0',
    timestamp: new Date().toISOString(),
    dependencies: {
      database: {
        status: isDbConnected ? 'connected' : 'disconnected',
        name: 'mongodb',
      },
      docker: {
        status: isDockerRunning ? 'available' : 'unavailable',
      },
      gemini: {
        status: isGeminiConfigured ? 'configured' : 'not_configured',
      },
      github: {
        status: isGitHubConfigured ? 'configured' : 'not_configured',
      },
    },
  });
};

// Health check endpoint
router.get('/health', healthCheckHandler);

// API info endpoint
router.get('/', (req, res) => {
  res.json({
    success: true,
    message: 'SafeStack API v1',
    endpoints: {
      health: '/api/v1/health',
      projects: '/api/v1/projects',
      scans: '/api/v1/scans',
      vulnerabilities: '/api/v1/vulnerabilities',
      fixes: '/api/v1/fixes',
      pullRequests: '/api/v1/pull-requests',
      webhooks: '/api/v1/webhooks/github',
    },
  });
});

// Route modules
router.use('/projects', projectRoutes);
router.use('/scans', scanRoutes);
router.use('/vulnerabilities', vulnerabilityRoutes);
router.use('/fixes', fixRoutes);
router.use('/pull-requests', pullRequestRoutes);
router.use('/auth', authRoutes);
router.use('/webhooks', webhookRoutes);

// Integration status (safe — never returns secrets)
router.get('/integrations/status', getIntegrationStatus);

export default router;
