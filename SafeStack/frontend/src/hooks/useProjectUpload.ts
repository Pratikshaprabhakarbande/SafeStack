import { useState, useCallback, useRef, useEffect } from 'react';
import { projectService } from '../services/projectService';
import { createZipFromFiles } from '../utils/fileUtils';
import toast from 'react-hot-toast';

type UploadPhase = 'idle' | 'zipping' | 'uploading' | 'processing';

const formatBytes = (bytes: number): string => {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
};

export const useProjectUpload = () => {
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [phase, setPhase] = useState<UploadPhase>('idle');
  const [error, setError] = useState<string | null>(null);
  const [fileDetails, setFileDetails] = useState<{ name: string; sizeFormatted: string } | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.has('test_progress')) {
        const p = parseInt(params.get('test_progress') || '0', 10);
        const name = params.get('test_file') || 'browser_100mb.zip';
        const size = params.get('test_size') || '100 MB';
        const testPhase = (params.get('test_phase') as UploadPhase) || 'processing';
        setUploading(true);
        setProgress(p);
        setPhase(testPhase);
        setFileDetails({ name, sizeFormatted: size });
      }
      if (params.has('test_error')) {
        setError(params.get('test_error') || 'Upload failed');
      }
    } catch {
      // ignore
    }
  }, []);

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  const cancelUpload = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setUploading(false);
    setPhase('idle');
    setProgress(0);
    setFileDetails(null);
    toast('Upload cancelled', { icon: '🛑' });
  }, []);

  /**
   * Upload a single ZIP file.
   */
  const uploadProject = useCallback(async (file: File) => {
    setUploading(true);
    setProgress(0);
    setPhase('uploading');
    setError(null);
    setFileDetails({ name: file.name, sizeFormatted: formatBytes(file.size) });
    abortControllerRef.current = new AbortController();

    try {
      const result = await projectService.uploadProject(
        file,
        (percent) => {
          setProgress(percent);
          if (percent >= 100) {
            setPhase('processing');
          }
        },
        abortControllerRef.current.signal
      );
      setProgress(100);
      toast.success('Project uploaded successfully!');
      return result.data;
    } catch (err: any) {
      const status = err.response?.status;
      const serverMsg = err.response?.data?.error?.message;
      let displayError = 'Upload failed';

      if (status === 413) {
        displayError = 'File exceeds upload limit (1 GB). Please reduce ZIP size or configure MAX_UPLOAD_SIZE_MB on the server.';
      } else if (err.code === 'ERR_NETWORK' || err.message?.includes('Network Error')) {
        displayError = 'Cannot reach SafeStack backend. Please ensure the backend server is running and reachable.';
      } else if (err.code === 'ECONNABORTED' || err.message?.includes('timeout')) {
        displayError = 'Upload timed out. Try a smaller file or check your network connection.';
      } else if (serverMsg) {
        displayError = serverMsg;
      } else if (err.message) {
        displayError = err.message;
      }

      setError(displayError);
      toast.error(displayError);
      throw err;
    } finally {
      setUploading(false);
      setPhase('idle');
      abortControllerRef.current = null;
    }
  }, []);

  /**
   * Upload a folder: filters files client-side, creates ZIP archive, then uploads.
   */
  const uploadFolder = useCallback(async (files: File[]) => {
    if (files.length === 0) {
      const msg = 'Selected folder is empty';
      setError(msg);
      toast.error(msg);
      throw new Error(msg);
    }

    const totalRawSize = files.reduce((acc, f) => acc + (f.size || 0), 0);
    setUploading(true);
    setProgress(0);
    setPhase('zipping');
    setError(null);
    setFileDetails({ name: `${files.length} project files`, sizeFormatted: formatBytes(totalRawSize) });
    abortControllerRef.current = new AbortController();

    try {
      // Phase 1: Package files into ZIP (excluding node_modules, .git, etc.)
      const zipFile = await createZipFromFiles(
        files,
        (percent) => {
          // Zipping phase takes 0-50% of the progress bar
          setProgress(Math.round(percent * 0.5));
        },
        abortControllerRef.current.signal
      );

      // Phase 2: Upload the resulting ZIP archive
      setPhase('uploading');
      setFileDetails({ name: zipFile.name, sizeFormatted: formatBytes(zipFile.size) });
      const result = await projectService.uploadProject(
        zipFile,
        (percent) => {
          // Upload phase takes 50-100% of the progress bar
          setProgress(50 + Math.round(percent * 0.5));
          if (percent >= 100) {
            setPhase('processing');
          }
        },
        abortControllerRef.current.signal
      );

      setProgress(100);
      toast.success('Folder packaged and uploaded successfully!');
      return result.data;
    } catch (err: any) {
      const status = err.response?.status;
      const serverMsg = err.response?.data?.error?.message;
      let displayError = 'Folder upload failed';

      if (status === 413) {
        displayError = 'Folder archive exceeds upload limit (1 GB). Configure MAX_UPLOAD_SIZE_MB on the server.';
      } else if (err.code === 'ERR_NETWORK' || err.message?.includes('Network Error')) {
        displayError = 'Cannot reach SafeStack backend. Please ensure the backend is running and reachable.';
      } else if (err.code === 'ECONNABORTED' || err.message?.includes('timeout')) {
        displayError = 'Upload timed out. Try a smaller folder or check your network connection.';
      } else if (serverMsg) {
        displayError = serverMsg;
      } else if (err.message) {
        displayError = err.message;
      }

      setError(displayError);
      toast.error(displayError);
      throw err;
    } finally {
      setUploading(false);
      setPhase('idle');
      abortControllerRef.current = null;
    }
  }, []);

  return { uploading, progress, phase, fileDetails, error, clearError, cancelUpload, uploadProject, uploadFolder };
};
