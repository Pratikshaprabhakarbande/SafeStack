import { Request, Response, NextFunction } from 'express';
import Fix from '../models/Fix';
import Scan from '../models/Scan';
import Project from '../models/Project';
import Vulnerability from '../models/Vulnerability';
import { FixService } from '../services/fix/fixService';
import { AppError } from '../middleware/errorHandler';
import { DockerService } from '../services/fix/dockerService';
import { assertProjectAccess } from '../utils/authUtils';

export const startFix = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { vulnerabilityId, targetVersion } = req.body;

    if (!vulnerabilityId) {
      throw new AppError('vulnerabilityId is required', 400, 'VALIDATION_ERROR');
    }

    const vulnerability = await Vulnerability.findById(vulnerabilityId);
    if (!vulnerability) {
      throw new AppError('Vulnerability not found', 404, 'NOT_FOUND');
    }

    const scan = await Scan.findById(vulnerability.scanId);
    if (!scan) {
      throw new AppError('Scan not found for vulnerability', 404, 'NOT_FOUND');
    }

    const project = await Project.findById(scan.projectId);
    assertProjectAccess(project, req);

    if (!targetVersion && vulnerability.hasFixAvailable === false) {
      throw new AppError(
        `Automated Safe Fix is unavailable for ${vulnerability.packageName}@${vulnerability.currentVersion} (${vulnerability.fixEligibility || 'manual_review_required'}). Manual dependency review is required.`,
        400,
        'FIX_NOT_ELIGIBLE'
      );
    }

    const fixId = await FixService.startFix(vulnerabilityId, targetVersion);

    res.json({
      success: true,
      data: {
        fixId,
        message: 'Safe fix workflow initiated in isolated workspace',
      },
    });
  } catch (error) {
    next(error);
  }
};

export const getFix = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params;

    const fix = await Fix.findById(id).populate('vulnerabilityId').lean();
    if (!fix) {
      throw new AppError('Fix record not found', 404, 'NOT_FOUND');
    }

    const project = await Project.findById(fix.projectId);
    assertProjectAccess(project, req);

    res.json({
      success: true,
      data: fix,
    });
  } catch (error) {
    next(error);
  }
};

export const getVulnerabilityFix = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { vulnerabilityId } = req.params;

    const fix = await Fix.findOne({ vulnerabilityId })
      .sort({ createdAt: -1 })
      .lean();

    if (fix) {
      const project = await Project.findById(fix.projectId);
      assertProjectAccess(project, req);
    }

    res.json({
      success: true,
      data: fix || null,
    });
  } catch (error) {
    next(error);
  }
};

export const retryFix = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params;

    const fix = await Fix.findById(id);
    if (!fix) {
      throw new AppError('Fix record not found', 404, 'NOT_FOUND');
    }

    const project = await Project.findById(fix.projectId);
    assertProjectAccess(project, req);

    const success = await FixService.retryWithCompatibleVersion(id);
    const updatedFix = await Fix.findById(id).lean();

    res.json({
      success,
      data: updatedFix,
      message: success
        ? 'Compatible version applied and tested successfully'
        : 'Compatible version also failed tests',
    });
  } catch (error) {
    next(error);
  }
};

export const revertFix = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params;

    const fix = await Fix.findById(id);
    if (!fix) {
      throw new AppError('Fix record not found', 404, 'NOT_FOUND');
    }

    const project = await Project.findById(fix.projectId);
    assertProjectAccess(project, req);

    const success = await FixService.revertFix(id);
    const updatedFix = await Fix.findById(id).lean();

    res.json({
      success,
      data: updatedFix,
      message: success ? 'Fix reverted successfully' : 'Failed to revert fix',
    });
  } catch (error) {
    next(error);
  }
};

export const cancelFix = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params;

    const fix = await Fix.findById(id);
    if (!fix) {
      throw new AppError('Fix record not found', 404, 'NOT_FOUND');
    }

    const project = await Project.findById(fix.projectId);
    assertProjectAccess(project, req);

    const success = await FixService.cancelFix(id);
    const updatedFix = await Fix.findById(id).lean();

    res.json({
      success,
      data: updatedFix,
      message: success ? 'Fix cancelled successfully' : 'Failed to cancel fix',
    });
  } catch (error) {
    next(error);
  }
};

export const getDockerStatus = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const isAvailable = await DockerService.checkAvailability(true);
    res.json({
      success: true,
      data: {
        available: isAvailable,
        message: isAvailable ? 'Docker Desktop is connected and available' : 'Docker Desktop is offline or unreachable',
      },
    });
  } catch (error) {
    next(error);
  }
};
