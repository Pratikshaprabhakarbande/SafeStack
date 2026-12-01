/// <reference path="./types/modules.d.ts" />
import mongoose from 'mongoose';
import app from './app';
import config from './config/environment';
import connectDatabase from './config/database';
import logger from './utils/logger';
import { GeminiService } from './services/ai/geminiService';
import { migrateDuplicateProjects } from './utils/migrateDuplicates';

const startServer = async (): Promise<void> => {
  try {
    // Connect to MongoDB
    await connectDatabase();

    // Run safe non-destructive deduplication migration if database connected
    if (mongoose.connection.readyState === 1) {
      try {
        const migrationReport = await migrateDuplicateProjects();
        if (migrationReport.duplicateGroupsFound > 0) {
          logger.info('Deduplication migration completed', migrationReport);
        }
      } catch (migErr: any) {
        logger.warn('Deduplication migration warning (non-fatal):', { error: migErr.message });
      }
    }

    // Production security validation: ensure secrets are configured and high-entropy
    if (config.nodeEnv === 'production') {
      const insecureSecrets = [
        'your-secret-key-change-in-production',
        'your-refresh-secret',
        'your-jwt-secret-key-replace-in-production',
        'your-jwt-refresh-secret-replace-in-production',
        'replace-with-a-secure-random-secret-key-32-chars-min',
      ];
      if (!config.jwt.secret || config.jwt.secret.length < 32 || insecureSecrets.includes(config.jwt.secret)) {
        logger.error('CRITICAL SECURITY ERROR: JWT_SECRET must be configured with at least 32 characters in production. Aborting server start.');
        process.exit(1);
      }
      if (!config.jwt.refreshSecret || config.jwt.refreshSecret.length < 32 || insecureSecrets.includes(config.jwt.refreshSecret)) {
        logger.error('CRITICAL SECURITY ERROR: JWT_REFRESH_SECRET must be configured with at least 32 characters in production. Aborting server start.');
        process.exit(1);
      }
    }

    // Start Express server
    app.listen(config.port, () => {
      logger.info(`🚀 SafeStack Backend running on port ${config.port}`);
      logger.info(`📍 Environment: ${config.nodeEnv}`);
      logger.info(`🌐 Frontend URL: ${config.frontendUrl}`);
      logger.info(`⏰ Server started at: ${new Date().toISOString()}`);

      // Safe integration status (never prints token value)
      const githubToken = process.env.GITHUB_TOKEN;
      if (githubToken && githubToken.length > 10) {
        logger.info(`🐙 GitHub integration: CONFIGURED (token length: ${githubToken.length})`);
      } else {
        logger.warn('🐙 GitHub integration: NOT CONFIGURED — set GITHUB_TOKEN in backend/.env');
      }

      if (GeminiService.isAvailable()) {
        logger.info('🤖 Gemini AI: CONFIGURED');
      } else {
        logger.warn('🤖 Gemini AI: NOT CONFIGURED — set GEMINI_API_KEY in backend/.env for AI explanations');
      }
    });

    // Graceful shutdown
    process.on('SIGTERM', () => {
      logger.info('SIGTERM signal received: closing HTTP server');
      process.exit(0);
    });

    process.on('SIGINT', () => {
      logger.info('SIGINT signal received: closing HTTP server');
      process.exit(0);
    });

  } catch (error) {
    logger.error('Failed to start server:', error);
    process.exit(1);
  }
};

startServer();
