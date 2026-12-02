import JSZip from 'jszip';

export const EXCLUDED_DIR_NAMES = new Set([
  'node_modules',
  '.git',
  '.github',
  '.svn',
  '.hg',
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

export const EXCLUDED_FILE_PATTERNS = [
  /^\.env(\.local|\.development|\.production|\.staging)?$/i, // Secret credential files (preserves .env.example)
  /\.(pem|key|pfx|pkcs12|keystore)$/i, // Certificates & private keys
  /\.(log|lock\.db)$/i, // Transient log files
  /\.(ds_store|thumbs\.db)$/i, // OS metadata
];

export const MAX_FOLDER_FILES = 5000;
export const MAX_FOLDER_SIZE_BYTES = 200 * 1024 * 1024; // 200 MB uncompressed

/**
 * Checks whether a file inside a selected directory should be packaged for analysis.
 * Excludes bloated runtime directories (node_modules), version control (.git),
 * build artifacts, and secret credential files, while strictly preserving manifests,
 * dependency lockfiles, configurations, and source code.
 */
export function shouldIncludeFile(relativePath: string, fileName: string): boolean {
  const normalized = relativePath.replace(/\\/g, '/');
  const segments = normalized.split('/');

  // Check parent directory segments
  for (let i = 0; i < segments.length - 1; i++) {
    const seg = segments[i].toLowerCase();
    if (EXCLUDED_DIR_NAMES.has(seg)) {
      return false;
    }
  }

  // Check file name exclusions
  const baseName = fileName.toLowerCase();
  for (const pattern of EXCLUDED_FILE_PATTERNS) {
    if (pattern.test(baseName)) {
      return false;
    }
  }

  return true;
}

/**
 * Creates a ZIP blob from a list of files, preserving their relative paths.
 * Filters out unnecessary files, enforces file-count and size limits, and yields
 * to the browser event loop during compression so the UI stays responsive.
 */
export async function createZipFromFiles(
  files: File[],
  onProgress?: (percent: number) => void,
  abortSignal?: AbortSignal
): Promise<File> {
  // 1. Filter out node_modules, .git, build directories, secrets
  const filteredFiles: File[] = [];
  let totalSizeBytes = 0;

  for (const file of files) {
    const relPath = (file as any).webkitRelativePath || file.name;
    if (shouldIncludeFile(relPath, file.name)) {
      filteredFiles.push(file);
      totalSizeBytes += file.size;
    }
  }

  if (filteredFiles.length === 0) {
    throw new Error('No valid project source files found in selected folder.');
  }

  // 2. Enforce explicit safety limits
  if (filteredFiles.length > MAX_FOLDER_FILES) {
    throw new Error(
      `Project contains too many files (${filteredFiles.length}). Maximum allowed is ${MAX_FOLDER_FILES} files. Please exclude non-essential files or upload a targeted ZIP archive.`
    );
  }

  if (totalSizeBytes > MAX_FOLDER_SIZE_BYTES) {
    const sizeMB = Math.round(totalSizeBytes / 1024 / 1024);
    const limitMB = Math.round(MAX_FOLDER_SIZE_BYTES / 1024 / 1024);
    throw new Error(
      `Folder uncompressed size (${sizeMB} MB) exceeds limit (${limitMB} MB). Please reduce project size or upload a ZIP archive.`
    );
  }

  const zip = new JSZip();

  // 3. Add files in batches yielding to the event loop so UI stays fluid
  for (let i = 0; i < filteredFiles.length; i++) {
    if (abortSignal?.aborted) {
      throw new Error('Upload cancelled by user');
    }

    const file = filteredFiles[i];
    const relativePath = (file as any).webkitRelativePath || file.name;
    zip.file(relativePath, file);

    // Yield every 50 files
    if (i % 50 === 0) {
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  if (abortSignal?.aborted) {
    throw new Error('Upload cancelled by user');
  }

  const blob = await zip.generateAsync(
    { type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 1 } },
    (metadata) => {
      if (onProgress) {
        onProgress(Math.round(metadata.percent));
      }
    }
  );

  // Derive ZIP name from the folder name (first path segment)
  const firstPath = (filteredFiles[0] as any)?.webkitRelativePath || '';
  const folderName = firstPath.split('/')[0] || 'project';

  return new File([blob], `${folderName}.zip`, { type: 'application/zip' });
}

/**
 * Recursively reads all files from a dropped directory using the
 * FileSystem API (webkitGetAsEntry). Excludes node_modules and .git
 * at directory traversal time to avoid hanging on large directories.
 */
export async function readDroppedDirectory(
  entry: FileSystemDirectoryEntry
): Promise<File[]> {
  const files: File[] = [];

  const readAllEntries = (
    reader: FileSystemDirectoryReader
  ): Promise<FileSystemEntry[]> => {
    return new Promise((resolve, reject) => {
      const allEntries: FileSystemEntry[] = [];
      const readBatch = () => {
        reader.readEntries(
          (batch) => {
            if (batch.length === 0) {
              resolve(allEntries);
            } else {
              allEntries.push(...batch);
              readBatch(); // readEntries returns max ~100 at a time
            }
          },
          reject
        );
      };
      readBatch();
    });
  };

  const processEntry = async (dirEntry: FileSystemDirectoryEntry) => {
    const reader = dirEntry.createReader();
    const entries = await readAllEntries(reader);

    for (const child of entries) {
      if (child.isDirectory) {
        // Skip node_modules, .git, and other bloated directories immediately
        if (EXCLUDED_DIR_NAMES.has(child.name.toLowerCase())) {
          continue;
        }
        await processEntry(child as FileSystemDirectoryEntry);
      } else if (child.isFile) {
        const lowerName = child.name.toLowerCase();
        if (EXCLUDED_FILE_PATTERNS.some((p) => p.test(lowerName))) {
          continue;
        }

        const file = await new Promise<File>((resolve, reject) => {
          (child as FileSystemFileEntry).file(resolve, reject);
        });
        const relativePath = child.fullPath.replace(/^\//, '');
        Object.defineProperty(file, 'webkitRelativePath', {
          value: relativePath,
          writable: false,
          configurable: true,
        });
        files.push(file);
      }
    }
  };

  await processEntry(entry);
  return files;
}

/**
 * Check if a DataTransfer contains a dropped directory.
 * Returns the directory entry if found, null otherwise.
 */
export function getDroppedDirectoryEntry(
  dataTransfer: DataTransfer
): FileSystemDirectoryEntry | null {
  if (!dataTransfer.items || dataTransfer.items.length === 0) return null;

  const firstItem = dataTransfer.items[0];
  const entry = firstItem.webkitGetAsEntry?.();
  if (entry?.isDirectory) {
    return entry as FileSystemDirectoryEntry;
  }
  return null;
}
