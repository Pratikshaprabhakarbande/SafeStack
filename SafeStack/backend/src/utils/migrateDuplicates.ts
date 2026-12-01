import Project, { IProject } from '../models/Project';
import Scan from '../models/Scan';
import Vulnerability from '../models/Vulnerability';
import Fix from '../models/Fix';
import logger from './logger';
import { computeProjectKey } from './projectIdentity';

export interface MigrationOptions {
  dryRun?: boolean;
}

export interface MigrationReport {
  dryRun: boolean;
  scannedCount: number;
  duplicateGroupsFound: number;
  consolidatedProjectsCount: number;
  reassignedScansCount: number;
  reassignedFixesCount: number;
  backfilledFixableScansCount: number;
}

/**
 * Safely and non-destructively consolidates duplicate project entries.
 * PRESERVES ALL HISTORICAL DATA. NEVER DELETES ANY RECORDS.
 *
 * Supports dryRun mode to preview consolidation actions without writing to DB.
 *
 * 1. Groups existing projects by their canonical identity key.
 * 2. Elects a canonical project (prioritizing existing scans and latest scan activity).
 * 3. Re-assigns all scans and fixes from duplicate project records to the canonical project.
 * 4. Flags duplicate project records as archived (isArchived=true, mergedInto=canonical._id).
 * 5. Backfills fixableCount for existing completed scans that lack it.
 */
export async function migrateDuplicateProjects(options: MigrationOptions = {}): Promise<MigrationReport> {
  const isDryRun = Boolean(options.dryRun);
  const report: MigrationReport = {
    dryRun: isDryRun,
    scannedCount: 0,
    duplicateGroupsFound: 0,
    consolidatedProjectsCount: 0,
    reassignedScansCount: 0,
    reassignedFixesCount: 0,
    backfilledFixableScansCount: 0,
  };

  try {
    const allProjects = await Project.find({ isArchived: { $ne: true } });
    report.scannedCount = allProjects.length;

    // Step 1: Ensure all active projects have a projectKey
    for (const project of allProjects) {
      if (!project.projectKey) {
        project.projectKey = computeProjectKey({
          type: project.type,
          name: project.name,
          githubOwner: project.githubOwner,
          githubRepo: project.githubRepo,
          githubRepoId: project.githubRepoId,
          originalFilename: project.originalFilename,
        });
        if (!isDryRun) {
          await project.save();
        }
      }
    }

    // Step 2: Group by composite canonical identity
    const groups = new Map<string, IProject[]>();
    for (const project of allProjects) {
      let groupKey: string;
      if (project.type === 'github') {
        const owner = (project.githubOwner || '').toLowerCase().trim();
        const repo = (project.githubRepo || '').replace(/\.git$/i, '').toLowerCase().trim();
        if (project.githubRepoId) {
          groupKey = `${project.userId.toString()}:github:id:${project.githubRepoId}`;
        } else if (owner && repo) {
          groupKey = `${project.userId.toString()}:github:${owner}/${repo}`;
        } else {
          groupKey = `${project.userId.toString()}:${project.projectKey || project._id.toString()}`;
        }
      } else {
        groupKey = `${project.userId.toString()}:${project.projectKey}`;
      }

      const list = groups.get(groupKey) || [];
      list.push(project);
      groups.set(groupKey, list);
    }

    // Step 3: Consolidate duplicates within each group
    for (const [groupKey, projectsInGroup] of groups.entries()) {
      if (projectsInGroup.length <= 1) continue;

      report.duplicateGroupsFound++;

      // Score each project to elect the most complete canonical project
      const scored = await Promise.all(
        projectsInGroup.map(async (p) => {
          const scanCount = await Scan.countDocuments({ projectId: p._id });
          const completedScans = await Scan.countDocuments({ projectId: p._id, status: 'completed' });
          const fixCount = await Fix.countDocuments({ projectId: p._id });
          return {
            project: p,
            scanCount,
            completedScans,
            fixCount,
            score: (completedScans * 100) + (scanCount * 10) + fixCount,
          };
        })
      );

      // Sort: highest score first, then earliest created date
      scored.sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        return a.project.createdAt.getTime() - b.project.createdAt.getTime();
      });

      const canonical = scored[0].project;
      const duplicates = scored.slice(1).map((s) => s.project);

      for (const dup of duplicates) {
        if (isDryRun) {
          const scanCount = await Scan.countDocuments({ projectId: dup._id });
          const fixCount = await Fix.countDocuments({ projectId: dup._id });
          report.reassignedScansCount += scanCount;
          report.reassignedFixesCount += fixCount;
          report.consolidatedProjectsCount++;

          logger.info('[DRY-RUN] Duplicate project would be consolidated into canonical project', {
            canonicalId: canonical._id,
            duplicateId: dup._id,
            groupKey,
            scansToReassign: scanCount,
            fixesToReassign: fixCount,
          });
        } else {
          // Carry over any githubRepoId from duplicate if canonical lacks it
          if (!canonical.githubRepoId && dup.githubRepoId) {
            canonical.githubRepoId = dup.githubRepoId;
            await canonical.save();
          }

          // Re-assign scans without deleting
          const scanUpdate = await Scan.updateMany(
            { projectId: dup._id },
            { $set: { projectId: canonical._id } }
          );
          report.reassignedScansCount += scanUpdate.modifiedCount;

          // Re-assign fixes without deleting
          const fixUpdate = await Fix.updateMany(
            { projectId: dup._id },
            { $set: { projectId: canonical._id } }
          );
          report.reassignedFixesCount += fixUpdate.modifiedCount;

          // Mark duplicate as archived (never delete)
          dup.isArchived = true;
          dup.mergedInto = canonical._id;
          await dup.save();
          report.consolidatedProjectsCount++;

          logger.info('Duplicate project safely consolidated into canonical project', {
            canonicalId: canonical._id,
            duplicateId: dup._id,
            groupKey,
            reassignedScans: scanUpdate.modifiedCount,
            reassignedFixes: fixUpdate.modifiedCount,
          });
        }
      }

      // Update canonical project's latest scan timestamp
      if (!isDryRun) {
        const latestScan = await Scan.findOne({ projectId: canonical._id })
          .sort({ createdAt: -1 })
          .lean();

        if (latestScan) {
          canonical.lastScanAt = latestScan.completedAt || latestScan.createdAt;
          canonical.status = latestScan.status === 'completed' ? 'scanned' : canonical.status;
          await canonical.save();
        }
      }
    }

    // Step 4: Backfill fixableCount for any completed scans that are missing it
    const scansNeedingFixableCount = await Scan.find({
      status: 'completed',
      $or: [{ fixableCount: { $exists: false } }, { fixableCount: null }],
    });

    for (const scan of scansNeedingFixableCount) {
      if (!isDryRun) {
        const fixableCount = await Vulnerability.countDocuments({
          scanId: scan._id,
          hasFixAvailable: true,
        });
        scan.fixableCount = fixableCount;
        await scan.save();
      }
      report.backfilledFixableScansCount++;
    }

    logger.info(
      isDryRun
        ? '[DRY-RUN] Duplicate migration simulation completed'
        : 'Duplicate migration and fixable backfill completed successfully',
      report
    );
    return report;
  } catch (err: any) {
    logger.error('Failed to migrate duplicate projects', { error: err.message });
    throw err;
  }
}
