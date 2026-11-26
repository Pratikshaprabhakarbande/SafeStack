import { Request, Response, NextFunction } from 'express';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import Project from '../models/Project';
import Scan from '../models/Scan';
import { extractZipFile, findProjectRoot } from '../services/project/extractionService';
import { GitHubService } from '../services/project/githubService';
import { DependencyParser } from '../services/scanner/dependencyParser';
import config from '../config/environment';
import { AppError } from '../middleware/errorHandler';
import {
  computeProjectKey,
  escapeRegex,
  isGenericProjectName,
  getGitHubCandidateKeys,
} from '../utils/projectIdentity';

export const uploadProject = async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (!req.file) {
      throw new AppError('No file uploaded', 400, 'NO_FILE');
    }

    const { originalname, path: uploadPath } = req.file;

    // Extract ZIP file into isolated working copy
    const extractPath = path.resolve(config.storage.workingDir, `upload-${uuidv4()}`);
    const extractionResult = await extractZipFile(uploadPath, extractPath);

    if (!extractionResult.success) {
      throw new AppError(
        'Failed to extract ZIP file: ' + extractionResult.error,
        400,
        'EXTRACTION_FAILED'
      );
    }

    if (!extractionResult.hasPackageJson) {
      throw new AppError(
        'Invalid Node.js project: package.json not found in root or subdirectories',
        400,
        'INVALID_PROJECT'
      );
    }

    // Find project root
    const projectRoot = findProjectRoot(extractPath);

    // Parse project info
    const projectInfo = DependencyParser.getProjectInfo(projectRoot);
    const projectName = projectInfo.name || originalname.replace(/\.zip$/i, '').trim();
    const userId = (req as any).user?._id || '000000000000000000000000';
    const isGeneric = isGenericProjectName(projectName);

    const projectKey = computeProjectKey({
      type: 'upload',
      name: projectName,
      originalFilename: originalname,
    });

    // Check for existing active project with matching stable identity.
    // If name is generic (e.g. 'frontend', 'app'), match strictly on filename or projectKey
    // to prevent distinct projects from accidentally merging.
    const findConditions: any[] = [{ projectKey }];
    if (!isGeneric) {
      findConditions.push({
        type: 'upload',
        name: new RegExp(`^${escapeRegex(projectName)}$`, 'i'),
      });
    } else {
      findConditions.push({
        type: 'upload',
        originalFilename: new RegExp(`^${escapeRegex(originalname)}$`, 'i'),
      });
    }

    let project = await Project.findOne({
      userId,
      $or: findConditions,
      isArchived: { $ne: true },
    });

    if (project) {
      project.uploadPath = projectRoot;
      project.originalFilename = originalname;
      project.hasPackageJson = extractionResult.hasPackageJson;
      project.hasPackageLock = extractionResult.hasPackageLock;
      project.projectKey = projectKey;
      project.status = 'uploaded';
      await project.save();
    } else {
      project = await Project.create({
        userId,
        name: projectName,
        type: 'upload',
        uploadPath: projectRoot,
        originalFilename: originalname,
        packageManager: 'npm',
        defaultBranch: 'main',
        hasPackageJson: extractionResult.hasPackageJson,
        hasPackageLock: extractionResult.hasPackageLock,
        status: 'uploaded',
        projectKey,
      });
    }

    res.json({
      success: true,
      data: {
        projectId: project._id,
        name: project.name,
        hasPackageJson: project.hasPackageJson,
        hasPackageLock: project.hasPackageLock,
        message: 'Project uploaded and validated successfully',
      },
    });
  } catch (error) {
    next(error);
  }
};

