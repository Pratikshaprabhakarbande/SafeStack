import { useCallback, useRef, useState } from 'react';
import { Upload, FileUp, FolderUp, CheckCircle, AlertCircle, Loader2 } from 'lucide-react';
import { useProjectUpload } from '../../hooks/useProjectUpload';
import { getDroppedDirectoryEntry, readDroppedDirectory } from '../../utils/fileUtils';
import toast from 'react-hot-toast';

interface ProjectUploadProps {
  onUploadComplete: (projectId: string) => void;
}

const ProjectUpload = ({ onUploadComplete }: ProjectUploadProps) => {
  const [dragActive, setDragActive] = useState(false);
  const { uploading, progress, phase, fileDetails, error, clearError, cancelUpload, uploadProject, uploadFolder } = useProjectUpload();
  const folderInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleDrag = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragenter' || e.type === 'dragover') {
      setDragActive(true);
    } else if (e.type === 'dragleave') {
      setDragActive(false);
    }
  }, []);

  const handleDrop = useCallback(async (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    clearError();

    // Check if a directory was dropped
    const dirEntry = getDroppedDirectoryEntry(e.dataTransfer);
    if (dirEntry) {
      try {
        toast('Reading folder contents (excluding node_modules)…', { icon: '📂' });
        const files = await readDroppedDirectory(dirEntry);
        if (files.length === 0) {
          toast.error('Dropped folder contains no valid project source files');
          return;
        }
        const result = await uploadFolder(files);
        onUploadComplete(result.projectId);
      } catch (err) {
        console.error('Folder upload error:', err);
      }
      return;
    }

    // Otherwise treat as a regular file drop (ZIP)
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      const file = e.dataTransfer.files[0];
      if (file.name.endsWith('.zip')) {
        try {
          const result = await uploadProject(file);
          onUploadComplete(result.projectId);
        } catch (err) {
          console.error('Upload error:', err);
        }
      } else {
        toast.error('Please drop a ZIP file or a project folder');
      }
    }
  }, [uploadProject, uploadFolder, onUploadComplete, clearError]);

  const handleFileSelect = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    clearError();
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      try {
        const result = await uploadProject(file);
        onUploadComplete(result.projectId);
      } catch (err) {
        console.error('Upload error:', err);
      } finally {
        if (fileInputRef.current) {
          fileInputRef.current.value = '';
        }
      }
    }
  }, [uploadProject, onUploadComplete, clearError]);

  const handleFolderSelect = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    clearError();
    if (e.target.files && e.target.files.length > 0) {
      const files = Array.from(e.target.files);
      try {
        const result = await uploadFolder(files);
        onUploadComplete(result.projectId);
      } catch (err) {
        console.error('Folder upload error:', err);
      } finally {
        if (folderInputRef.current) {
          folderInputRef.current.value = '';
        }
      }
    }
  }, [uploadFolder, onUploadComplete, clearError]);

  const phaseLabel =
    phase === 'zipping'
      ? 'Packaging project files (excluding node_modules)…'
      : phase === 'processing'
      ? 'Extracting archive & validating project manifests…'
      : phase === 'uploading'
      ? 'Uploading project archive…'
      : 'Processing…';

  return (
    <div className="max-w-2xl mx-auto space-y-4">
      {error && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-lg flex items-start space-x-3 text-sm text-red-700 animate-fadeIn">
          <AlertCircle className="w-5 h-5 text-red-500 shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="font-semibold text-red-800">Upload Failed</p>
            <p className="text-red-700 mt-0.5 leading-relaxed">{error}</p>
          </div>
          <button
            onClick={clearError}
            className="text-red-500 hover:text-red-700 font-medium text-xs px-2 py-1 bg-red-100 rounded"
          >
            Dismiss
          </button>
        </div>
      )}

      <div
        className={`border-2 border-dashed rounded-lg p-12 text-center transition ${
          dragActive ? 'border-primary-500 bg-primary-50' : 'border-secondary-300 bg-white'
        }`}
        onDragEnter={handleDrag}
        onDragLeave={handleDrag}
        onDragOver={handleDrag}
        onDrop={handleDrop}
      >
        {uploading ? (
          <div className="space-y-4">
            <Loader2 className="w-16 h-16 text-primary-600 mx-auto animate-spin" />
            {fileDetails && (
              <p className="text-sm font-medium text-secondary-600">
                <span className="font-semibold text-secondary-800">{fileDetails.name}</span>
                <span className="ml-2 text-xs text-secondary-500">({fileDetails.sizeFormatted})</span>
              </p>
            )}
            <p className="text-lg font-semibold text-secondary-700">{phaseLabel}</p>
            <div className="w-full bg-secondary-200 rounded-full h-2.5 max-w-xs mx-auto">
              <div
                className="bg-primary-600 h-2.5 rounded-full transition-all duration-300"
                style={{ width: `${progress}%` }}
              />
            </div>
            <p className="text-sm text-secondary-500">{progress}% complete</p>
            <button
              onClick={cancelUpload}
              className="mt-2 text-xs text-red-600 hover:text-red-800 font-medium underline"
            >
              Cancel upload
            </button>
          </div>
        ) : (
          <>
            <Upload className="w-16 h-16 text-secondary-400 mx-auto mb-4" />
            <h3 className="text-xl font-semibold text-secondary-900 mb-2">
              Upload Node.js Project
            </h3>
            <p className="text-secondary-600 mb-6">
              Drag and drop your project ZIP file or folder here, or click to browse
            </p>

            <div className="flex items-center justify-center gap-3 flex-wrap">
              <label className="inline-block">
                <input
                  ref={fileInputRef}
                  type="file"
                  className="hidden"
                  accept=".zip"
                  onChange={handleFileSelect}
                  disabled={uploading}
                />
                <span className="inline-flex items-center px-6 py-3 bg-primary-600 text-white rounded-lg hover:bg-primary-700 transition cursor-pointer">
                  <FileUp className="w-5 h-5 mr-2" />
                  Select ZIP File
                </span>
              </label>

              <label className="inline-block">
                <input
                  ref={folderInputRef}
                  type="file"
                  className="hidden"
                  {...({ webkitdirectory: '', directory: '' } as any)}
                  onChange={handleFolderSelect}
                  disabled={uploading}
                />
                <span className="inline-flex items-center px-6 py-3 bg-secondary-700 text-white rounded-lg hover:bg-secondary-800 transition cursor-pointer">
                  <FolderUp className="w-5 h-5 mr-2" />
                  Select Folder
                </span>
              </label>
            </div>

            <div className="mt-8 text-sm text-secondary-500">
              <p className="font-semibold mb-2">Requirements:</p>
              <ul className="space-y-1">
                <li className="flex items-center justify-center">
                  <CheckCircle className="w-4 h-4 text-green-500 mr-2" />
                  Must contain package.json
                </li>
                <li className="flex items-center justify-center">
                  <CheckCircle className="w-4 h-4 text-green-500 mr-2" />
                  Node.js project (npm, yarn, or pnpm)
                </li>
                <li className="flex items-center justify-center">
                  <AlertCircle className="w-4 h-4 text-blue-500 mr-2" />
                  Supports ZIP archives up to 1 GB (1024 MiB). (Folder selection recommended under 200 MB; use ZIP for large repositories)
                </li>
              </ul>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

export default ProjectUpload;
