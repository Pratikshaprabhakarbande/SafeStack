import { exec } from 'child_process';
import { promisify } from 'util';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import logger from '../../utils/logger';

const execAsync = promisify(exec);

export interface NpmAuditResult {
  vulnerabilities: Record<string, any>;
  metadata: {
    vulnerabilities: {
      total: number;
      critical: number;
      high: number;
      moderate: number;
      low: number;
    };
  };
}

interface AuditCacheEntry {
  result: NpmAuditResult;
  timestamp: number;
}

export class NpmAuditService {
  // In-memory cache for npm audit results keyed by manifest SHA256
  private static readonly auditCache = new Map<string, AuditCacheEntry>();
  private static readonly CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes

  static clearCache(): void {
    this.auditCache.clear();
  }

  static getCacheSize(): number {
    return this.auditCache.size;
  }

  /**
   * Run npm audit with caching and execution timeout.
   */
  static async runAudit(projectPath: string, options: { bypassCache?: boolean } = {}): Promise<NpmAuditResult | null> {
    const cacheKey = this.computeManifestHash(projectPath);
    if (cacheKey && !options.bypassCache) {
      const cached = this.auditCache.get(cacheKey);
      if (cached && Date.now() - cached.timestamp < this.CACHE_TTL_MS) {
        logger.info('npm audit resolved from manifest cache', { projectPath, cacheKey: cacheKey.substring(0, 12) });
        return cached.result;
      }
    }

    try {
      logger.info('Running npm audit', { projectPath });

      // Run npm audit with JSON output and a 15-second timeout to prevent hanging
      const npmBin = process.platform === 'win32' ? 'npm.cmd' : 'npm';
      const { stdout } = await execAsync(`${npmBin} audit --json`, {
        cwd: projectPath,
        maxBuffer: 10 * 1024 * 1024, // 10MB buffer
        timeout: 15000,
      });

      const result: NpmAuditResult = JSON.parse(stdout);

      if (cacheKey) {
        this.auditCache.set(cacheKey, { result, timestamp: Date.now() });
      }

      logger.info('npm audit completed', {
        projectPath,
        totalVulnerabilities: result.metadata?.vulnerabilities?.total || 0,
      });

      return result;
    } catch (error: any) {
      // npm audit returns non-zero exit code when vulnerabilities are found
      if (error.stdout) {
        try {
          const result: NpmAuditResult = JSON.parse(error.stdout);
          if (cacheKey) {
            this.auditCache.set(cacheKey, { result, timestamp: Date.now() });
          }
          logger.info('npm audit completed with vulnerabilities', {
            projectPath,
            totalVulnerabilities: result.metadata?.vulnerabilities?.total || 0,
          });
          return result;
        } catch (parseError) {
          logger.error('Failed to parse npm audit output', {
            projectPath,
            error: parseError,
          });
        }
      }

      logger.error('npm audit failed or timed out', {
        projectPath,
        error: error.message,
      });
      return null;
    }
  }

  private static computeManifestHash(projectPath: string): string | null {
    try {
      const lockPath = path.join(projectPath, 'package-lock.json');
      const pkgPath = path.join(projectPath, 'package.json');
      let data: Buffer | null = null;
      if (fs.existsSync(lockPath)) {
        data = fs.readFileSync(lockPath);
      } else if (fs.existsSync(pkgPath)) {
        data = fs.readFileSync(pkgPath);
      }
      if (data) {
        return crypto.createHash('sha256').update(data).digest('hex');
      }
    } catch {}
    return null;
  }

  static parseVulnerabilities(auditResult: NpmAuditResult): Array<{
    packageName: string;
    currentVersion: string;
    recommendedVersion?: string;
    vulnerableRange?: string;
    severity: 'critical' | 'high' | 'medium' | 'low';
    title: string;
    description: string;
    recommendation?: string;
    cve?: string[];
    cwe?: string[];
    cvssScore?: number;
    url?: string;
    isSemVerMajor?: boolean;
    fixViaParent?: string;
    isDirect?: boolean;
  }> {
    const vulnerabilities: any[] = [];

    if (!auditResult.vulnerabilities) {
      return vulnerabilities;
    }

    Object.entries(auditResult.vulnerabilities).forEach(([packageName, vulnData]: [string, any]) => {
      let recommendedVersion: string | undefined;
      let isSemVerMajor = false;
      let fixViaParent: string | undefined;

      if (typeof vulnData.fixAvailable === 'object' && vulnData.fixAvailable !== null) {
        isSemVerMajor = Boolean(vulnData.fixAvailable.isSemVerMajor);
        if (!vulnData.fixAvailable.name || vulnData.fixAvailable.name === packageName) {
          recommendedVersion = vulnData.fixAvailable.version;
        } else {
          // npm audit recommends updating a parent package rather than this transitive package directly
          fixViaParent = `${vulnData.fixAvailable.name}@${vulnData.fixAvailable.version}`;
        }
      } else if (vulnData.fixAvailable === true) {
        recommendedVersion = undefined; // Will be resolved during aggregation or semver check
      }

      if (vulnData.via && Array.isArray(vulnData.via)) {
        vulnData.via.forEach((via: any) => {
          if (typeof via === 'object' && via.title) {
            // If recommendedVersion is still empty, check if range has fixed upper bound (e.g. "<4.17.21" -> "4.17.21")
            let derivedFixed = recommendedVersion;
            if (!derivedFixed && via.range) {
              const match = via.range.match(/<(=)?\s*([0-9]+\.[0-9]+\.[0-9]+(-[a-zA-Z0-9.]+)?)/);
              if (match && match[2]) {
                derivedFixed = match[2];
              }
            }

            const cveList: string[] = [];
            if (via.cve) {
              if (Array.isArray(via.cve)) cveList.push(...via.cve);
              else cveList.push(via.cve);
            }
            if (via.url && via.url.includes('GHSA-')) {
              const ghsaMatch = via.url.match(/GHSA-[a-zA-Z0-9-]+/);
              if (ghsaMatch && !cveList.includes(ghsaMatch[0])) {
                cveList.push(ghsaMatch[0]);
              }
            }

            vulnerabilities.push({
              packageName,
              currentVersion: vulnData.range || 'unknown',
              recommendedVersion: derivedFixed,
              vulnerableRange: via.range || vulnData.range,
              severity: this.mapSeverity(via.severity),
              title: via.title,
              description: via.url || via.title,
              recommendation: derivedFixed
                ? `Update ${packageName} to ${derivedFixed}`
                : vulnData.fixAvailable ? 'Update available' : 'No automated fix available',
              cve: cveList,
              cwe: Array.isArray(via.cwe) ? via.cwe : [],
              cvssScore: via.cvss?.score ? Number(via.cvss.score) : undefined,
              url: via.url,
              isSemVerMajor,
              fixViaParent,
              isDirect: typeof vulnData.isDirect === 'boolean' ? vulnData.isDirect : undefined,
            });
          }
        });
      }
    });

    return vulnerabilities;
  }

  private static mapSeverity(severity: string): 'critical' | 'high' | 'medium' | 'low' {
    const normalizedSeverity = severity.toLowerCase();
    if (normalizedSeverity === 'critical') return 'critical';
    if (normalizedSeverity === 'high') return 'high';
    if (normalizedSeverity === 'moderate') return 'medium';
    return 'low';
  }
}
