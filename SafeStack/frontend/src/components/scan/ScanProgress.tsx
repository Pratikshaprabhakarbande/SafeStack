import { useEffect, useState } from 'react';
import { useScanPolling } from '../../hooks/useScanPolling';
import {
  Loader2,
  CheckCircle,
  AlertTriangle,
  Shield,
  Check,
  Clock,
  RefreshCw,
  AlertCircle,
  Database,
} from 'lucide-react';

interface ScanProgressProps {
  scanId: string;
  onScanComplete: () => void;
  onRetry?: () => void;
}

const ScanProgress = ({ scanId, onScanComplete, onRetry }: ScanProgressProps) => {
  const { scanStatus } = useScanPolling(scanId, true);
  const [hasCompleted, setHasCompleted] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  // Elapsed timer active while scanning
  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | null = null;
    if (scanStatus?.status === 'running' || scanStatus?.status === 'queued') {
      timer = setInterval(() => {
        setElapsedSeconds((prev) => prev + 1);
      }, 1000);
    }
    return () => {
      if (timer) clearInterval(timer);
    };
  }, [scanStatus?.status]);

  useEffect(() => {
    if (scanStatus?.status === 'completed' && !hasCompleted) {
      setHasCompleted(true);
      setTimeout(onScanComplete, 1200);
    }
  }, [scanStatus, hasCompleted, onScanComplete]);

  // Compute current progressive stage (1 to 5)
  const getStageIndex = (): number => {
    if (!scanStatus) return 0;
    if (scanStatus.status === 'completed') return 5;
    const stageStr = (scanStatus.currentStage || '').toLowerCase();
    if (stageStr.includes('preparing') || stageStr.includes('report')) return 4;
    if (stageStr.includes('combining') || stageStr.includes('deduplicating') || stageStr.includes('verifying')) return 3;
    if (stageStr.includes('checking') || stageStr.includes('osv') || stageStr.includes('audit') || stageStr.includes('querying')) return 2;
    if (stageStr.includes('extracting') || stageStr.includes('parsing')) return 1;
    return 0;
  };

  const currentStageIndex = getStageIndex();

  if (!scanStatus) {
    return (
      <div className="text-center py-12">
        <Loader2 className="w-12 h-12 text-primary-600 animate-spin mx-auto mb-4" />
        <p className="text-secondary-600">Initializing security scanner...</p>
      </div>
    );
  }

  const STAGES = [
    { title: 'Extract project dependencies', desc: 'Parsing package.json and lockfile manifests' },
    { title: 'Check npm security advisories', desc: 'Auditing direct & transitive dependencies' },
    { title: 'Check OSV vulnerability databases', desc: 'Querying high-speed Google OSV batch API' },
    { title: 'Combine and verify findings', desc: 'Deduplicating CVE/GHSA and calculating severity' },
    { title: 'Prepare security report', desc: 'Generating risk scores and remediation paths' },
  ];

  return (
    <div className="max-w-2xl mx-auto">
      <div className="bg-white rounded-lg shadow-lg p-8">
        <div className="text-center mb-8">
          {(scanStatus.status === 'running' || scanStatus.status === 'queued') && (
            <>
              <div className="relative inline-block mb-4">
                <Loader2 className="w-16 h-16 text-primary-600 animate-spin mx-auto" />
                <div className="absolute inset-0 flex items-center justify-center">
                  <Database className="w-6 h-6 text-primary-400" />
                </div>
              </div>

              <h3 className="text-2xl font-bold text-secondary-900 mb-2">
                Scanning Project Dependencies
              </h3>

              <div className="flex items-center justify-center space-x-3 mb-6">
                <p className="text-primary-700 font-medium text-sm bg-primary-50 py-1.5 px-4 rounded-full inline-block border border-primary-200">
                  {scanStatus.currentStage || 'Analyzing project dependencies...'}
                </p>
                <div className="inline-flex items-center space-x-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-secondary-100 text-secondary-700">
                  <Clock className="w-3.5 h-3.5 text-secondary-500" />
                  <span>Elapsed: {elapsedSeconds}s</span>
                </div>
              </div>

              {/* Per-Stage Progress Checklist */}
              <div className="space-y-3 text-left max-w-md mx-auto mb-6 bg-secondary-50 p-4 rounded-lg border border-secondary-200">
                {STAGES.map((stg, idx) => {
                  const stageNum = idx + 1;
                  const isDone = currentStageIndex > stageNum || scanStatus.status === 'completed';
                  const isCurrent = currentStageIndex === stageNum;
                  return (
                    <div key={idx} className="flex items-start space-x-3 text-sm">
                      <div className="mt-0.5 flex-shrink-0">
                        {isDone ? (
                          <div className="w-5 h-5 rounded-full bg-green-100 flex items-center justify-center text-green-600">
                            <Check className="w-3.5 h-3.5 stroke-[3]" />
                          </div>
                        ) : isCurrent ? (
                          <Loader2 className="w-5 h-5 text-primary-600 animate-spin" />
                        ) : (
                          <div className="w-5 h-5 rounded-full border-2 border-secondary-300" />
                        )}
                      </div>
                      <div className="flex-1">
                        <div
                          className={`font-medium ${
                            isDone
                              ? 'text-secondary-800'
                              : isCurrent
                              ? 'text-primary-700'
                              : 'text-secondary-400'
                          }`}
                        >
                          {stageNum}. {stg.title}
                        </div>
                        <div className="text-xs text-secondary-500">{stg.desc}</div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}

          {scanStatus.status === 'completed' && (
            <>
              <CheckCircle className="w-16 h-16 text-green-600 mx-auto mb-4" />
              <h3 className="text-2xl font-bold text-secondary-900 mb-2">
                Scan Complete
              </h3>
              <p className="text-secondary-600 mb-2">
                Found {scanStatus.vulnerableCount || 0} vulnerabilities across {scanStatus.totalDependencies || 'project'} dependencies
              </p>
              <div className="inline-flex items-center space-x-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-green-50 text-green-700 border border-green-200">
                <Clock className="w-3.5 h-3.5" />
                <span>Completed in {scanStatus.duration || elapsedSeconds} seconds</span>
              </div>
            </>
          )}

          {scanStatus.status === 'failed' && (
            <>
              <AlertTriangle className="w-16 h-16 text-red-600 mx-auto mb-4" />
              <h3 className="text-2xl font-bold text-secondary-900 mb-2">
                Scan Failed
              </h3>
              <p className="text-red-600 mb-6 max-w-md mx-auto text-sm">
                {scanStatus.errorMessage || 'An unexpected error occurred during security scanning.'}
              </p>
              {onRetry && (
                <button
                  type="button"
                  onClick={onRetry}
                  className="inline-flex items-center px-4 py-2 border border-transparent rounded-md shadow-sm text-sm font-medium text-white bg-primary-600 hover:bg-primary-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-primary-500"
                >
                  <RefreshCw className="w-4 h-4 mr-2" />
                  Retry Scan
                </button>
              )}
            </>
          )}
        </div>

        {/* Partial Results Banner */}
        {scanStatus.status === 'completed' && scanStatus.isPartial && (
          <div className="mb-6 p-4 rounded-lg bg-amber-50 border border-amber-200 text-left">
            <div className="flex items-start space-x-3">
              <AlertCircle className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
              <div>
                <h4 className="text-sm font-semibold text-amber-900">
                  Partial Security Results Notice
                </h4>
                <p className="text-xs text-amber-700 mt-1">
                  One of the advisory databases was temporarily unreachable. Available findings have been processed:
                </p>
                {scanStatus.warnings && scanStatus.warnings.length > 0 && (
                  <ul className="list-disc list-inside text-xs text-amber-700 mt-1 space-y-0.5">
                    {scanStatus.warnings.map((w, idx) => (
                      <li key={idx}>{w}</li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Severity Metrics Grid */}
        {scanStatus.status === 'completed' && (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="bg-red-50 rounded-lg p-4 text-center border border-red-100">
              <div className="text-3xl font-bold text-red-600">
                {scanStatus.criticalCount || 0}
              </div>
              <div className="text-sm font-medium text-red-700">Critical</div>
            </div>
            <div className="bg-orange-50 rounded-lg p-4 text-center border border-orange-100">
              <div className="text-3xl font-bold text-orange-600">
                {scanStatus.highCount || 0}
              </div>
              <div className="text-sm font-medium text-orange-700">High</div>
            </div>
            <div className="bg-yellow-50 rounded-lg p-4 text-center border border-yellow-100">
              <div className="text-3xl font-bold text-yellow-600">
                {scanStatus.mediumCount || 0}
              </div>
              <div className="text-sm font-medium text-yellow-700">Medium</div>
            </div>
            <div className="bg-blue-50 rounded-lg p-4 text-center border border-blue-100">
              <div className="text-3xl font-bold text-blue-600">
                {scanStatus.lowCount || 0}
              </div>
              <div className="text-sm font-medium text-blue-700">Low</div>
            </div>
          </div>
        )}

        <div className="mt-6 pt-6 border-t border-secondary-200">
          <div className="flex items-center justify-center text-sm text-secondary-500">
            <Shield className="w-4 h-4 mr-2" />
            <span>Scan ID: {scanId.substring(0, 8)}...</span>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ScanProgress;
