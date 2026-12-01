const fs = require('fs');
const file = 'C:/CybersecurityProject/SafeStack/backend/src/services/project/extractionService.ts';
let content = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');

const target = `    for (const file of directory.files) {
      const normalizedPath = file.path.replace(/\\\\/g, '/');
      const segments = normalizedPath.split('/');

      // Skip entries inside bloated or generated directories not needed for dependency scanning
      if (segments.some((seg) => EXCLUDED_ZIP_DIRS.has(seg))) {
        continue;
      }

      const targetFilePath = path.resolve(resolvedTarget, file.path);

      // Zip-slip prevention: ensure extracted path stays within target dir
      if (
        !targetFilePath.startsWith(resolvedTarget + path.sep) &&
        targetFilePath !== resolvedTarget
      ) {
        throw new Error(
          \`Security Exception: Zip-slip path traversal detected in file "\${file.path}"\`
        );
      }

      // Symlink protection: prevent symlink traversal attacks
      if (file.type === 'SymbolicLink' || (file as any).isSymbolicLink) {
        logger.warn('Skipping symbolic link in ZIP archive for security', { file: file.path });
        continue;
      }

      // Directory check (handles explicit Directory type or trailing slashes)
      const isDir = file.type === 'Directory' || normalizedPath.endsWith('/');
      if (isDir) {
        fs.mkdirSync(targetFilePath, { recursive: true });
      } else {
        fs.mkdirSync(path.dirname(targetFilePath), { recursive: true });

        // Stream extraction — never buffers entire file in memory
        await new Promise<void>((resolve, reject) => {
          const readStream = file.stream();
          const writeStream = fs.createWriteStream(targetFilePath);
          readStream.pipe(writeStream);
          writeStream.on('finish', resolve);
          writeStream.on('error', (err) => {
            readStream.destroy();
            reject(err);
          });
          readStream.on('error', (err) => {
            writeStream.destroy();
            reject(err);
          });
        });
      }
    }`;

const replacement = `    // Pre-validate entries and separate directories and files for bounded concurrent extraction
    const regularFiles: Array<{ file: any; targetPath: string }> = [];

    for (const file of directory.files) {
      const normalizedPath = file.path.replace(/\\\\/g, '/');
      const segments = normalizedPath.split('/');

      // Skip entries inside bloated or generated directories not needed for dependency scanning
      if (segments.some((seg) => EXCLUDED_ZIP_DIRS.has(seg))) {
        continue;
      }

      const targetFilePath = path.resolve(resolvedTarget, file.path);

      // Zip-slip prevention: ensure extracted path stays within target dir
      if (
        !targetFilePath.startsWith(resolvedTarget + path.sep) &&
        targetFilePath !== resolvedTarget
      ) {
        throw new Error(
          \`Security Exception: Zip-slip path traversal detected in file "\${file.path}"\`
        );
      }

      // Symlink protection: prevent symlink traversal attacks
      if (file.type === 'SymbolicLink' || (file as any).isSymbolicLink) {
        logger.warn('Skipping symbolic link in ZIP archive for security', { file: file.path });
        continue;
      }

      const isDir = file.type === 'Directory' || normalizedPath.endsWith('/');
      if (isDir) {
        fs.mkdirSync(targetFilePath, { recursive: true });
      } else {
        fs.mkdirSync(path.dirname(targetFilePath), { recursive: true });
        regularFiles.push({ file, targetPath: targetFilePath });
      }
    }

    // High-performance bounded concurrent streaming extraction (chunks of 16 files)
    const CONCURRENCY = 16;
    for (let i = 0; i < regularFiles.length; i += CONCURRENCY) {
      const chunk = regularFiles.slice(i, i + CONCURRENCY);
      await Promise.all(
        chunk.map(
          ({ file, targetPath }) =>
            new Promise<void>((resolve, reject) => {
              const readStream = file.stream();
              const writeStream = fs.createWriteStream(targetPath);
              readStream.pipe(writeStream);
              writeStream.on('finish', resolve);
              writeStream.on('error', (err: any) => {
                readStream.destroy();
                reject(err);
              });
              readStream.on('error', (err: any) => {
                writeStream.destroy();
                reject(err);
              });
            })
        )
      );
    }`;

if (!content.includes(target)) {
  console.error('Target not found in extractionService.ts');
  process.exit(1);
}

content = content.replace(target, replacement);
fs.writeFileSync(file, content, 'utf8');
console.log('Successfully optimized extractionService.ts with bounded concurrency!');

