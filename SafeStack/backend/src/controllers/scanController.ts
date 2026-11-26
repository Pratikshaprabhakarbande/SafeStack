import { Request, Response, NextFunction } from 'express';
import Project from '../models/Project';
import Scan from '../models/Scan';
import Vulnerability from '../models/Vulnerability';
import { ScannerService } from '../services/scanner/scannerService';
import { findProjectRoot } from '../services/project/extractionService';
import { AppError } from '../middleware/errorHandler';

export const createScan = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { projectId } = req.body;

    if (!projectId) {
      throw new AppError('Project ID is required', 400, 'VALIDATION_ERROR');
    }

    const project = await Project.findById(projectId);
    if (!project) {
      throw new AppError('Project not found', 404, 'NOT_FOUND');
    }

    // Determine project path safely
    let projectPath: string;
    if (project.uploadPath) {
      projectPath = findProjectRoot(project.uploadPath);
    } else if (project.type === 'github' && project.githubRepoUrl) {
      const { GitHubService } = await import('../services/project/githubService');
      const importResult = await GitHubService.importRepository(project.githubRepoUrl, project.defaultBranch);
      if (!importResult.success) {
        throw new AppError(`Failed to fetch GitHub project: ${importResult.error}`, 400, 'GITHUB_ERROR');
      }
      project.uploadPath = importResult.projectRoot;
      await project.save();
      projectPath = importResult.projectRoot;
    } else {
      throw new AppError('Project workspace path not found', 400, 'INVALID_PROJECT');
    }

    // Start scan
    const scanId = await ScannerService.performScan(projectId, projectPath);

    res.json({
      success: true,
      data: {
        scanId,
        message: 'Scan started successfully',
      },
    });
  } catch (error) {
    next(error);
  }
};

export const getScanStatus = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params;

    const scan = await Scan.findById(id);
    if (!scan) {
      throw new AppError('Scan not found', 404, 'NOT_FOUND');
    }

    res.json({
      success: true,
      data: {
        scanId: scan._id,
        status: scan.status,
        startedAt: scan.startedAt,
        completedAt: scan.completedAt,
        duration: scan.duration,
        totalDependencies: scan.totalDependencies,
        vulnerableCount: scan.vulnerableCount,
        criticalCount: scan.criticalCount,
        highCount: scan.highCount,
        mediumCount: scan.mediumCount,
        lowCount: scan.lowCount,
        fixableCount: scan.fixableCount || 0,
        errorMessage: scan.errorMessage,
      },
    });
  } catch (error) {
    next(error);
  }
};

export const getScanResults = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params;

    const scan = await Scan.findById(id);
    if (!scan) {
      throw new AppError('Scan not found', 404, 'NOT_FOUND');
    }

    const vulnerabilities = await Vulnerability.find({ scanId: id })
      .sort({ severity: 1, createdAt: -1 });

    const fixableCount = scan.fixableCount !== undefined && scan.fixableCount !== null
      ? scan.fixableCount
      : vulnerabilities.filter(v => v.hasFixAvailable).length;

    res.json({
      success: true,
      data: {
        scan: {
          scanId: scan._id,
          status: scan.status,
          completedAt: scan.completedAt,
          statistics: {
            total: scan.vulnerableCount,
            critical: scan.criticalCount,
            high: scan.highCount,
            medium: scan.mediumCount,
            low: scan.lowCount,
            fixable: fixableCount,
          },
        },
        vulnerabilities,
      },
    });
  } catch (error) {
    next(error);
  }
};

export const getProjectScans = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { projectId } = req.params;

    const project = await Project.findById(projectId).lean();
    const projectIds: any[] = [projectId];

    if (project && project.projectKey) {
      const related = await Project.find({
        userId: project.userId,
        projectKey: project.projectKey,
      }).select('_id').lean();
      related.forEach(r => {
        if (!projectIds.some(id => id.toString() === r._id.toString())) {
          projectIds.push(r._id);
        }
      });
    }

    if (project && project.githubRepoId) {
      const repoDups = await Project.find({
        userId: project.userId,
        githubRepoId: project.githubRepoId,
      }).select('_id').lean();
      repoDups.forEach(r => {
        if (!projectIds.some(id => id.toString() === r._id.toString())) {
          projectIds.push(r._id);
        }
      });
    }

    const normalizeScan = (s: any) => {
      if (!s) return null;
      const sObj = s.toObject ? s.toObject() : s;
      return {
        ...sObj,
        fixableCount: (sObj.fixableCount !== undefined && sObj.fixableCount !== null)
          ? sObj.fixableCount
          : (sObj.status === 'completed' && sObj.vulnerableCount === 0 ? 0 : (sObj.fixableCount ?? 0)),
      };
    };

    const rawScans = await Scan.find({ projectId: { $in: projectIds } })
      .sort({ createdAt: -1 })
      .limit(20);

    const scans = rawScans.map(normalizeScan);

    res.json({
      success: true,
      data: scans,
    });
  } catch (error) {
    next(error);
  }
};
