import axios, { AxiosRequestConfig } from 'axios';
import logger from '../../utils/logger';

interface OSVQuery {
  package: {
    name: string;
    ecosystem: string;
  };
  version?: string;
}

export interface OSVVulnerability {
  id: string;
  summary?: string;
  details?: string;
  severity?: Array<{
    type: string;
    score: string;
  }>;
  references?: Array<{
    type: string;
    url: string;
  }>;
  affected?: any[];
  database_specific?: any;
  ecosystem_specific?: any;
}

interface CacheEntry {
  vulns: OSVVulnerability[];
  timestamp: number;
}

export class OSVService {
  private static readonly OSV_API_URL = 'https://api.osv.dev/v1';

  // In-memory advisory cache with 1-hour TTL
  private static readonly cache = new Map<string, CacheEntry>();
  private static readonly CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour

  /**
   * Clear the in-memory OSV cache (useful for testing or cache invalidation).
   */
  static clearCache(): void {
    this.cache.clear();
  }

  /**
   * Get current cache size (count of cached package-versions).
   */
  static getCacheSize(): number {
    return this.cache.size;
  }

  /**
   * Query full rich vulnerability details for a single package with cache support.
   */
  static async queryVulnerability(packageName: string, version?: string): Promise<OSVVulnerability[]> {
    const cleanVer = version && version !== 'unknown' && version !== 'latest' ? version : undefined;
    const cacheKey = `${packageName}@${cleanVer || 'any'}`;

    const cached = this.cache.get(cacheKey);
    // If cached with full details (or confirmed clean), return immediately
    if (cached && Date.now() - cached.timestamp < this.CACHE_TTL_MS) {
      return cached.vulns;
    }

    try {
      const query: OSVQuery = {
        package: {
          name: packageName,
          ecosystem: 'npm',
        },
      };

      if (cleanVer) {
        query.version = cleanVer;
      }

      const response = await this.postWithRetry(
        `${this.OSV_API_URL}/query`,
        query,
        { timeout: 6000 },
        1
      );

      const vulnerabilities: OSVVulnerability[] = response?.data?.vulns || [];

      // Cache the full detailed result
      this.cache.set(cacheKey, {
        vulns: vulnerabilities,
        timestamp: Date.now(),
      });

      logger.info('OSV query completed', {
        packageName,
        version: cleanVer,
        vulnerabilityCount: vulnerabilities.length,
      });

      return vulnerabilities;
    } catch (error: any) {
      logger.error('OSV query failed', {
        packageName,
        version: cleanVer,
        error: error.message,
      });
      return [];
    }
  }

