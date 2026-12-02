/**
 * SAFESTACK PHASE 5 VERIFICATION SUITE
 * Dual-Layer Educational AI Explanations (Technical + Simple Human-Readable)
 *
 * Verifies:
 * 1. Deterministic fallback produces structured dual-layer explanation with explicit source attribution
 * 2. Live Gemini AI (mocked) returns dual-layer JSON with explicit Gemini AI attribution
 * 3. Never fabricates patched versions when none exist
 * 4. Concise 1-2 sentence technical & simple summaries + full expandable details
 * 5. Tailored remediation steps across auto_fixable, breaking_change, manual_review_required, no_patch
 */

import assert from 'assert';
import { GeminiService } from '../src/services/ai/geminiService';

async function runPhase5Verification() {
  console.log('======================================================================');
  console.log('   SAFESTACK PHASE 5: DUAL-LAYER AI EXPLANATION VERIFICATION         ');
  console.log('======================================================================\n');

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
  // TEST 1: Deterministic Fallback Structured Dual-Layer Output & Attribution
  // --------------------------------------------------------------------------
  await test('REQ-2, 3 & 4: Deterministic fallback returns dual-layer summaries and explicit source attribution', async () => {
    GeminiService.setGenAIForTesting(null, false);

    const res = await GeminiService.generateStructuredExplanation({
      packageName: 'lodash',
      currentVersion: '4.17.20',
      recommendedVersion: '4.17.21',
      title: 'Prototype Pollution in lodash',
      description: 'Versions of lodash prior to 4.17.21 are vulnerable to Prototype Pollution via zipObjectDeep.',
      severity: 'high',
      cveId: 'CVE-2020-8203',
      osvId: 'GHSA-35jh-r3h4-6jhm',
      cwe: ['CWE-1321'],
      cvssScore: 7.4,
      hasFixAvailable: true,
      fixEligibility: 'auto_fixable',
      executionStatus: 'open',
      isDirect: true,
    });

    assert.strictEqual(res.source, 'deterministic_fallback');
    assert.ok(res.markdown.includes('Deterministic Security Analysis'));
    assert.ok(res.technicalSummary.includes('lodash@4.17.20'));
    assert.ok(res.technicalSummary.includes('CWE-1321'));
    assert.ok(res.simpleSummary.includes('4.17.21'));
    assert.ok(res.whatWentWrong.length > 20);
    assert.ok(res.whyDangerous.length > 20);
    assert.strictEqual(res.affectedPackage, 'lodash');
    assert.strictEqual(res.installedVersion, '4.17.20');
    assert.strictEqual(res.patchedVersion, '4.17.21');
    assert.ok(res.remediationSteps.length >= 3);
    assert.strictEqual(res.fixEligibility, 'Automated Safe Fix Eligible');
    assert.strictEqual(res.executionStatus, 'Open (Not Yet Remediated)');

    // Conciseness check: each summary stays within 1-2 sentences (< 420 chars)
    assert.ok(res.technicalSummary.length < 420, 'Technical summary should remain concise');
    assert.ok(res.simpleSummary.length < 420, 'Simple summary should remain concise');
  });

  // --------------------------------------------------------------------------
  // TEST 2: Never Fabricates Patched Version When Upstream Patch Is Missing
  // --------------------------------------------------------------------------
  await test('REQ-2 & 4: Missing patched version never fabricates a version string', async () => {
    GeminiService.setGenAIForTesting(null, false);

    const res = await GeminiService.generateStructuredExplanation({
      packageName: 'vite',
      currentVersion: '6.4.3',
      recommendedVersion: undefined,
      title: 'launch-editor existence check bypass on Windows',
      description: 'Upstream has not published a fixed version yet.',
      severity: 'high',
      hasFixAvailable: false,
      fixEligibility: 'no_patch',
      executionStatus: 'open',
      isDirect: true,
    });

    assert.strictEqual(res.patchedVersion, undefined, 'patchedVersion must be undefined when unpatched');
    assert.ok(!res.markdown.includes('latest safe version'), 'Must not output fabricated "latest safe version" placeholder');
    assert.ok(res.markdown.includes('No verified patch available'), 'Must explicitly state no verified patch is available');
    assert.strictEqual(res.fixEligibility, 'No Upstream Patch Available');
  });

  // --------------------------------------------------------------------------
  // TEST 3: Live Gemini AI Structured Parsing & Attribution (Mocked)
  // --------------------------------------------------------------------------
  await test('REQ-2 & 4: Mocked Gemini AI populates dual-layer fields with explicit Gemini source', async () => {
    const mockJson = JSON.stringify({
      technicalSummary: 'axios@0.21.1 leaks Authorization headers across cross-origin HTTP redirects (CWE-200).',
      simpleSummary: 'If the server follows a redirect to another website, your secret login headers could accidentally be sent along.',
      whatWentWrong: 'Redirect handling preserved sensitive request headers when changing origins.',
      whyDangerous: 'External redirect targets can capture bearer tokens or session credentials.',
      remediationSteps: [
        'Apply Safe Fix in SafeStack to upgrade axios to 0.21.2.',
        'Verify integration tests pass in isolated Docker execution.',
        'Review and approve the generated Pull Request.',
      ],
    });

    const mockGenAI = {
      getGenerativeModel: () => ({
        generateContent: async () => ({
          response: {
            text: () => mockJson,
          },
        }),
      }),
    };

    GeminiService.setGenAIForTesting(mockGenAI, true);

    const res = await GeminiService.generateStructuredExplanation({
      packageName: 'axios',
      currentVersion: '0.21.1',
      recommendedVersion: '0.21.2',
      title: 'Exposure of Sensitive Information to an Unauthorized Actor in axios',
      description: 'Cross-origin redirect header leakage.',
      severity: 'high',
      hasFixAvailable: true,
      fixEligibility: 'auto_fixable',
      executionStatus: 'open',
      isDirect: true,
    });

    assert.strictEqual(res.source, 'gemini_ai');
    assert.ok(res.sourceLabel.includes('Gemini AI'));
    assert.strictEqual(res.installedVersion, '0.21.1');
    assert.strictEqual(res.patchedVersion, '0.21.2');
    assert.ok(res.technicalSummary.includes('CWE-200'));
    assert.ok(res.simpleSummary.includes('secret login headers'));
    assert.ok(res.markdown.includes('Generated by Gemini AI'));
  });

  // --------------------------------------------------------------------------
  // TEST 4: Eligibility-Aware Guidance Across Breaking & Transitive Cases
  // --------------------------------------------------------------------------
  await test('REQ-2: Remediation guidance adapts to breaking_change and manual_review_required', async () => {
    GeminiService.setGenAIForTesting(null, false);

    const breaking = await GeminiService.generateStructuredExplanation({
      packageName: 'react-router',
      currentVersion: '6.30.4',
      recommendedVersion: '7.18.0',
      title: 'Arbitrary Constructor Injection in react-router',
      description: 'Vulnerability in hydration handling.',
      severity: 'medium',
      hasFixAvailable: false,
      fixEligibility: 'breaking_change',
      executionStatus: 'open',
      isDirect: false,
    });
    assert.ok(breaking.fixEligibility.includes('Breaking Major Change'));
    assert.ok(breaking.remediationSteps.some((s) => s.includes('breaking API changes')));

    const transitive = await GeminiService.generateStructuredExplanation({
      packageName: 'nanoid',
      currentVersion: '3.3.12',
      recommendedVersion: '3.3.18',
      title: 'Loop vulnerability in nanoid',
      description: 'Infinite loop with negative input.',
      severity: 'high',
      hasFixAvailable: false,
      fixEligibility: 'manual_review_required',
      executionStatus: 'fixed',
      isDirect: false,
    });
    assert.ok(transitive.fixEligibility.includes('Transitive Dependency'));
    assert.strictEqual(transitive.executionStatus, 'Resolved & Verified');
    assert.ok(transitive.remediationSteps.some((s) => s.includes('overrides') || s.includes('parent')));
  });

  console.log('\n======================================================================');
  console.log(`Results: ${passed} passed, ${failed} failed of ${passed + failed} total tests`);
  console.log('======================================================================\n');

  if (failed > 0) process.exit(1);
}

runPhase5Verification().catch((err) => {
  console.error('Phase 5 verification failed unhandled:', err);
  process.exit(1);
});