export const importGitHubProject = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { repoUrl, branch } = req.body;

    if (!repoUrl) {
      throw new AppError('GitHub repository URL is required', 400, 'VALIDATION_ERROR');
    }

    const importResult = await GitHubService.importRepository(repoUrl, branch);

    if (!importResult.success) {
      throw new AppError(
        `Failed to import GitHub repository: ${importResult.error}`,
        400,
        'GITHUB_IMPORT_FAILED'
      );
    }

    const userId = (req as any).user?._id || '000000000000000000000000';
    const projectName = importResult.projectInfo.name || `${importResult.owner}/${importResult.repo}`;
    const githubRepoId = importResult.repoId;
    const projectKey = computeProjectKey({
      type: 'github',
      githubOwner: importResult.owner,
      githubRepo: importResult.repo,
      githubRepoId,
    });
    const candidateKeys = getGitHubCandidateKeys(importResult.owner, importResult.repo, githubRepoId);

    const orConditions: any[] = [
      { projectKey },
      ...candidateKeys.map((k) => ({ projectKey: k })),
      {
        type: 'github',
        githubOwner: new RegExp(`^${escapeRegex(importResult.owner)}$`, 'i'),
        githubRepo: new RegExp(`^${escapeRegex(importResult.repo)}$`, 'i'),
      },
    ];
    if (githubRepoId) {
      orConditions.unshift({ githubRepoId });
    }

    let project = await Project.findOne({
      userId,
      $or: orConditions,
      isArchived: { $ne: true },
    });

    if (project) {
      project.name = projectName;
      project.uploadPath = importResult.projectRoot;
      project.githubRepoUrl = repoUrl;
      project.githubOwner = importResult.owner;
      project.githubRepo = importResult.repo;
      if (githubRepoId) project.githubRepoId = githubRepoId;
      project.defaultBranch = importResult.defaultBranch;
      project.hasPackageJson = importResult.hasPackageJson;
      project.hasPackageLock = importResult.hasPackageLock;
      project.projectKey = projectKey;
      project.status = 'uploaded';
      await project.save();
    } else {
      project = await Project.create({
        userId,
        name: projectName,
        type: 'github',
        uploadPath: importResult.projectRoot,
        githubRepoUrl: repoUrl,
        githubOwner: importResult.owner,
        githubRepo: importResult.repo,
        githubRepoId,
        defaultBranch: importResult.defaultBranch,
        packageManager: 'npm',
        hasPackageJson: importResult.hasPackageJson,
        hasPackageLock: importResult.hasPackageLock,
        status: 'uploaded',
        projectKey,
      });
    }

    res.json({
      success: true,
      data: {
        projectId: project._id,
        name: project.name,
        type: project.type,
        defaultBranch: project.defaultBranch,
        hasPackageJson: project.hasPackageJson,
        hasPackageLock: project.hasPackageLock,
        message: 'GitHub repository imported into isolated workspace successfully',
      },
    });
  } catch (error) {
    next(error);
  }
};

export const getProjects = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const rawProjects = await Project.find({ isArchived: { $ne: true } })
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();

    // Deduplicate in-memory by stable canonical project identity
    const uniqueProjectsMap = new Map<string, any>();
    for (const project of rawProjects) {
      const key = project.projectKey || computeProjectKey({
        type: project.type,
        name: project.name,
        githubOwner: project.githubOwner,
        githubRepo: project.githubRepo,
        githubRepoId: project.githubRepoId,
        originalFilename: project.originalFilename,
      });

      if (!uniqueProjectsMap.has(key)) {
        uniqueProjectsMap.set(key, project);
      } else {
        const existing = uniqueProjectsMap.get(key);
        // Prefer project with recent scan activity
        if (project.lastScanAt && (!existing.lastScanAt || new Date(project.lastScanAt) > new Date(existing.lastScanAt))) {
          uniqueProjectsMap.set(key, project);
        }
      }
    }

    const projects = Array.from(uniqueProjectsMap.values());

    const normalizeScan = (s: any) => {
      if (!s) return null;
      return {
        ...s,
        fixableCount: (s.fixableCount !== undefined && s.fixableCount !== null)
          ? s.fixableCount
          : (s.status === 'completed' && s.vulnerableCount === 0 ? 0 : (s.fixableCount ?? 0)),
      };
    };

    // Enrich each project with latest scan and historical scan metadata
    const enrichedProjects = await Promise.all(
      projects.map(async (project) => {
        // Collect all related IDs (including merged duplicate records)
        const relatedIds: any[] = [project._id];
        if (project.projectKey) {
          const duplicates = await Project.find({
            userId: project.userId,
            projectKey: project.projectKey,
          }).select('_id').lean();
          duplicates.forEach(d => {
            if (!relatedIds.some(id => id.toString() === d._id.toString())) {
              relatedIds.push(d._id);
            }
          });
        }
        if (project.githubRepoId) {
          const repoIdDups = await Project.find({
            userId: project.userId,
            githubRepoId: project.githubRepoId,
          }).select('_id').lean();
          repoIdDups.forEach(d => {
            if (!relatedIds.some(id => id.toString() === d._id.toString())) {
              relatedIds.push(d._id);
            }
          });
        }

        const rawScans = await Scan.find({ projectId: { $in: relatedIds } })
          .sort({ createdAt: -1 })
          .limit(20)
          .lean();

        const scans = rawScans.map(normalizeScan);
        const latestScan = scans[0] || null;
        const latestCompletedScan = scans.find(s => s?.status === 'completed') || null;

        let securityStatus: 'not_scanned' | 'scanning' | 'failed' | 'vulnerable' | 'secure' = 'not_scanned';
        if (!latestScan) {
          securityStatus = 'not_scanned';
        } else if (latestScan.status === 'queued' || latestScan.status === 'running') {
          securityStatus = 'scanning';
        } else if (latestScan.status === 'failed') {
          securityStatus = 'failed';
        } else if (latestScan.status === 'completed') {
          securityStatus = latestScan.vulnerableCount > 0 ? 'vulnerable' : 'secure';
        }

        return {
          ...project,
          latestScan,
          latestCompletedScan,
          securityStatus,
          scanHistoryCount: scans.length,
        };
      })
    );

    res.json({
      success: true,
      data: enrichedProjects,
    });
  } catch (error) {
    next(error);
  }
};

