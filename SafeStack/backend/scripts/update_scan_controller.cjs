const fs = require('fs');
const file = 'C:/CybersecurityProject/SafeStack/backend/src/controllers/scanController.ts';
let content = fs.readFileSync(file, 'utf8');
const target = 'const scanId = await ScannerService.performScan(projectId, projectPath);';
const replacement = 'const scanId = await ScannerService.performScan(projectId, projectPath, { fresh: Boolean(fresh) });';
if (!content.includes(target)) {
  console.error('Target not found in scanController.ts');
  process.exit(1);
}
content = content.replace(target, replacement);
fs.writeFileSync(file, content, 'utf8');
console.log('Successfully updated scanController.ts!');
