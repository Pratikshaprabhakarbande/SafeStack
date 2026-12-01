const fs = require('fs');
const file = 'C:/CybersecurityProject/SafeStack/frontend/src/hooks/useProjectUpload.ts';
let content = fs.readFileSync(file, 'utf8');
content = content.replace(
  "Cannot reach SafeStack backend. Please ensure the backend is running on port 3001.",
  "Cannot reach SafeStack backend. Please ensure the backend server is running and reachable."
);
fs.writeFileSync(file, content, 'utf8');
console.log('Updated useProjectUpload.ts');
