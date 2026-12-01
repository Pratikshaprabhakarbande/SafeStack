import Project from '../../models/Project';
import Scan from '../../models/Scan';
import Vulnerability from '../../models/Vulnerability';
import { DependencyParser } from './dependencyParser';
import { NpmAuditService } from './npmAuditService';
import { OSVService } from './osvService';
import { VersionValidator } from '../fix/versionValidator';
import logger from '../../utils/logger';

export class ScannerService {
  static async performScan(
    projectId: string,
    projectPath: string,
    options: { fresh?: boolean } = {}
  ): Promise<string> {
    const scanId = await this.initiateScan(projectId);

    // If an existing active scan was returned, don't execute a duplicate worker
    const existingActive = await Scan.findById(scanId);
    if (existingActive && existingActive.status === 'running') {
      logger.info('Active scan already executing for project, skipping redundant worker trigger', { scanId, projectId });
      return scanId;
    }

    // Run scan in background
    this.executeScan(scanId, projectId, projectPath, options).catch((error) => {
      logger.error('Scan execution failed', { scanId, error: error.message });
    });

    return scanId;
  }

  private static async initiateScan(projectId: string): Promise<string> {
    // Avoid duplicate scans for the same project if one is currently queued or running
    const existingActiveScan = await Scan.findOne({
      projectId,
      status: { $in: ['queued', 'running'] },
    }).sort({ createdAt: -1 });

    if (existingActiveScan) {
      logger.info('Reusing existing in-progress scan for project', {
        projectId,
        scanId: existingActiveScan._id.toString(),
      });
      return existingActiveScan._id.toString();
    }

    const scan = await Scan.create({
      projectId,
      status: 'queued',
      currentStage: 'Queued for analysis...',
    });

    await Project.findByIdAndUpdate(projectId, { status: 'scanning' });

    return scan._id.toString();
  }

