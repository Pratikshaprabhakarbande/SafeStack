import fs from 'fs';
import path from 'path';
import unzipper from 'unzipper';
import logger from '../../utils/logger';

// ZIP bomb protection limits — all configurable via env vars
const ZIP_LIMITS = {
  maxEntries: parseInt(process.env.ZIP_MAX_ENTRIES || '50000', 10),
  maxTotalSizeBytes:
    parseInt(process.env.ZIP_MAX_TOTAL_SIZE_MB || '5120', 10) * 1024 * 1024, // default 5 GB
  maxCompressionRatio: parseInt(process.env.ZIP_MAX_COMPRESSION_RATIO || '100', 10),
};

interface ExtractionResult {
  success: boolean;
  extractedPath: string;
  error?: string;
  hasPackageJson: boolean;
  hasPackageLock: boolean;
}

/**
 * Safely extract a ZIP file with streaming (no full-file buffering),
 * path-traversal prevention, and ZIP bomb protection.
 */
export const extractZipFile = async (
  zipPath: string,
  extractTo: string
): Promise<ExtractionResult> => {
  try {
    const resolvedTarget = path.resolve(extractTo);

    // Create extraction directory
    if (!fs.existsSync(resolvedTarget)) {
      fs.mkdirSync(resolvedTarget, { recursive: true });
    }

    // Open ZIP central directory for pre-extraction validation
    const directory = await unzipper.Open.file(zipPath);

    // ── ZIP Bomb Protection ─────────────────────────────────────────────
    if (directory.files.length > ZIP_LIMITS.maxEntries) {
      throw new Error(
        `ZIP archive contains too many entries (${directory.files.length}). ` +
        `Maximum allowed: ${ZIP_LIMITS.maxEntries}. Configure via ZIP_MAX_ENTRIES env var.`
      );
    }

    let totalUncompressedSize = 0;
    for (const file of directory.files) {
      const uncompressed = file.uncompressedSize || 0;
      const compressed = file.compressedSize || 0;
      totalUncompressedSize += uncompressed;

      // Per-entry compression ratio check
      if (compressed > 0 && uncompressed / compressed > ZIP_LIMITS.maxCompressionRatio) {
        throw new Error(
          `Suspected ZIP bomb: entry "${file.path}" has compression ratio ` +
          `${Math.round(uncompressed / compressed)}:1 ` +
          `(limit: ${ZIP_LIMITS.maxCompressionRatio}:1). ` +
          `Configure via ZIP_MAX_COMPRESSION_RATIO env var.`
        );
      }
    }

    if (totalUncompressedSize > ZIP_LIMITS.maxTotalSizeBytes) {
      const sizeMB = Math.round(totalUncompressedSize / 1024 / 1024);
      const limitMB = Math.round(ZIP_LIMITS.maxTotalSizeBytes / 1024 / 1024);
      throw new Error(
        `ZIP uncompressed size (${sizeMB} MB) exceeds limit (${limitMB} MB). ` +
        `Configure via ZIP_MAX_TOTAL_SIZE_MB env var.`
      );
    }

    // ── Host Disk Free Space & Storage Quota Validation ────────────────
    try {
      if (typeof (fs as any).statfsSync === 'function') {
        const stat = (fs as any).statfsSync(resolvedTarget);
        const freeBytes = Number(stat.bavail) * Number(stat.bsize);
        const requiredBytes = totalUncompressedSize + 500 * 1024 * 1024; // 500 MB safety headroom
        if (freeBytes < requiredBytes) {
          throw new Error(
            `Storage quota exceeded: insufficient disk space on host (required: ${Math.round(
              requiredBytes / 1024 / 1024
            )} MB, available: ${Math.round(freeBytes / 1024 / 1024)} MB). Please free disk space or configure storage volume.`
          );
        }
      }
    } catch (quotaErr: any) {
      if (quotaErr.message?.includes('Storage quota exceeded')) {
        throw quotaErr;
      }
      logger.warn('Could not verify host storage quota with statfsSync', { error: quotaErr.message });
    }

    // ── Safe Streaming Extraction ───────────────────────────────────────
    const EXCLUDED_ZIP_DIRS = new Set([
      'node_modules',
      '.git',
      '.next',
      '.nuxt',
      '.turbo',
      '.cache',
      'dist',
      'build',
      'out',
      'coverage',
      '.nyc_output',
      'temp',
      'tmp',
    ]);

    // Pre-validate entries and separate directories and files for bounded concurrent extraction
    const regularFiles: Array<{ file: any; targetPath: string }> = [];

    for (const file of directory.files) {
      const normalizedPath = file.path.replace(/\\/g, '/');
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
          `Security Exception: Zip-slip path traversal detected in file "${file.path}"`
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
    }

    // Verify package.json and package-lock.json
    const projectRoot = findProjectRoot(resolvedTarget);
    const hasPackageJson = fs.existsSync(path.join(projectRoot, 'package.json'));
    const hasPackageLock = fs.existsSync(path.join(projectRoot, 'package-lock.json'));

    logger.info('ZIP extraction successful with security validation', {
      zipPath,
      extractedPath: resolvedTarget,
      projectRoot,
      hasPackageJson,
      hasPackageLock,
      totalEntries: directory.files.length,
      totalUncompressedSizeMB: Math.round(totalUncompressedSize / 1024 / 1024),
    });

    return {
      success: true,
      extractedPath: resolvedTarget,
      hasPackageJson,
      hasPackageLock,
    };
  } catch (error: any) {
    logger.error('ZIP extraction failed', { zipPath, error: error.message });
    // Clean up partial extraction directory on failure
    if (fs.existsSync(extractTo)) {
      try {
        fs.rmSync(extractTo, { recursive: true, force: true });
      } catch (rmErr: any) {
        logger.warn('Failed to clean up extraction directory after failure', {
          extractTo,
          error: rmErr.message,
        });
      }
    }
    return {
      success: false,
      extractedPath: extractTo,
      error: error.message,
      hasPackageJson: false,
      hasPackageLock: false,
    };
  }
};

