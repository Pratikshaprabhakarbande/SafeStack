import { useState, useEffect } from 'react';
import { scanService } from '../services/scanService';

export interface ScanStatus {
  scanId: string;
  status: 'queued' | 'running' | 'completed' | 'failed';
  currentStage?: string;
  totalDependencies?: number;
  vulnerableCount?: number;
  criticalCount?: number;
  highCount?: number;
  mediumCount?: number;
  lowCount?: number;
  fixableCount?: number;
  duration?: number;
  isPartial?: boolean;
  warnings?: string[];
  providers?: Record<string, any>;
  errorMessage?: string;
}

export const useScanPolling = (scanId: string | null, enabled: boolean = true) => {
  const [scanStatus, setScanStatus] = useState<ScanStatus | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!scanId || !enabled) return;

    let intervalId: ReturnType<typeof setInterval>;
    let timeoutId: ReturnType<typeof setTimeout>;
    let isCancelled = false;

    const poll = async () => {
      try {
        const result = await scanService.getScanStatus(scanId);
        if (!isCancelled) {
          setScanStatus(result.data);

          // Stop polling if completed or failed
          if (result.data.status === 'completed' || result.data.status === 'failed') {
            clearInterval(intervalId);
            clearTimeout(timeoutId);
            setLoading(false);
          }
        }
      } catch (error) {
        console.error('Polling error:', error);
      }
    };

    setLoading(true);
    poll(); // Initial poll
    intervalId = setInterval(poll, 1000); // Poll every 1 second for instant stage feedback

    // Safety timeout: 120 seconds max polling
    timeoutId = setTimeout(() => {
      if (!isCancelled) {
        clearInterval(intervalId);
        setLoading(false);
        setScanStatus((prev) =>
          prev && prev.status === 'running'
            ? {
                ...prev,
                status: 'failed',
                errorMessage: 'Scan operation timed out after 120 seconds. Please check server logs and retry.',
              }
            : prev
        );
      }
    }, 120000);

    return () => {
      isCancelled = true;
      clearInterval(intervalId);
      clearTimeout(timeoutId);
    };
  }, [scanId, enabled]);

  return { scanStatus, loading };
};