  /**
   * High-performance two-tier batch query for multiple dependencies:
   * Tier 1: Deduplicates packages and checks in-memory cache for instant 0ms hits.
   * Tier 2: Queries uncached packages via official OSV /v1/querybatch in chunks of 250 (1 HTTP request).
   * Tier 3: For the small subset of packages confirmed vulnerable by batch screening, concurrently
   *         fetches full advisory payloads (affected ranges, fixed versions, CVSS score) and caches them.
   */
  static async batchQuery(
    packages: Array<{ name: string; version: string }>,
    options: { bypassCache?: boolean } = {}
  ): Promise<Map<string, OSVVulnerability[]>> {
    const results = new Map<string, OSVVulnerability[]>();

    if (!packages || packages.length === 0) {
      return results;
    }

    // Step 1: Deduplicate packages by name + clean version
    const packageMap = new Map<string, { name: string; version?: string }>();
    for (const pkg of packages) {
      if (!pkg.name || typeof pkg.name !== 'string') continue;
      const cleanVer = pkg.version && pkg.version !== 'unknown' && pkg.version !== 'latest' ? pkg.version : undefined;
      const key = `${pkg.name}@${cleanVer || 'any'}`;
      if (!packageMap.has(key)) {
        packageMap.set(key, { name: pkg.name, version: cleanVer });
      }
    }

    const uniquePackages = Array.from(packageMap.values());
    const uncachedPackages: Array<{ name: string; version?: string; key: string }> = [];

    // Step 2: Check in-memory cache
    const now = Date.now();
    for (const pkg of uniquePackages) {
      const key = `${pkg.name}@${pkg.version || 'any'}`;
      const cached = !options.bypassCache ? this.cache.get(key) : undefined;
      if (cached && now - cached.timestamp < this.CACHE_TTL_MS) {
        if (cached.vulns.length > 0) {
          const existing = results.get(pkg.name) || [];
          results.set(pkg.name, [...existing, ...cached.vulns]);
        }
      } else {
        uncachedPackages.push({ name: pkg.name, version: pkg.version, key });
      }
    }

    // If all packages were in cache, return immediately (0ms)
    if (uncachedPackages.length === 0) {
      logger.info('OSV batch query: all packages resolved from advisory cache', {
        total: uniquePackages.length,
      });
      return results;
    }

    // Step 3: Query OSV using /v1/querybatch in chunks of up to 250 packages
    const CHUNK_SIZE = 250;
    const vulnerablePackagesToHydrate: Array<{ name: string; version?: string; key: string }> = [];

    for (let i = 0; i < uncachedPackages.length; i += CHUNK_SIZE) {
      const chunk = uncachedPackages.slice(i, i + CHUNK_SIZE);
      const queries = chunk.map((pkg) => ({
        package: {
          name: pkg.name,
          ecosystem: 'npm',
        },
        ...(pkg.version ? { version: pkg.version } : {}),
      }));

      try {
        const response = await this.postWithRetry(
          `${this.OSV_API_URL}/querybatch`,
          { queries },
          { timeout: 8000 },
          1 // 1 retry with backoff
        );

        if (response?.data?.results && Array.isArray(response.data.results)) {
          response.data.results.forEach((item: any, idx: number) => {
            const pkg = chunk[idx];
            if (!pkg) return;
            const vulnsSummary: any[] = item.vulns || [];

            if (vulnsSummary.length === 0) {
              // Clean package confirmed: cache empty array so it is never re-queried
              this.cache.set(pkg.key, { vulns: [], timestamp: Date.now() });
            } else {
              // Package has vulnerabilities: queue for detail hydration
              vulnerablePackagesToHydrate.push(pkg);
            }
          });
        }
      } catch (batchError: any) {
        logger.warn('OSV querybatch request failed, falling back to individual queries', {
          chunkSize: chunk.length,
          error: batchError.message,
        });

        // Fallback to bounded individual queries
        await this.fallbackIndividualQueries(chunk, results);
      }
    }

    // Step 4: Hydrate full vulnerability details only for the vulnerable packages
    if (vulnerablePackagesToHydrate.length > 0) {
      const CONCURRENCY = 6;
      for (let i = 0; i < vulnerablePackagesToHydrate.length; i += CONCURRENCY) {
        const batch = vulnerablePackagesToHydrate.slice(i, i + CONCURRENCY);
        await Promise.all(
          batch.map(async (pkg) => {
            try {
              const fullVulns = await this.queryVulnerability(pkg.name, pkg.version);
              if (fullVulns.length > 0) {
                const existing = results.get(pkg.name) || [];
                results.set(pkg.name, [...existing, ...fullVulns]);
              }
            } catch {
              // Keep resilient
            }
          })
        );
      }
    }

    return results;
  }

  /**
   * Fallback: query individual packages with limited concurrency (concurrency = 8, timeout = 3000ms).
   */
  private static async fallbackIndividualQueries(
    packages: Array<{ name: string; version?: string; key: string }>,
    results: Map<string, OSVVulnerability[]>
  ): Promise<void> {
    const CONCURRENCY = 8;
    for (let i = 0; i < packages.length; i += CONCURRENCY) {
      const batch = packages.slice(i, i + CONCURRENCY);
      await Promise.all(
        batch.map(async (pkg) => {
          try {
            const vulns = await this.queryVulnerability(pkg.name, pkg.version);
            if (vulns.length > 0) {
              const existing = results.get(pkg.name) || [];
              results.set(pkg.name, [...existing, ...vulns]);
            }
          } catch {
            // Silently continue for resilience; partial findings preserved
          }
        })
      );
    }
  }

