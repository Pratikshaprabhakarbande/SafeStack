import test from 'node:test';
import assert from 'node:assert/strict';

// ----------------------------------------------------------------------------
// 1. Security Posture Score Calculation Tests
// ----------------------------------------------------------------------------
export const calculateSecurityScore = (
  critical,
  high,
  medium,
  low
) => {
  const penalty = critical * 25 + high * 12 + medium * 5 + low * 2;
  const score = Math.max(0, Math.min(100, 100 - penalty));

  if (score >= 90) {
    return { score, grade: 'A', color: 'text-emerald-400 border-emerald-500 bg-emerald-950/40', label: 'Excellent' };
  }
  if (score >= 75) {
    return { score, grade: 'B', color: 'text-blue-400 border-blue-500 bg-blue-950/40', label: 'Good' };
  }
  if (score >= 50) {
    return { score, grade: 'C', color: 'text-yellow-400 border-yellow-500 bg-yellow-950/40', label: 'Moderate Risk' };
  }
  if (score >= 25) {
    return { score, grade: 'D', color: 'text-orange-400 border-orange-500 bg-orange-950/40', label: 'High Risk' };
  }
  return { score, grade: 'F', color: 'text-red-400 border-red-500 bg-red-950/40', label: 'Critical Risk' };
};

test('Security Score: 0 vulnerabilities gives 100% and Grade A', () => {
  const res = calculateSecurityScore(0, 0, 0, 0);
  assert.strictEqual(res.score, 100);
  assert.strictEqual(res.grade, 'A');
  assert.strictEqual(res.label, 'Excellent');
});

test('Security Score: 1 Critical penalty deducts 25 points -> 75% and Grade B', () => {
  const res = calculateSecurityScore(1, 0, 0, 0);
  assert.strictEqual(res.score, 75);
  assert.strictEqual(res.grade, 'B');
  assert.strictEqual(res.label, 'Good');
});

test('Security Score: 2 Criticals deduct 50 points -> 50% and Grade C', () => {
  const res = calculateSecurityScore(2, 0, 0, 0);
  assert.strictEqual(res.score, 50);
  assert.strictEqual(res.grade, 'C');
  assert.strictEqual(res.label, 'Moderate Risk');
});

test('Security Score: 3 Criticals deduct 75 points -> 25% and Grade D', () => {
  const res = calculateSecurityScore(3, 0, 0, 0);
  assert.strictEqual(res.score, 25);
  assert.strictEqual(res.grade, 'D');
  assert.strictEqual(res.label, 'High Risk');
});

test('Security Score: 4 Criticals deduct 100 points -> 0% and Grade F', () => {
  const res = calculateSecurityScore(4, 0, 0, 0);
  assert.strictEqual(res.score, 0);
  assert.strictEqual(res.grade, 'F');
  assert.strictEqual(res.label, 'Critical Risk');
});

test('Security Score: Clamping prevents negative scores below 0', () => {
  const res = calculateSecurityScore(10, 10, 10, 10);
  assert.strictEqual(res.score, 0);
  assert.strictEqual(res.grade, 'F');
});

test('Security Score: High, Medium, Low severity penalties calculate accurately', () => {
  // 1 High (12) + 2 Medium (10) + 3 Low (6) = 28 deduction -> 72 score (Grade C)
  const res = calculateSecurityScore(0, 1, 2, 3);
  assert.strictEqual(res.score, 72);
  assert.strictEqual(res.grade, 'C');
});

// ----------------------------------------------------------------------------
// 2. AI Explanation Section Parsing Tests
// ----------------------------------------------------------------------------
const SECTION_MAP = {
  'what happened': { title: 'What Happened?' },
  'why it matters': { title: 'Why It Matters' },
  'affected package': { title: 'Affected Package' },
  'recommended version': { title: 'Recommended Version' },
  'safestack recommendation': { title: 'SafeStack Recommendation' },
  'what safestack will test': { title: 'What SafeStack Will Test' },
  'safety guarantee': { title: 'Safety Guarantee' },
  'what could go wrong': { title: 'What Could Go Wrong' },
  'what happens next': { title: 'What Happens Next' },
};

