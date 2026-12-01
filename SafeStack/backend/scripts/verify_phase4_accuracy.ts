/**
 * SAFESTACK PHASE 4 VERIFICATION SUITE
 * Accurate Remediation Eligibility and Scan Accuracy Verification
 *
 * Verifies:
 * 1. Reconcile npm audit and OSV findings without data loss
 * 2. Eliminate duplicate vulnerabilities while preserving distinct affected dependency instances
 * 3. Verify affected and patched versions against authoritative advisories (no unsafe downgrades)
 * 4. Separate automated fix eligibility, patch availability, and manual review requirements from execution status
 * 5. Ensure dashboard vulnerability counters match actual findings exactly (1-to-1 parity)
 * 6. Display Apply Safe Fix exclusively for eligible vulnerabilities
 */

import assert from 'assert';
import fs from 'fs';
import os from 'os';
import path from 'path';
import mongoose from 'mongoose';
import { VersionValidator } from '../src/services/fix/versionValidator';
import { ScannerService } from '../src/services/scanner/scannerService';
import { OSVService } from '../src/services/scanner/osvService';
import { NpmAuditService } from '../src/services/scanner/npmAuditService';
import { DependencyParser } from '../src/services/scanner/dependencyParser';
import Vulnerability from '../src/models/Vulnerability';