  private static async executeScan(
    scanId: string,
    projectId: string,
    projectPath: string,
    options: { fresh?: boolean } = {}
  ): Promise<void> {
    try {
      await Scan.findByIdAndUpdate(scanId, {
        status: 'running',
        startedAt: new Date(),
        currentStage: 'Extracting project dependencies...',
      });

      const startTime = Date.now();

      // Step 1: Parse dependencies
      const dependencies = DependencyParser.extractDependencies(projectPath);

      // Deduplicate packages by name + version to prevent redundant queries
      const packageMap = new Map<string, { name: string; version: string }>();
      for (const d of dependencies) {
        if (!d.name) continue;
        const key = `${d.name}@${d.version || 'unknown'}`;
        if (!packageMap.has(key)) {
          packageMap.set(key, { name: d.name, version: d.version });
        }
      }
      const uniquePackages = Array.from(packageMap.values());

      // Step 2: Query security advisories concurrently with safe batching & caching
      await Scan.findByIdAndUpdate(scanId, {
        currentStage: `Checking npm security advisories & OSV databases for ${uniquePackages.length} packages...`,
        totalDependencies: dependencies.length,
      });

      const auditStart = Date.now();
      const osvStart = Date.now();

      const [npmAuditSettled, osvSettled] = await Promise.allSettled([
        NpmAuditService.runAudit(projectPath, { bypassCache: options.fresh }),
        OSVService.batchQuery(uniquePackages, { bypassCache: options.fresh }),
      ]);

      const auditDurationMs = Date.now() - auditStart;
      const osvDurationMs = Date.now() - osvStart;

      const npmAuditResult = npmAuditSettled.status === 'fulfilled' ? npmAuditSettled.value : null;
      const osvResults = osvSettled.status === 'fulfilled' ? osvSettled.value : new Map<string, any[]>();

      const warnings: string[] = [];
      const providers: Record<string, any> = {
        npmAudit: {
          status: npmAuditResult ? 'completed' : 'failed',
          durationMs: auditDurationMs,
          error:
            npmAuditSettled.status === 'rejected'
              ? String(npmAuditSettled.reason)
              : npmAuditResult
              ? undefined
              : 'npm audit failed or timed out',
        },
        osv: {
          status: osvSettled.status === 'fulfilled' ? 'completed' : 'failed',
          durationMs: osvDurationMs,
          packageCount: uniquePackages.length,
          error: osvSettled.status === 'rejected' ? String(osvSettled.reason) : undefined,
        },
      };

      let isPartial = false;

      // Handle provider availability & partial results
      if (!npmAuditResult && osvSettled.status === 'fulfilled') {
        isPartial = true;
        warnings.push('npm audit was temporarily unavailable; findings generated from Google OSV security advisories.');
        logger.warn('Scan running with partial results: npm audit failed', { scanId, projectId });
      } else if (npmAuditResult && osvSettled.status === 'rejected') {
        isPartial = true;
        warnings.push('Google OSV database was temporarily unreachable; findings generated from npm audit advisories.');
        logger.warn('Scan running with partial results: OSV failed', { scanId, projectId });
      } else if (!npmAuditResult && osvSettled.status === 'rejected') {
        throw new Error(
          'Both npm audit and Google OSV advisory services were unavailable. SafeStack refuses to report an incomplete scan as secure.'
        );
      }

      // Step 3: Combining and verifying findings
      await Scan.findByIdAndUpdate(scanId, {
        currentStage: 'Combining and verifying findings...',
      });

      const vulnerabilities = await this.aggregateVulnerabilities(
        scanId,
        npmAuditResult,
        osvResults,
        dependencies
      );

      // Step 4: Preparing security report
      await Scan.findByIdAndUpdate(scanId, {
        currentStage: 'Preparing your security report...',
      });

      const stats = this.calculateStats(vulnerabilities);
      const duration = Math.floor((Date.now() - startTime) / 1000);

      // Step 5: Update scan record with final stats, duration, and provider breakdown
      await Scan.findByIdAndUpdate(scanId, {
        status: 'completed',
        currentStage: 'Scan complete',
        completedAt: new Date(),
        duration,
        totalDependencies: dependencies.length,
        vulnerableCount: stats.total,
        criticalCount: stats.critical,
        highCount: stats.high,
        mediumCount: stats.medium,
        lowCount: stats.low,
        fixableCount: stats.fixable,
        isPartial,
        warnings,
        providers,
        npmAuditResults: npmAuditResult,
        osvResults: Array.from(osvResults.entries()),
      });

      await Project.findByIdAndUpdate(projectId, {
        status: 'scanned',
        lastScanAt: new Date(),
      });

      logger.info('Scan completed successfully', {
        scanId,
        projectId,
        duration,
        vulnerabilitiesFound: stats.total,
        fixableCount: stats.fixable,
        isPartial,
      });
    } catch (error: any) {
      logger.error('Scan execution error', { scanId, error: error.message });

      await Scan.findByIdAndUpdate(scanId, {
        status: 'failed',
        currentStage: 'Scan failed',
        completedAt: new Date(),
        errorMessage: error.message,
        errorStack: error.stack,
      });

      await Project.findByIdAndUpdate(projectId, { status: 'error' });
    }
  }

  private static aggregateVulnerabilities(
    scanId: string,
    npmAuditResult: any,
    osvResults: Map<string, any[]>,
    dependencies: any[]
  ): Promise<any[]> {
    return this.doAggregateVulnerabilities(scanId, npmAuditResult, osvResults, dependencies);
  }