export const getProject = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params;

    const project = await Project.findById(id).lean();
    if (!project) {
      throw new AppError('Project not found', 404, 'NOT_FOUND');
    }

    const relatedIds: any[] = [project._id];
    if (project.projectKey) {
      const duplicates = await Project.find({
        userId: project.userId,
        projectKey: project.projectKey,
      }).select('_id').lean();
      duplicates.forEach(d => {
        if (!relatedIds.some(existingId => existingId.toString() === d._id.toString())) {
          relatedIds.push(d._id);
        }
      });
    }
    if (project.githubRepoId) {
      const repoIdDups = await Project.find({
        userId: project.userId,
        githubRepoId: project.githubRepoId,
      }).select('_id').lean();
      repoIdDups.forEach(d => {
        if (!relatedIds.some(existingId => existingId.toString() === d._id.toString())) {
          relatedIds.push(d._id);
        }
      });
    }

    const normalizeScan = (s: any) => {
      if (!s) return null;
      return {
        ...s,
        fixableCount: (s.fixableCount !== undefined && s.fixableCount !== null)
          ? s.fixableCount
          : (s.status === 'completed' && s.vulnerableCount === 0 ? 0 : (s.fixableCount ?? 0)),
      };
    };

    const rawScans = await Scan.find({ projectId: { $in: relatedIds } })
      .sort({ createdAt: -1 })
      .limit(20)
      .lean();

    const scans = rawScans.map(normalizeScan);
    const latestScan = scans[0] || null;
    const latestCompletedScan = scans.find(s => s?.status === 'completed') || null;

    let securityStatus: 'not_scanned' | 'scanning' | 'failed' | 'vulnerable' | 'secure' = 'not_scanned';
    if (!latestScan) {
      securityStatus = 'not_scanned';
    } else if (latestScan.status === 'queued' || latestScan.status === 'running') {
      securityStatus = 'scanning';
    } else if (latestScan.status === 'failed') {
      securityStatus = 'failed';
    } else if (latestScan.status === 'completed') {
      securityStatus = latestScan.vulnerableCount > 0 ? 'vulnerable' : 'secure';
    }

    res.json({
      success: true,
      data: {
        ...project,
        scans,
        latestScan,
        latestCompletedScan,
        securityStatus,
        scanHistoryCount: scans.length,
      },
    });
  } catch (error) {
    next(error);
  }
};

export const getProjectScanHistory = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params;

    const project = await Project.findById(id).lean();
    if (!project) {
      throw new AppError('Project not found', 404, 'NOT_FOUND');
    }

    const relatedIds: any[] = [project._id];
    if (project.projectKey) {
      const duplicates = await Project.find({
        userId: project.userId,
        projectKey: project.projectKey,
      }).select('_id').lean();
      duplicates.forEach(d => {
        if (!relatedIds.some(existingId => existingId.toString() === d._id.toString())) {
          relatedIds.push(d._id);
        }
      });
    }
    if (project.githubRepoId) {
      const repoIdDups = await Project.find({
        userId: project.userId,
        githubRepoId: project.githubRepoId,
      }).select('_id').lean();
      repoIdDups.forEach(d => {
        if (!relatedIds.some(existingId => existingId.toString() === d._id.toString())) {
          relatedIds.push(d._id);
        }
      });
    }

    const normalizeScan = (s: any) => {
      if (!s) return null;
      return {
        ...s,
        fixableCount: (s.fixableCount !== undefined && s.fixableCount !== null)
          ? s.fixableCount
          : (s.status === 'completed' && s.vulnerableCount === 0 ? 0 : (s.fixableCount ?? 0)),
      };
    };

    const rawScans = await Scan.find({ projectId: { $in: relatedIds } })
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();

    const scans = rawScans.map(normalizeScan);

    res.json({
      success: true,
      data: scans,
    });
  } catch (error) {
    next(error);
  }
};

export const deleteProject = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params;

    const project = await Project.findByIdAndDelete(id);
    if (!project) {
      throw new AppError('Project not found', 404, 'NOT_FOUND');
    }

    res.json({
      success: true,
      message: 'Project deleted successfully',
    });
  } catch (error) {
    next(error);
  }
};

export const connectGitHubRepoToProject = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params;
    const { repoUrl, defaultBranch } = req.body;

    if (!repoUrl) {
      throw new AppError('GitHub repository URL is required', 400, 'VALIDATION_ERROR');
    }

    const { owner, repo } = GitHubService.parseRepoUrl(repoUrl);
    if (!owner || !repo) {
      throw new AppError(
        'Invalid GitHub repository URL format. Example: https://github.com/owner/repo or owner/repo',
        400,
        'INVALID_REPO_URL'
      );
    }

    const project = await Project.findById(id);
    if (!project) {
      throw new AppError('Project not found', 404, 'NOT_FOUND');
    }

    project.githubOwner = owner;
    project.githubRepo = repo;
    project.githubRepoUrl = `https://github.com/${owner}/${repo}`;
    project.defaultBranch = defaultBranch || project.defaultBranch || 'main';
    project.type = 'github';
    await project.save();

    res.json({
      success: true,
      data: project,
      message: `Project associated with GitHub repository ${owner}/${repo} successfully`,
    });
  } catch (error) {
    next(error);
  }
};