  /**
   * Helper: POST request with exponential backoff retry.
   */
  private static async postWithRetry(
    url: string,
    data: any,
    options: AxiosRequestConfig,
    retries = 1
  ): Promise<any> {
    let lastError: any;
    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        return await axios.post(url, data, options);
      } catch (err: any) {
        lastError = err;
        if (attempt < retries) {
          await new Promise((resolve) => setTimeout(resolve, 500));
        }
      }
    }
    throw lastError;
  }

  static extractCVSSScore(vulnerability: OSVVulnerability): number | undefined {
    if (!vulnerability.severity) return undefined;

    for (const sev of vulnerability.severity) {
      if (sev.type === 'CVSS_V3') {
        const numeric = parseFloat(sev.score);
        if (!isNaN(numeric) && /^\d+(\.\d+)?$/.test(sev.score.trim())) {
          return numeric;
        }
        if (sev.score.startsWith('CVSS:3.')) {
          // Estimate severity tier from base impact/exploitability metrics when vector string lacks precomputed numeric score
          if (sev.score.includes('C:H/I:H/A:H') && sev.score.includes('AV:N')) return 9.0;
          if (sev.score.includes('C:H') || sev.score.includes('I:H') || sev.score.includes('A:H')) return 7.5;
          return 5.0;
        }
      }
    }

    return undefined;
  }

  static mapOSVSeverity(vulnerability: OSVVulnerability): 'critical' | 'high' | 'medium' | 'low' {
    // 1. Prefer authoritative database_specific.severity if provided (GitHub Advisory / OSV standard)
    const dbSev = vulnerability?.database_specific?.severity?.toString().toLowerCase();
    if (dbSev === 'critical') return 'critical';
    if (dbSev === 'high') return 'high';
    if (dbSev === 'moderate' || dbSev === 'medium') return 'medium';
    if (dbSev === 'low') return 'low';

    // 2. Fallback to CVSS score
    const score = this.extractCVSSScore(vulnerability);

    if (score !== undefined) {
      if (score >= 9.0) return 'critical';
      if (score >= 7.0) return 'high';
      if (score >= 4.0) return 'medium';
      return 'low';
    }

    // 3. Fallback to summary/details keywords
    const text = `${vulnerability.summary || ''} ${vulnerability.details || ''}`.toLowerCase();
    if (text.includes('critical') || text.includes('remote code execution')) return 'critical';
    if (text.includes('high') || text.includes('sql injection')) return 'high';
    if (text.includes('medium') || text.includes('moderate')) return 'medium';
    return 'low';
  }

  static extractFixedVersion(vulnerability: any, currentVersion?: string): string | undefined {
    if (!vulnerability?.affected || !Array.isArray(vulnerability.affected)) return undefined;
    const candidates: string[] = [];

    for (const affected of vulnerability.affected) {
      if (affected.ranges && Array.isArray(affected.ranges)) {
        for (const range of affected.ranges) {
          if (range.events && Array.isArray(range.events)) {
            for (const event of range.events) {
              if (event.fixed) candidates.push(event.fixed);
            }
          }
        }
      }
    }

    if (candidates.length === 0) return undefined;
    if (!currentVersion || currentVersion === 'unknown' || candidates.length === 1) {
      return candidates[0];
    }

    // Select a fixed version compatible with currentVersion (never a lower major/version branch when a valid upgrade exists)
    const cleanCur = currentVersion.replace(/^[^\d]*/, '');
    const curParts = cleanCur.split('.').map((n) => parseInt(n, 10));
    const curMajor = !isNaN(curParts[0]) ? curParts[0] : null;

    const parseVer = (v: string) => {
      const m = v.replace(/^[^\d]*/, '').match(/^(\d+)\.(\d+)\.(\d+)/);
      return m ? [parseInt(m[1], 10), parseInt(m[2], 10), parseInt(m[3], 10)] : null;
    };
    const cmp = (a: number[], b: number[]) =>
      a[0] !== b[0] ? a[0] - b[0] : a[1] !== b[1] ? a[1] - b[1] : a[2] - b[2];

    const curVec = parseVer(cleanCur);
    if (!curVec) return candidates[0];

    const upgrades = candidates
      .map((c) => ({ raw: c, vec: parseVer(c) }))
      .filter((x): x is { raw: string; vec: number[] } => !!x.vec && cmp(x.vec, curVec) > 0)
      .sort((a, b) => cmp(a.vec, b.vec));

    if (upgrades.length === 0) return candidates[0];

    // Prefer same-major upgrade if available, otherwise lowest valid upgrade
    const sameMajor = curMajor !== null ? upgrades.find((u) => u.vec[0] === curMajor) : undefined;
    return sameMajor ? sameMajor.raw : upgrades[0].raw;
  }
}
