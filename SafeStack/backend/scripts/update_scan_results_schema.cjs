const fs = require('fs');
const file = 'C:/CybersecurityProject/SafeStack/backend/src/controllers/scanController.ts';
let content = fs.readFileSync(file, 'utf8');

content = content.replace(/\r\n/g, '\n');

const target = `        scan: {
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
        },`;

const replacement = `        scan: {
          scanId: scan._id,
          status: scan.status,
          completedAt: scan.completedAt,
          vulnerableCount: scan.vulnerableCount,
          criticalCount: scan.criticalCount,
          highCount: scan.highCount,
          mediumCount: scan.mediumCount,
          lowCount: scan.lowCount,
          fixableCount: fixableCount,
          statistics: {
            total: scan.vulnerableCount,
            critical: scan.criticalCount,
            high: scan.highCount,
            medium: scan.mediumCount,
            low: scan.lowCount,
            fixable: fixableCount,
          },
        },`;

if (!content.includes(target)) {
  console.error('Target not found in scanController.ts');
  process.exit(1);
}
content = content.replace(target, replacement);
fs.writeFileSync(file, content, 'utf8');
console.log('Successfully updated scanController.ts with top-level scan counts!');
