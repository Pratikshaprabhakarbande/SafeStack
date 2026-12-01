const fs = require('fs');
const file = 'C:/CybersecurityProject/SafeStack/backend/src/models/Vulnerability.ts';
let content = fs.readFileSync(file, 'utf8');
content = content.replace(
  "enum: ['update', 'patch', 'replace', 'none']",
  "enum: ['update', 'patch', 'replace', 'none', 'manual_review']"
);
fs.writeFileSync(file, content, 'utf8');
console.log('Updated Vulnerability.ts schema enum!');

const scanServiceFile = 'C:/CybersecurityProject/SafeStack/backend/src/services/scanner/scannerService.ts';
let scanContent = fs.readFileSync(scanServiceFile, 'utf8');
scanContent = scanContent.replace(
  "fixType: hasFixAvailable ? 'update' : 'manual_review'",
  "fixType: hasFixAvailable ? 'update' : 'none'"
);
fs.writeFileSync(scanServiceFile, scanContent, 'utf8');
console.log('Updated scannerService.ts fixType fallback!');
