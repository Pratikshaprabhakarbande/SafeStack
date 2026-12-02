const fs = require('fs');

// 1. Update useProjectUpload.ts
const uploadHookFile = 'C:/CybersecurityProject/SafeStack/frontend/src/hooks/useProjectUpload.ts';
let hookContent = fs.readFileSync(uploadHookFile, 'utf8').replace(/\r\n/g, '\n');

hookContent = hookContent.replace(
  "type UploadPhase = 'idle' | 'zipping' | 'uploading';",
  "type UploadPhase = 'idle' | 'zipping' | 'uploading' | 'processing';"
);

hookContent = hookContent.replace(
  `      const result = await projectService.uploadProject(file, (percent) => {
        setProgress(percent);
      });`,
  `      const result = await projectService.uploadProject(file, (percent) => {
        setProgress(percent);
        if (percent >= 100) {
          setPhase('processing');
        }
      });`
);

hookContent = hookContent.replace(
  `      const result = await projectService.uploadProject(zipFile, (percent) => {
        // Upload phase takes 50-100% of the progress bar
        setProgress(50 + Math.round(percent * 0.5));
      });`,
  `      const result = await projectService.uploadProject(zipFile, (percent) => {
        // Upload phase takes 50-100% of the progress bar
        setProgress(50 + Math.round(percent * 0.5));
        if (percent >= 100) {
          setPhase('processing');
        }
      });`
);

fs.writeFileSync(uploadHookFile, hookContent, 'utf8');
console.log('Successfully updated useProjectUpload.ts');

// 2. Update ProjectUpload.tsx
const uploadCompFile = 'C:/CybersecurityProject/SafeStack/frontend/src/components/project/ProjectUpload.tsx';
let compContent = fs.readFileSync(uploadCompFile, 'utf8').replace(/\r\n/g, '\n');

compContent = compContent.replace(
  `  const phaseLabel =
    phase === 'zipping'
      ? 'Packaging project files (excluding node_modules)…'
      : phase === 'uploading'
      ? 'Uploading project archive…'
      : 'Processing…';`,
  `  const phaseLabel =
    phase === 'zipping'
      ? 'Packaging project files (excluding node_modules)…'
      : phase === 'processing'
      ? 'Extracting archive & validating project manifests…'
      : phase === 'uploading'
      ? 'Uploading project archive…'
      : 'Processing…';`
);

fs.writeFileSync(uploadCompFile, compContent, 'utf8');
console.log('Successfully updated ProjectUpload.tsx');

