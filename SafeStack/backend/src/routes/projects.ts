import { Router, Request, Response, NextFunction } from 'express';
import fs from 'fs';
import upload from '../middleware/upload';
import { optionalJWT } from '../middleware/auth';
import * as projectController from '../controllers/projectController';
import logger from '../utils/logger';

const router = Router();
router.use(optionalJWT);

/**
 * Safely unlinks a file on disk, with exponential backoff retries to handle
 * Windows transient file locks (EBUSY / EPERM) while streams finish closing.
 */
const safeUnlinkWithRetry = (filePath: string, retries = 5, delayMs = 50) => {
  if (!filePath) return;
  const attempt = (remainingRetries: number, currentDelay: number) => {
    try {
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
        logger.info('Cleaned up partial upload after client abort/disconnect', { path: filePath });
      }
    } catch (err: any) {
      if ((err.code === 'EBUSY' || err.code === 'EPERM') && remainingRetries > 0) {
        setTimeout(() => attempt(remainingRetries - 1, currentDelay * 2), currentDelay);
      } else {
        logger.warn('Failed to clean up aborted upload file after retries', {
          path: filePath,
          error: err.message,
        });
      }
    }
  };
  attempt(retries, delayMs);
};

/**
 * Wraps a multer middleware so that multer errors (e.g. LIMIT_FILE_SIZE,
 * LIMIT_UNEXPECTED_FILE) are forwarded to Express error handling instead
 * of crashing the request. Also hooks client disconnect/aborted events
 * with Windows-resilient file-lock cleanup.
 */
const handleMulterUpload = (req: Request, res: Response, next: NextFunction) => {
  let isComplete = false;

  const cleanupPartial = () => {
    if (isComplete) return;
    const uploadedPath = (req as any).file?.path || (req as any)._activeUploadPath;
    if (uploadedPath) {
      safeUnlinkWithRetry(uploadedPath, 8, 100);
    }
  };

  req.on('aborted', cleanupPartial);
  req.on('close', () => {
    // If request closed before reading was completed, treat as client abort
    if (!req.readableEnded && !isComplete) {
      cleanupPartial();
    }
  });

  const multerSingle = upload.single('project');
  multerSingle(req, res, (err: any) => {
    if (err) {
      cleanupPartial();
      return next(err); // Forward to errorHandler middleware
    }
    isComplete = true;
    next();
  });
};

router.post('/upload', handleMulterUpload, projectController.uploadProject);
router.post('/github', projectController.importGitHubProject);
router.get('/', projectController.getProjects);
router.get('/:id', projectController.getProject);
router.get('/:id/scans', projectController.getProjectScanHistory);
router.post('/:id/connect-github', projectController.connectGitHubRepoToProject);
router.delete('/:id', projectController.deleteProject);

export default router;