export const findProjectRoot = (extractedPath: string): string => {
  const resolved = path.resolve(extractedPath);

  // Level 0: Check if package.json is in root
  if (fs.existsSync(path.join(resolved, 'package.json'))) {
    return resolved;
  }

  const prioritizedNames = ['backend', 'app', 'server', 'frontend', 'contracts', 'src', 'client', 'web', 'api'];
  const excludedNames = new Set([
    'node_modules',
    '.git',
    '.github',
    '.vscode',
    '.next',
    'dist',
    'build',
    'coverage',
    'temp',
    'tmp',
  ]);

  const searchDir = (dir: string, depth: number): string | null => {
    if (depth > 4) return null;
    if (fs.existsSync(path.join(dir, 'package.json'))) {
      return dir;
    }

    try {
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      const dirs = entries.filter(
        (e) => e.isDirectory() && !e.name.startsWith('.') && !excludedNames.has(e.name)
      );

      // 1. Check priority subdirectories first
      for (const priority of prioritizedNames) {
        const found = dirs.find((d) => d.name.toLowerCase() === priority);
        if (found) {
          const sub = path.join(dir, found.name);
          const res = searchDir(sub, depth + 1);
          if (res) return res;
        }
      }

      // 2. Check all other subdirectories
      for (const d of dirs) {
        if (!prioritizedNames.includes(d.name.toLowerCase())) {
          const sub = path.join(dir, d.name);
          const res = searchDir(sub, depth + 1);
          if (res) return res;
        }
      }
    } catch {
      // directory read error, continue
    }

    return null;
  };

  const foundRoot = searchDir(resolved, 1);
  return foundRoot || resolved;
};
