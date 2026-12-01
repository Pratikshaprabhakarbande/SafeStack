const fs = require('fs');
const file = 'C:/CybersecurityProject/SafeStack/frontend/src/pages/Dashboard.tsx';
let content = fs.readFileSync(file, 'utf8');

// 1. Metric derivation replacement
const target1 = `  // Derive all metrics consistently from the active displayed scan and loaded vulnerabilities
  const displayTotal =
    scanToDisplay?.vulnerableCount !== undefined
      ? scanToDisplay.vulnerableCount
      : vulnerabilities.length;

  const displayCritical =
    scanToDisplay?.criticalCount !== undefined
      ? scanToDisplay.criticalCount
      : vulnerabilities.filter((v: any) => v.severity === 'critical').length;

  const displayHigh =
    scanToDisplay?.highCount !== undefined
      ? scanToDisplay.highCount
      : vulnerabilities.filter((v: any) => v.severity === 'high').length;

  const displayMedium =
    scanToDisplay?.mediumCount !== undefined
      ? scanToDisplay.mediumCount
      : vulnerabilities.filter((v: any) => v.severity === 'medium').length;

  const displayLow =
    scanToDisplay?.lowCount !== undefined
      ? scanToDisplay.lowCount
      : vulnerabilities.filter((v: any) => v.severity === 'low').length;

  const displayFixable =
    scanToDisplay?.fixableCount !== undefined && scanToDisplay?.fixableCount !== null
      ? scanToDisplay.fixableCount
      : vulnerabilities.filter((v: any) => v.hasFixAvailable).length;`;

const replace1 = `  // Derive all metrics consistently from the active displayed scan and loaded vulnerabilities
  // If vulnerabilities have loaded from DB, prefer their direct count so UI cards exactly equal the table length!
  const hasLoadedVulns = vulnerabilities.length > 0;

  const displayTotal = hasLoadedVulns
    ? vulnerabilities.length
    : (scanToDisplay?.vulnerableCount ?? 0);

  const displayCritical = hasLoadedVulns
    ? vulnerabilities.filter((v: any) => v.severity === 'critical').length
    : (scanToDisplay?.criticalCount ?? 0);

  const displayHigh = hasLoadedVulns
    ? vulnerabilities.filter((v: any) => v.severity === 'high').length
    : (scanToDisplay?.highCount ?? 0);

  const displayMedium = hasLoadedVulns
    ? vulnerabilities.filter((v: any) => v.severity === 'medium').length
    : (scanToDisplay?.mediumCount ?? 0);

  const displayLow = hasLoadedVulns
    ? vulnerabilities.filter((v: any) => v.severity === 'low').length
    : (scanToDisplay?.lowCount ?? 0);

  const displayFixable = hasLoadedVulns
    ? vulnerabilities.filter((v: any) => v.hasFixAvailable).length
    : (scanToDisplay?.fixableCount ?? 0);`;

// Normalize newlines for matching
const normContent = content.replace(/\r\n/g, '\n');
const normTarget1 = target1.replace(/\r\n/g, '\n');
if (!normContent.includes(normTarget1)) {
  console.error('Target 1 not found');
  process.exit(1);
}
let updated = normContent.replace(normTarget1, replace1);

// 2. GitHub badge replacement
const target2 = `            {/* Integration Status Badge */}
            <div className="flex items-center space-x-3">
              {integrationStatus && (
                <div
                  className={\`hidden md:flex items-center space-x-2 px-3 py-1.5 rounded-full text-xs font-semibold border \${
                    integrationStatus.github.authenticated
                      ? 'bg-green-50 text-green-800 border-green-200'
                      : integrationStatus.github.configured
                      ? 'bg-yellow-50 text-yellow-800 border-yellow-200'
                      : 'bg-secondary-100 text-secondary-700 border-secondary-200'
                  }\`}
                >
                  <Github className="w-3.5 h-3.5" />
                  {integrationStatus.github.authenticated ? (
                    <span>Connected as @{integrationStatus.github.login}</span>
                  ) : (
                    <span>GitHub Token Missing</span>
                  )}
                </div>
              )}`;

const replace2 = `            {/* Integration Status Badge */}
            <div className="flex items-center space-x-3">
              {integrationStatus && (
                <div
                  className={\`hidden md:flex items-center space-x-2 px-3 py-1.5 rounded-full text-xs font-semibold border \${
                    integrationStatus.github.authenticated
                      ? 'bg-green-50 text-green-800 border-green-200'
                      : integrationStatus.github.configured
                      ? 'bg-amber-50 text-amber-800 border-amber-200'
                      : 'bg-secondary-100 text-secondary-700 border-secondary-200'
                  }\`}
                  title={
                    integrationStatus.github.authenticated
                      ? \`Authenticated with GitHub as @\${integrationStatus.github.login}\`
                      : integrationStatus.github.configured
                      ? \`GitHub Auth Failed: \${integrationStatus.github.error || 'Invalid or expired token'}\`
                      : 'GitHub integration is optional. Configure GITHUB_TOKEN in .env or connect your account to enable live PR creation.'
                  }
                >
                  <Github className="w-3.5 h-3.5" />
                  {integrationStatus.github.authenticated ? (
                    <span>Connected as @{integrationStatus.github.login}</span>
                  ) : integrationStatus.github.configured ? (
                    <span className="flex items-center space-x-1">
                      <AlertTriangle className="w-3 h-3 text-amber-600" />
                      <span>GitHub Auth Issue</span>
                    </span>
                  ) : (
                    <span className="text-secondary-600">GitHub: Optional (Not Configured)</span>
                  )}
                </div>
              )}`;

const normTarget2 = target2.replace(/\r\n/g, '\n');
if (!updated.includes(normTarget2)) {
  console.error('Target 2 not found');
  process.exit(1);
}
updated = updated.replace(normTarget2, replace2);

// 3. Fix button conditional replacement
const target3 = `                              <button
                                onClick={() => setSelectedVulnerabilityForFix(vuln)}
                                className="px-3.5 py-1.5 bg-green-600 hover:bg-green-700 text-white rounded text-xs font-bold transition flex items-center space-x-1 shadow-sm"
                              >
                                <Wrench className="w-3.5 h-3.5" />
                                <span>Apply Safe Fix</span>
                              </button>`;

const replace3 = `                              {vuln.hasFixAvailable ? (
                                <button
                                  onClick={() => setSelectedVulnerabilityForFix(vuln)}
                                  className="px-3.5 py-1.5 bg-green-600 hover:bg-green-700 text-white rounded text-xs font-bold transition flex items-center space-x-1 shadow-sm"
                                  title={\`Automated safe semver upgrade to \${vuln.recommendedVersion || 'compatible version'}\`}
                                >
                                  <Wrench className="w-3.5 h-3.5" />
                                  <span>Apply Safe Fix</span>
                                </button>
                              ) : (
                                <span
                                  className="px-2.5 py-1.5 bg-secondary-100 text-secondary-600 rounded text-xs font-semibold flex items-center space-x-1 border border-secondary-200 cursor-help"
                                  title="No automated non-breaking upgrade available. Manual dependency review required."
                                >
                                  <AlertTriangle className="w-3 h-3 text-secondary-400" />
                                  <span>Manual Review</span>
                                </span>
                              )}`;

const normTarget3 = target3.replace(/\r\n/g, '\n');
if (!updated.includes(normTarget3)) {
  console.error('Target 3 not found');
  process.exit(1);
}
updated = updated.replace(normTarget3, replace3);

fs.writeFileSync(file, updated, 'utf8');
console.log('Successfully updated Dashboard.tsx!');

