import { Router } from 'express';
import { optionalJWT } from '../middleware/auth';
import * as fixController from '../controllers/fixController';

const router = Router();
router.use(optionalJWT);

router.post('/', fixController.startFix);
router.get('/docker-status', fixController.getDockerStatus);
router.get('/vulnerability/:vulnerabilityId', fixController.getVulnerabilityFix);
router.get('/:id', fixController.getFix);
router.post('/:id/retry', fixController.retryFix);
router.post('/:id/revert', fixController.revertFix);
router.post('/:id/cancel', fixController.cancelFix);

export default router;