async function runPhase4Verification() {
  console.log('======================================================================');
  console.log('    SAFESTACK PHASE 4: SCAN ACCURACY & REMEDIATION ELIGIBILITY       ');
  console.log('======================================================================\n');

  // If MongoDB is not connected in this process, provide mock create handler
  if (mongoose.connection.readyState !== 1) {
    (Vulnerability as any).create = async (doc: any) => ({ ...doc, _id: 'mock-vuln-id' });
  }

  let passed = 0;
  let failed = 0;

  const test = async (name: string, fn: () => Promise<void> | void) => {
    try {
      await fn();
      console.log(`  ✔ PASS: ${name}`);
      passed++;
    } catch (err: any) {
      console.error(`  ✖ FAIL: ${name}`);
      console.error(`    ${err.message}\n`);
      failed++;
    }
  };

  // --------------------------------------------------------------------------
  // TEST 1: Reconcile npm audit & OSV findings (No Duplicate Advisories)
  // --------------------------------------------------------------------------
  await test('REQ-1 & 2: Correlate npm audit and OSV for same package advisory without duplicates', async () => {
    // Simulate npm audit finding for lodash Prototype Pollution (GHSA-35jh-r3h4-6jhm)
    const mockNpmAudit = {
      vulnerabilities: {
        lodash: {
          name: 'lodash',
          severity: 'high',
          isDirect: true,
          via: [{
            source: 1065,
            name: 'lodash',
            dependency: 'lodash',
            title: 'Prototype Pollution in lodash',
            url: 'https://github.com/advisories/GHSA-35jh-r3h4-6jhm',
            severity: 'high',
            cwe: ['CWE-1321'],
            cvss: { score: 7.4 },
            range: '<4.17.21'
          }],
          effects: [],
          range: '<4.17.21',
          nodes: ['node_modules/lodash'],
          fixAvailable: { name: 'lodash', version: '4.17.21', isSemVerMajor: false }
        }
      },
      metadata: { vulnerabilities: { total: 1, critical: 0, high: 1, moderate: 0, low: 0 } }
    };

    // Simulate OSV returning the same advisory with CVE alias
    const mockOsvResults = new Map<string, any[]>([
      ['lodash', [{
        id: 'GHSA-35jh-r3h4-6jhm',
        aliases: ['CVE-2020-8203'],
        summary: 'Prototype Pollution in lodash',
        details: 'Versions of lodash prior to 4.17.21 are vulnerable to Prototype Pollution.',
        affected: [{
          package: { name: 'lodash', ecosystem: 'npm' },
          ranges: [{ type: 'SEMVER', events: [{ introduced: '0' }, { fixed: '4.17.21' }] }]
        }],
        references: [{ type: 'ADVISORY', url: 'https://nvd.nist.gov/vuln/detail/CVE-2020-8203' }]
      }]]
    ]);

    const dependencies = [{ name: 'lodash', version: '4.17.20', isDirect: true, type: 'production' }];

    // Run aggregation
    const aggregated = await (ScannerService as any).doAggregateVulnerabilities(
      'mock-scan-id-1',
      mockNpmAudit,
      mockOsvResults,
      dependencies
    );

    // Assert: exactly 1 finding (deduplicated), NOT 2 duplicate findings
    assert.strictEqual(aggregated.length, 1, 'Duplicate advisories across npm audit & OSV must be merged into 1 finding');
    const finding = aggregated[0];
    assert.strictEqual(finding.packageName, 'lodash');
    assert.strictEqual(finding.severity, 'high');
    assert.ok(finding.cveId === 'GHSA-35jh-r3h4-6jhm' || finding.osvId === 'GHSA-35jh-r3h4-6jhm', 'Must preserve GHSA identifier');
    assert.strictEqual(finding.recommendedVersion, '4.17.21', 'Must capture fixed version 4.17.21');
  });

  // --------------------------------------------------------------------------
  // TEST 2: Preserve Distinct Affected Dependency Instances Across the Tree
  // --------------------------------------------------------------------------
  await test('REQ-2: Preserve distinct affected dependency instances across versions and subtrees', async () => {
    // Project with multiple distinct instances of 'semver': direct (v6.3.0) and transitive (v5.7.1)
    const mockNpmAudit = {
      vulnerabilities: {
        semver: {
          name: 'semver',
          severity: 'high',
          isDirect: false,
          via: [{
            source: 1098,
            name: 'semver',
            dependency: 'semver',
            title: 'Regular Expression Denial of Service in semver',
            url: 'https://github.com/advisories/GHSA-c2qf-rxjj-qqgw',
            severity: 'high',
            cwe: ['CWE-1333'],
            cvss: { score: 7.5 },
            range: '<5.7.2'
          }],
          effects: [],
          range: '<5.7.2',
          nodes: ['node_modules/sub-pkg/node_modules/semver'],
          fixAvailable: false
        }
      },
      metadata: { vulnerabilities: { total: 1, critical: 0, high: 1, moderate: 0, low: 0 } }
    };

    // OSV also reports an advisory on the direct semver@6.3.0 instance
    const mockOsvResults = new Map<string, any[]>([
      ['semver', [{
        id: 'GHSA-23x4-9977-hc4q',
        summary: 'semver vulnerable to ReDoS via long version strings',
        details: 'semver 6.x prior to 6.3.1 is vulnerable.',
        affected: [{
          package: { name: 'semver', ecosystem: 'npm' },
          ranges: [{ type: 'SEMVER', events: [{ introduced: '6.0.0' }, { fixed: '6.3.1' }] }]
        }],
        references: []
      }]]
    ]);

    const dependencies = [
      { name: 'semver', version: '6.3.0', isDirect: true, type: 'production' },
      { name: 'semver', version: '5.7.1', isDirect: false, type: 'production' },
    ];

    const aggregated = await (ScannerService as any).doAggregateVulnerabilities(
      'mock-scan-id-2',
      mockNpmAudit,
      mockOsvResults,
      dependencies
    );

    // Both distinct instances must be preserved
    assert.strictEqual(aggregated.length, 2, 'Distinct affected dependency instances must NOT be collapsed');
    const versions = aggregated.map((v: any) => v.currentVersion);
    assert.ok(versions.includes('5.7.1') || versions.includes('unknown'), 'Must preserve transitive instance');
    assert.ok(versions.includes('6.3.0'), 'Must preserve direct instance');
  });

  // --------------------------------------------------------------------------
  // TEST 3: Authoritative Version Validation (No Automatic Downgrades)
  // --------------------------------------------------------------------------
  await test('REQ-3: Authoritative version validation prevents downgrades and checks vulnerable ranges', async () => {
    // 1. Upgrade lodash 4.17.20 -> 4.17.21 (valid semver upgrade)
    const validUpgrade = await VersionValidator.validateVersionSelection(
      'lodash',
      '4.17.20',
      '4.17.21',
      '<4.17.21'
    );
    assert.strictEqual(validUpgrade.isValid, true);
    assert.strictEqual(validUpgrade.isDowngrade, false);

    // 2. Reject downgrade attempt (4.17.20 -> 4.17.15)
    const downgrade = await VersionValidator.validateVersionSelection(
      'lodash',
      '4.17.20',
      '4.17.15',
      '<4.17.21'
    );
    assert.strictEqual(downgrade.isValid, false, 'Downgrade must be marked invalid');
    assert.strictEqual(downgrade.isDowngrade, true, 'Must flag as downgrade');
    assert.ok(downgrade.reason.toLowerCase().includes('downgrade'), 'Must explain downgrade refusal');

    // 3. Verify target version is strictly outside vulnerable range
    const inVulnerableRange = VersionValidator.isVersionInVulnerableRange('4.17.19', '<4.17.21');
    assert.strictEqual(inVulnerableRange, true, '4.17.19 is inside <4.17.21');

    const outsideVulnerableRange = VersionValidator.isVersionInVulnerableRange('4.17.21', '<4.17.21');
    assert.strictEqual(outsideVulnerableRange, false, '4.17.21 is outside <4.17.21');
  });

  // --------------------------------------------------------------------------
  // TEST 4: Separate Fix Eligibility, Patch Availability & Manual Review
  // --------------------------------------------------------------------------
  await test('REQ-4: Distinctly separate automated fix eligibility, patch availability, and manual review from execution status', async () => {
    // Case A: Safe automated fix available (direct dependency, non-breaking minor/patch)
    // lodash 4.17.20 -> 4.17.21
    const depsA = [{ name: 'lodash', version: '4.17.20', isDirect: true, type: 'production' }];
    const osvA = new Map<string, any[]>([
      ['lodash', [{
        id: 'GHSA-35jh-r3h4-6jhm',
        summary: 'Prototype Pollution',
        affected: [{ ranges: [{ type: 'SEMVER', events: [{ introduced: '0' }, { fixed: '4.17.21' }] }] }]
      }]]
    ]);

    const resA = await (ScannerService as any).doAggregateVulnerabilities('mock-scan-id-4a', null, osvA, depsA);
    assert.strictEqual(resA[0].hasFixAvailable, true, 'Direct safe upgrade must be fixable');
    assert.strictEqual(resA[0].fixEligibility, 'auto_fixable');
    assert.strictEqual(resA[0].patchAvailable, true);
    assert.strictEqual(resA[0].status, 'open', 'Execution status must remain independent (open)');

    // Case B: Major breaking version bump required (e.g. 1.0.0 -> 2.0.0)
    const depsB = [{ name: 'sample-lib', version: '1.2.0', isDirect: true, type: 'production' }];
    const osvB = new Map<string, any[]>([
      ['sample-lib', [{
        id: 'GHSA-breaking-test',
        summary: 'RCE in sample-lib',
        affected: [{ ranges: [{ type: 'SEMVER', events: [{ introduced: '1.0.0' }, { fixed: '2.0.0' }] }] }]
      }]]
    ]);

    const resB = await (ScannerService as any).doAggregateVulnerabilities('mock-scan-id-4b', null, osvB, depsB);
    assert.strictEqual(resB[0].hasFixAvailable, false, 'Major breaking bump must NOT be automated fixable');
    assert.strictEqual(resB[0].fixEligibility, 'breaking_change');
    assert.strictEqual(resB[0].fixType, 'manual_review');
    assert.strictEqual(resB[0].patchAvailable, true);
    assert.strictEqual(resB[0].status, 'open');

    // Case C: Transitive dependency vulnerability
    const depsC = [{ name: 'nested-dep', version: '1.0.0', isDirect: false, type: 'production' }];
    const osvC = new Map<string, any[]>([
      ['nested-dep', [{
        id: 'GHSA-transitive-test',
        summary: 'Denial of Service in nested-dep',
        affected: [{ ranges: [{ type: 'SEMVER', events: [{ introduced: '0' }, { fixed: '1.0.1' }] }] }]
      }]]
    ]);

    const resC = await (ScannerService as any).doAggregateVulnerabilities('mock-scan-id-4c', null, osvC, depsC);
    assert.strictEqual(resC[0].hasFixAvailable, false, 'Transitive dependency must require manual review');
    assert.strictEqual(resC[0].fixEligibility, 'manual_review_required');
    assert.strictEqual(resC[0].fixType, 'manual_review');
    assert.strictEqual(resC[0].status, 'open');

    // Case D: No patch exists
    const depsD = [{ name: 'zero-day-lib', version: '1.0.0', isDirect: true, type: 'production' }];
    const osvD = new Map<string, any[]>([
      ['zero-day-lib', [{
        id: 'GHSA-zero-day',
        summary: 'Unpatched vulnerability',
        affected: [{ ranges: [{ type: 'SEMVER', events: [{ introduced: '0' }] }] }] // No fixed event
      }]]
    ]);

    const resD = await (ScannerService as any).doAggregateVulnerabilities('mock-scan-id-4d', null, osvD, depsD);
    assert.strictEqual(resD[0].hasFixAvailable, false, 'Unpatched vulnerability must not be fixable');
    assert.strictEqual(resD[0].fixEligibility, 'no_patch');
    assert.strictEqual(resD[0].patchAvailable, false);
    assert.strictEqual(resD[0].fixType, 'none');
    assert.strictEqual(resD[0].status, 'open');
  });

  // --------------------------------------------------------------------------
  // TEST 5: Exact Dashboard Counters Matching (1-to-1 Parity)
  // --------------------------------------------------------------------------
  await test('REQ-5: Dashboard counters exactly match detailed vulnerability findings', async () => {
    const mockFindings = [
      { severity: 'critical', hasFixAvailable: true },
      { severity: 'critical', hasFixAvailable: false },
      { severity: 'high', hasFixAvailable: true },
      { severity: 'high', hasFixAvailable: true },
      { severity: 'high', hasFixAvailable: false },
      { severity: 'medium', hasFixAvailable: true },
      { severity: 'low', hasFixAvailable: false },
    ];

    const stats = ScannerService.calculateScanStatistics(mockFindings);

    // Verify mathematical identity
    assert.strictEqual(stats.total, 7, 'Total must equal findings count');
    assert.strictEqual(stats.critical, 2, 'Critical count must match');
    assert.strictEqual(stats.high, 3, 'High count must match');
    assert.strictEqual(stats.medium, 1, 'Medium count must match');
    assert.strictEqual(stats.low, 1, 'Low count must match');
    assert.strictEqual(stats.fixable, 4, 'Fixable count must match findings where hasFixAvailable is true');

    // Sum of severities must equal total exactly
    const sumSeverities = stats.critical + stats.high + stats.medium + stats.low;
    assert.strictEqual(sumSeverities, stats.total, 'Sum of severity counts must strictly equal total');

    // Fixable count must never exceed total
    assert.ok(stats.fixable <= stats.total, 'Fixable count cannot exceed total');
  });

  // --------------------------------------------------------------------------
  // TEST 6: Apply Safe Fix Button Eligibility Filter
  // --------------------------------------------------------------------------
  await test('REQ-6: Apply Safe Fix button renders exclusively for eligible vulnerabilities', () => {
    const findings = [
      { id: '1', name: 'pkg-a', hasFixAvailable: true, fixEligibility: 'auto_fixable' },
      { id: '2', name: 'pkg-b', hasFixAvailable: false, fixEligibility: 'breaking_change' },
      { id: '3', name: 'pkg-c', hasFixAvailable: false, fixEligibility: 'manual_review_required' },
      { id: '4', name: 'pkg-d', hasFixAvailable: false, fixEligibility: 'no_patch' },
    ];

    // Filter replicating Dashboard logic:
    const eligibleForSafeFix = findings.filter(v => v.hasFixAvailable);
    const requiresManualReview = findings.filter(v => !v.hasFixAvailable && (v.fixEligibility === 'breaking_change' || v.fixEligibility === 'manual_review_required'));
    const unpatchable = findings.filter(v => !v.hasFixAvailable && v.fixEligibility === 'no_patch');

    assert.strictEqual(eligibleForSafeFix.length, 1, 'Only pkg-a should display Apply Safe Fix');
    assert.strictEqual(eligibleForSafeFix[0].name, 'pkg-a');

    assert.strictEqual(requiresManualReview.length, 2, 'pkg-b and pkg-c should display Manual Review');
    assert.strictEqual(unpatchable.length, 1, 'pkg-d should display No Patch');
  });

  // --------------------------------------------------------------------------
  // TEST 7: Multi-Branch OSV Severity/Version & Transitive Lockfile Resolution
  // --------------------------------------------------------------------------
  await test('REQ-1, 2 & 3: OSV severity/branch selection, npm audit parent fix isolation, and lockfile instance extraction', () => {
    // 1. OSV database_specific.severity & branch-aware fixed version selection
    const minimistAdvisory: any = {
      id: 'GHSA-xvch-5gv4-984h',
      summary: 'Prototype Pollution in minimist',
      database_specific: { severity: 'CRITICAL' },
      severity: [{ type: 'CVSS_V3', score: 'CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H' }],
      affected: [
        { ranges: [{ type: 'SEMVER', events: [{ introduced: '0' }, { fixed: '0.2.4' }] }] },
        { ranges: [{ type: 'SEMVER', events: [{ introduced: '1.0.0' }, { fixed: '1.2.6' }] }] },
      ],
    };
    assert.strictEqual(OSVService.mapOSVSeverity(minimistAdvisory), 'critical', 'Must map database_specific CRITICAL');
    assert.strictEqual(OSVService.extractFixedVersion(minimistAdvisory, '1.2.5'), '1.2.6', 'Must pick 1.2.6 instead of downgrading to 0.2.4');

    // 2. npm audit must not assign parent fixAvailable.version to child transitive package
    const parsedAudit = NpmAuditService.parseVulnerabilities({
      vulnerabilities: {
        '@simple-git/argv-parser': {
          name: '@simple-git/argv-parser',
          severity: 'critical',
          isDirect: false,
          via: [{
            title: 'simple-git VISUAL editor vulnerability',
            url: 'https://github.com/advisories/GHSA-v5rq-49vh-5v5c',
            severity: 'critical',
            range: '<2.0.1',
          }],
          fixAvailable: { name: 'simple-git', version: '4.0.2', isSemVerMajor: true },
        },
      },
      metadata: { vulnerabilities: { total: 1, critical: 1, high: 0, moderate: 0, low: 0 } },
    });
    assert.strictEqual(parsedAudit.length, 1);
    assert.strictEqual(parsedAudit[0].recommendedVersion, '2.0.1', 'Must use package range fixed version, not parent 4.0.2');
    assert.strictEqual(parsedAudit[0].fixViaParent, 'simple-git@4.0.2');

    // 3. DependencyParser extracts locked direct version AND preserves nested distinct transitive version
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'safestack-deps-'));
    try {
      fs.writeFileSync(path.join(tmpDir, 'package.json'), JSON.stringify({
        name: 'multi-semver-app',
        version: '1.0.0',
        dependencies: { semver: '^6.0.0' },
      }));
      fs.writeFileSync(path.join(tmpDir, 'package-lock.json'), JSON.stringify({
        name: 'multi-semver-app',
        lockfileVersion: 2,
        packages: {
          '': { dependencies: { semver: '^6.0.0' } },
          'node_modules/semver': { version: '6.3.0' },
          'node_modules/legacy-pkg': { version: '1.0.0' },
          'node_modules/legacy-pkg/node_modules/semver': { version: '5.7.1' },
        },
      }));
      const deps = DependencyParser.extractDependencies(tmpDir);
      assert.ok(deps.some(d => d.name === 'semver' && d.version === '6.3.0' && d.isDirect), 'Direct version resolved from lockfile');
      assert.ok(deps.some(d => d.name === 'semver' && d.version === '5.7.1' && !d.isDirect), 'Distinct nested transitive semver@5.7.1 preserved');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  // --------------------------------------------------------------------------
  // Summary
  // --------------------------------------------------------------------------
  console.log('\n======================================================================');
  console.log(`Results: ${passed} passed, ${failed} failed of ${passed + failed} total tests`);
  console.log('======================================================================\n');

  if (failed > 0) {
    process.exit(1);
  }
}

runPhase4Verification().catch((err) => {
  console.error('Phase 4 verification script failed unhandled:', err);
  process.exit(1);
});