  private static async doAggregateVulnerabilities(
    scanId: string,
    npmAuditResult: any,
    osvResults: Map<string, any[]>,
    dependencies: any[]
  ): Promise<any[]> {
    const vulnerabilityMap = new Map<string, any>();
    const normalizeTitle = (str: string) => (str || '').toLowerCase().replace(/[^a-z0-9]/g, '');

    // Step 1: Ingest npm audit results
    if (npmAuditResult) {
      const npmVulns = NpmAuditService.parseVulnerabilities(npmAuditResult);
      npmVulns.forEach((vuln) => {
        const primaryId = vuln.cve?.[0] || vuln.title;
        // Key includes package version to preserve distinct dependency instances across the tree
        const key = `${vuln.packageName}@${vuln.currentVersion || 'unknown'}-${primaryId}`;
        vulnerabilityMap.set(key, { ...vuln });
      });
    }

    // Step 2: Correlate and deduplicate OSV results with npm audit
    osvResults.forEach((vulnerabilities, packageName) => {
      vulnerabilities.forEach((osvVuln) => {
        const osvId = osvVuln.id;
        const depInstance = dependencies.find((d) => d.name === packageName);
        const currentVersion = depInstance?.version || 'unknown';
        const fixedVer = OSVService.extractFixedVersion(osvVuln, currentVersion);
        const osvSummaryNorm = normalizeTitle(osvVuln.summary || '');

        // Search for existing finding on the same package instance that matches CVE/GHSA ID or title
        let matchingKey: string | undefined;
        for (const [key, existing] of vulnerabilityMap.entries()) {
          if (existing.packageName !== packageName) continue;

          // Check ID overlap (e.g. GHSA-xxxx, CVE-xxxx)
          const existingIds = Array.isArray(existing.cve) ? existing.cve : [];
          const idMatch = existingIds.includes(osvId) || (osvVuln.aliases && osvVuln.aliases.some((a: string) => existingIds.includes(a)));

          // Check Title overlap
          const existingTitleNorm = normalizeTitle(existing.title || '');
          const titleMatch =
            osvSummaryNorm.length > 5 &&
            existingTitleNorm.length > 5 &&
            (existingTitleNorm === osvSummaryNorm ||
              existingTitleNorm.includes(osvSummaryNorm) ||
              osvSummaryNorm.includes(existingTitleNorm));

          if (idMatch || titleMatch) {
            matchingKey = key;
            break;
          }
        }

        if (matchingKey) {
          // Merge OSV data into existing finding (avoiding duplicate record)
          const existing = vulnerabilityMap.get(matchingKey);
          existing.osvId = osvId;
          if (!existing.recommendedVersion && fixedVer) {
            existing.recommendedVersion = fixedVer;
          }
          if (osvVuln.details && (!existing.description || existing.description === existing.title)) {
            existing.description = osvVuln.details;
          }
          if (osvVuln.references) {
            const urls = osvVuln.references.map((r: any) => r.url).filter(Boolean);
            existing.url = existing.url || urls[0];
          }
          if (!existing.cve?.includes(osvId)) {
            existing.cve = [...(existing.cve || []), osvId];
          }
        } else {
          // Distinct advisory not found in npm audit: add as new finding preserving package version
          const depInstance = dependencies.find((d) => d.name === packageName);
          const currentVersion = depInstance?.version || 'unknown';
          const key = `${packageName}@${currentVersion}-${osvId}`;
          vulnerabilityMap.set(key, {
            packageName,
            currentVersion,
            recommendedVersion: fixedVer,
            severity: OSVService.mapOSVSeverity(osvVuln),
            title: osvVuln.summary || 'Vulnerability detected',
            description: osvVuln.details || osvVuln.summary || 'No details available',
            cve: [osvId],
            osvId,
            recommendation: fixedVer ? `Update ${packageName} to ${fixedVer}` : undefined,
          });
        }
      });
    });

    // Step 3: Strictly validate recommended upgrade versions and separate eligibility from execution status
    const vulnerabilities = [];
    for (const vuln of vulnerabilityMap.values()) {
      // If multiple instances of the same package exist in dependencies, pick the matching version instance
      const matchingDeps = dependencies.filter((d) => d.name === vuln.packageName);
      let dependency = matchingDeps[0];
      if (matchingDeps.length > 1) {
        const inRangeDep = matchingDeps.find(
          (d) => vuln.vulnerableRange && VersionValidator.isVersionInVulnerableRange(d.version, vuln.vulnerableRange)
        );
        if (inRangeDep) {
          dependency = inRangeDep;
        }
      }

      const currentVersion = dependency?.version || vuln.currentVersion || 'unknown';
      let recommendedVersion = vuln.recommendedVersion;
      let hasFixAvailable = false;
      const patchAvailable = Boolean(recommendedVersion && recommendedVersion !== 'none');
      let fixEligibility: 'auto_fixable' | 'breaking_change' | 'manual_review_required' | 'no_patch' = 'no_patch';
      let fixType: 'update' | 'patch' | 'replace' | 'none' | 'manual_review' = 'none';

      if (recommendedVersion && recommendedVersion !== 'latest') {
        const currentVer = currentVersion;
        const cleanRec = VersionValidator.cleanVersion(recommendedVersion);
        const cleanCur = VersionValidator.cleanVersion(currentVer);

        if (cleanRec && VersionValidator.parseSemver(cleanRec) && cleanCur && VersionValidator.parseSemver(cleanCur)) {
          const recParts = VersionValidator.parseSemver(cleanRec)!;
          const curParts = VersionValidator.parseSemver(cleanCur)!;

          // Must be strictly greater than current version (never an automatic downgrade)
          if (VersionValidator.compareSemver(cleanRec, cleanCur) > 0) {
            // Must be outside the vulnerable range
            const outsideRange = !vuln.vulnerableRange || !VersionValidator.isVersionInVulnerableRange(cleanRec, vuln.vulnerableRange);

            if (outsideRange) {
              const isDirect = vuln.isDirect !== undefined ? vuln.isDirect : (dependency?.isDirect ?? true);

              // Check if major version changed (breaking change) or npm audit flagged major semver jump
              if (recParts.major > curParts.major || vuln.isSemVerMajor) {
                fixEligibility = 'breaking_change';
                fixType = 'manual_review';
                hasFixAvailable = false;
              } else if (!isDirect || vuln.fixViaParent) {
                // Transitive dependency: requires parent update or overrides
                fixEligibility = 'manual_review_required';
                fixType = 'manual_review';
                hasFixAvailable = false;
              } else {
                // Safe, automated in-major semver upgrade on direct dependency
                fixEligibility = 'auto_fixable';
                fixType = 'update';
                hasFixAvailable = true;
                recommendedVersion = cleanRec;
              }
            }
          }
        }
      }

      if (!hasFixAvailable && fixEligibility === 'no_patch') {
        recommendedVersion = undefined;
      }

      const created = await Vulnerability.create({
        scanId,
        packageName: vuln.packageName,
        currentVersion,
        recommendedVersion,
        vulnerableRange: vuln.vulnerableRange || currentVersion,
        isDirect: dependency?.isDirect ?? true,
        cveId: vuln.cve?.[0],
        osvId: vuln.osvId,
        title: vuln.title,
        description: vuln.description,
        severity: vuln.severity,
        cvssScore: vuln.cvssScore,
        cwe: vuln.cwe || [],
        hasFixAvailable,
        patchAvailable,
        fixEligibility,
        fixType,
        references: vuln.url ? [vuln.url] : [],
        status: 'open',
      });

      vulnerabilities.push(created);
    }

    return vulnerabilities;
  }

  public static calculateScanStatistics(vulnerabilities: any[]) {
    return this.calculateStats(vulnerabilities);
  }

  private static calculateStats(vulnerabilities: any[]): {
    total: number;
    critical: number;
    high: number;
    medium: number;
    low: number;
    fixable: number;
  } {
    return {
      total: vulnerabilities.length,
      critical: vulnerabilities.filter((v) => v.severity === 'critical').length,
      high: vulnerabilities.filter((v) => v.severity === 'high').length,
      medium: vulnerabilities.filter((v) => v.severity === 'medium').length,
      low: vulnerabilities.filter((v) => v.severity === 'low').length,
      fixable: vulnerabilities.filter((v) => v.hasFixAvailable).length,
    };
  }
}