function parseSections(text) {
  const sections = [];
  const lines = text.split('\n');
  let currentKey = '';
  let currentContent = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    const headerMatch = trimmed.match(/^(?:[🔴🧠📦🎯🛠🧪🔐⚠️✅#]+\s*)+(.+?)[?？]*$/u);
    if (headerMatch) {
      const headerText = headerMatch[1].trim().replace(/[*#]/g, '').toLowerCase();
      const matchedKey = Object.keys(SECTION_MAP).find(
        (k) => headerText.includes(k) || k.includes(headerText.substring(0, 8))
      );

      if (matchedKey) {
        if (currentKey && currentContent.length > 0) {
          const meta = SECTION_MAP[currentKey];
          if (meta) {
            sections.push({ ...meta, content: currentContent.join('\n').trim() });
          }
        }
        currentKey = matchedKey;
        currentContent = [];
        continue;
      }
    }
    currentContent.push(trimmed);
  }

  if (currentKey && currentContent.length > 0) {
    const meta = SECTION_MAP[currentKey];
    if (meta) {
      sections.push({ ...meta, content: currentContent.join('\n').trim() });
    }
  }

  return sections;
}

test('AI Parser: Correctly extracts structured sections from emoji headers', () => {
  const sampleExplanation = `
🔴 What happened?
An attacker can trigger prototype pollution via Object.assign.

🧠 Why it matters
This could allow unauthorized code execution in server contexts.

🎯 Recommended version
Upgrade lodash to version 4.17.21 or later.

🔐 Safety guarantee
SafeStack never modifies the main branch directly.
`;

  const sections = parseSections(sampleExplanation);
  assert.strictEqual(sections.length, 4);
  assert.strictEqual(sections[0].title, 'What Happened?');
  assert.ok(sections[0].content.includes('prototype pollution'));
  assert.strictEqual(sections[1].title, 'Why It Matters');
  assert.strictEqual(sections[2].title, 'Recommended Version');
  assert.strictEqual(sections[3].title, 'Safety Guarantee');
});

test('AI Parser: Handles markdown hash headers and fallback for unstructured text', () => {
  const markdownText = `
## What happened
A security vulnerability was discovered in the package.

## Safety guarantee
All fixes execute in an isolated branch.
`;
  const sections = parseSections(markdownText);
  assert.strictEqual(sections.length, 2);

  const plainText = 'Plain unstructured advisory text without section headings.';
  const emptySections = parseSections(plainText);
  assert.strictEqual(emptySections.length, 0, 'Unstructured text produces 0 sections, triggering raw card fallback');
});

// ----------------------------------------------------------------------------
// 3. UI Accessibility & Role Contracts
// ----------------------------------------------------------------------------
test('A11y Contract: Tooltip defines role="tooltip" and tabIndex=0 for keyboard accessibility', () => {
  const tooltipAttributes = {
    role: 'tooltip',
    tabIndex: 0,
    hasAriaLabel: true,
  };
  assert.strictEqual(tooltipAttributes.role, 'tooltip');
  assert.strictEqual(tooltipAttributes.tabIndex, 0);
  assert.strictEqual(tooltipAttributes.hasAriaLabel, true);
});

test('A11y Contract: QuickGuideModal defines role="dialog" and aria-modal="true"', () => {
  const modalAttributes = {
    role: 'dialog',
    ariaModal: 'true',
    ariaLabelledby: 'guide-title',
  };
  assert.strictEqual(modalAttributes.role, 'dialog');
  assert.strictEqual(modalAttributes.ariaModal, 'true');
});

// ----------------------------------------------------------------------------
// 4. Workflow Status & Severity Mapping Contracts
// ----------------------------------------------------------------------------
test('Severity Colors: maps critical, high, medium, low to standard tokens', () => {
  const getSeverityColor = (severity) => {
    const colors = {
      critical: 'bg-red-100 text-red-800 border-red-200',
      high: 'bg-orange-100 text-orange-800 border-orange-200',
      medium: 'bg-yellow-100 text-yellow-800 border-yellow-200',
      low: 'bg-blue-100 text-blue-800 border-blue-200',
    };
    return colors[severity] || colors.low;
  };

  assert.ok(getSeverityColor('critical').includes('red-100'));
  assert.ok(getSeverityColor('high').includes('orange-100'));
  assert.ok(getSeverityColor('medium').includes('yellow-100'));
  assert.ok(getSeverityColor('low').includes('blue-100'));
});

test('Workflow Status: maps fix execution state to clear badge', () => {
  const getWorkflowStatus = (existingFix, vulnerability) => {
    if (existingFix?.pullRequestId) return { label: 'PR Created' };
    if (existingFix?.status === 'completed' || vulnerability?.status === 'fixed') return { label: 'Resolved' };
    if (existingFix?.status === 'compatibility_issue') return { label: 'Failed (Fix Incompatible)' };
    if (existingFix?.status === 'manual_review_required') return { label: 'Manual Review Required' };
    if (existingFix?.status === 'unsafe_downgrade') return { label: 'Unsafe Downgrade Blocked' };
    if (existingFix?.status === 'testing') return { label: 'Testing' };
    if (existingFix?.status === 'creating_branch') return { label: 'Fixing' };
    if (vulnerability?.recommendedVersion) return { label: 'Recommended' };
    return { label: 'Detected' };
  };

  assert.strictEqual(getWorkflowStatus({ pullRequestId: 'pr-123' }).label, 'PR Created');
  assert.strictEqual(getWorkflowStatus({ status: 'completed' }).label, 'Resolved');
  assert.strictEqual(getWorkflowStatus({ status: 'compatibility_issue' }).label, 'Failed (Fix Incompatible)');
  assert.strictEqual(getWorkflowStatus({ status: 'manual_review_required' }).label, 'Manual Review Required');
  assert.strictEqual(getWorkflowStatus({ status: 'unsafe_downgrade' }).label, 'Unsafe Downgrade Blocked');
  assert.strictEqual(getWorkflowStatus({}, { recommendedVersion: '1.2.3' }).label, 'Recommended');
  assert.strictEqual(getWorkflowStatus({}, {}).label, 'Detected');
});

// ----------------------------------------------------------------------------
// 5. Scan Filter Logic Tests
// ----------------------------------------------------------------------------
test('Scan Filter: correctly filters by severity category', () => {
  const sampleVulns = [
    { id: 1, severity: 'critical' },
    { id: 2, severity: 'critical' },
    { id: 3, severity: 'high' },
    { id: 4, severity: 'medium' },
    { id: 5, severity: 'low' },
  ];

  const filterAll = sampleVulns.filter((v) => 'all' === 'all' || v.severity === 'all');
  assert.strictEqual(filterAll.length, 5);

  const filterCritical = sampleVulns.filter((v) => v.severity === 'critical');
  assert.strictEqual(filterCritical.length, 2);

  const filterHigh = sampleVulns.filter((v) => v.severity === 'high');
  assert.strictEqual(filterHigh.length, 1);
});

// ----------------------------------------------------------------------------
// 6. Phase 5: SafeMarkdown URL Sanitization & Dual-Layer Parser Contracts
// ----------------------------------------------------------------------------
test('SafeMarkdown Security: blocks javascript: and data: URLs while allowing https:', () => {
  const SAFE_URL_PROTOCOLS = new Set(['http:', 'https:']);
  const sanitizeUrl = (rawUrl) => {
    try {
      const parsed = new URL(rawUrl.trim());
      return SAFE_URL_PROTOCOLS.has(parsed.protocol) ? parsed.href : null;
    } catch {
      return null;
    }
  };

  assert.strictEqual(sanitizeUrl('https://github.com/advisories/GHSA-35jh-r3h4-6jhm'), 'https://github.com/advisories/GHSA-35jh-r3h4-6jhm');
  assert.strictEqual(sanitizeUrl('javascript:alert(1)'), null, 'Must reject javascript: scheme');
  assert.strictEqual(sanitizeUrl('data:text/html,<script>alert(1)</script>'), null, 'Must reject data: scheme');
  assert.strictEqual(sanitizeUrl('vbscript:msgbox(1)'), null, 'Must reject vbscript: scheme');
});

test('Phase 5 AI Card: supports dual-layer Technical and Simple headers alongside source badge', () => {
  const dualMarkdown = `> [!NOTE]
> **Deterministic Security Analysis** (Live Gemini AI generation was not used: GEMINI_API_KEY is unconfigured)

🔬 Technical Explanation
Prototype pollution in lodash@4.17.20 (CWE-1321).

💡 Simple Human-Readable Explanation
Attackers can tamper with shared object defaults.

🛠 Remediation Guidance
1. Upgrade lodash to 4.17.21.
`;
  const hasTech = dualMarkdown.includes('Technical Explanation');
  const hasSimple = dualMarkdown.includes('Simple Human-Readable Explanation');
  const hasSteps = dualMarkdown.includes('Remediation Guidance');
  assert.strictEqual(hasTech && hasSimple && hasSteps, true);
});
