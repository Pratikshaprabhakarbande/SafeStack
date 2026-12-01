import { useState, useRef, useEffect } from 'react';
import { Github, X, Loader2, GitBranch, Shield, ArrowRight, AlertCircle, StopCircle } from 'lucide-react';
import { projectService } from '../../services/projectService';
import toast from 'react-hot-toast';

interface GitHubConnectModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImportComplete: (projectId: string) => void;
}

const DEMO_REPOSITORIES = [
  {
    name: 'Pratikshaprabhakarbande/SafeStack',
    url: 'https://github.com/Pratikshaprabhakarbande/SafeStack',
    branch: 'main',
    desc: '⭐ SafeStack — connect your own repo for full GitHub PR demo',
    highlight: true,
  },
  {
    name: 'expressjs/express',
    url: 'https://github.com/expressjs/express',
    branch: 'master',
    desc: 'Fast, unopinionated, minimalist web framework for Node.js',
    highlight: false,
  },
  {
    name: 'lodash/lodash',
    url: 'https://github.com/lodash/lodash',
    branch: 'main',
    desc: 'Modern JavaScript utility library delivering modularity & performance',
    highlight: false,
  },
];

export const GitHubConnectModal = ({
  isOpen,
  onClose,
  onImportComplete,
}: GitHubConnectModalProps) => {
  const [repoUrl, setRepoUrl] = useState('');
  const [branch, setBranch] = useState('main');
  const [loading, setLoading] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [importPhase, setImportPhase] = useState<'idle' | 'validating' | 'importing' | 'extracting' | 'starting_scan'>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const timerRef = useRef<any>(null);

  useEffect(() => {
    if (loading) {
      setElapsedSeconds(0);
      timerRef.current = setInterval(() => {
        setElapsedSeconds((prev) => prev + 1);
      }, 1000);
    } else {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [loading]);

  if (!isOpen) return null;

  const handleCancel = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setLoading(false);
    setImportPhase('idle');
    toast('Repository import cancelled', { icon: '🛑' });
  };

  const handleImport = async (urlToUse?: string, branchToUse?: string) => {
    const finalUrl = (urlToUse || repoUrl).trim();
    const finalBranch = (branchToUse || branch).trim() || 'main';

    if (!finalUrl) {
      toast.error('Please enter a GitHub repository URL');
      return;
    }

    setLoading(true);
    setImportPhase('validating');
    setErrorMessage(null);
    abortControllerRef.current = new AbortController();

    try {
      // Step 1: Validating URL
      await new Promise((r) => setTimeout(r, 200));
      setImportPhase('importing');

      // Step 2: Triggering Shallow Clone with cancellation signal
      const importPromise = projectService.importGitHubRepo(
        finalUrl,
        finalBranch,
        abortControllerRef.current.signal
      );
      
      // Step 3: Transition to extracting dependencies when clone is running
      const extractTimer = setTimeout(() => {
        setImportPhase('extracting');
      }, 1800);

      const result = await importPromise;
      clearTimeout(extractTimer);

      // Step 4: Starting security scan transition
      setImportPhase('starting_scan');
      toast.success('Repository imported successfully! Initiating security scan...');
      await new Promise((r) => setTimeout(r, 400));

      onClose();
      onImportComplete(result.data.projectId);
    } catch (error: any) {
      if (error.name === 'CanceledError' || error.code === 'ERR_CANCELED') {
        return; // Handled by handleCancel
      }

      let msg = error.response?.data?.error?.message;

      if (!msg) {
        if (error.code === 'ERR_NETWORK' || error.message?.includes('Network Error')) {
          msg = 'Unable to reach SafeStack backend. Please ensure the backend is running and reachable.';
        } else if (error.code === 'ECONNABORTED' || error.message?.includes('timeout')) {
          msg = 'Repository clone timed out. SafeStack enforces a 45s limit to prevent infinite hangs on large repositories.';
        } else {
          msg = error.message || 'Failed to import repository';
        }
      }

      setErrorMessage(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
      setImportPhase('idle');
      abortControllerRef.current = null;
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="bg-white rounded-xl shadow-2xl max-w-xl w-full overflow-hidden border border-secondary-200">
        {/* Header */}
        <div className="bg-gradient-to-r from-gray-900 to-gray-800 p-6 text-white flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <div className="p-2 bg-gray-700/50 rounded-lg">
              <Github className="w-6 h-6 text-white" />
            </div>
            <div>
              <h2 className="text-xl font-bold">Connect GitHub Repository</h2>
              <p className="text-sm text-gray-300">
                Clone into an isolated SafeStack workspace
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            disabled={loading}
            className="text-gray-400 hover:text-white transition p-1"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 space-y-6">
          {errorMessage && (
            <div className="p-3.5 bg-red-50 border border-red-200 rounded-lg flex items-start space-x-3 text-sm text-red-700 animate-fadeIn">
              <AlertCircle className="w-5 h-5 text-red-500 shrink-0 mt-0.5" />
              <div className="flex-1">
                <p className="font-semibold text-red-800">Import Failed</p>
                <p className="text-red-700 mt-0.5 leading-relaxed">{errorMessage}</p>
              </div>
            </div>
          )}

          <div className="space-y-4">
            <div>
              <label className="block text-sm font-semibold text-secondary-800 mb-1">
                Repository URL or Owner/Repo
              </label>
              <input
                type="text"
                placeholder="e.g. https://github.com/owner/repository"
                value={repoUrl}
                onChange={(e) => setRepoUrl(e.target.value)}
                disabled={loading}
                className="w-full px-4 py-2.5 border border-secondary-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none transition font-mono text-sm"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-secondary-800 mb-1">
                Branch (optional)
              </label>
              <div className="relative">
                <GitBranch className="w-4 h-4 text-secondary-400 absolute left-3 top-3" />
                <input
                  type="text"
                  placeholder="main"
                  value={branch}
                  onChange={(e) => setBranch(e.target.value)}
                  disabled={loading}
                  className="w-full pl-9 pr-4 py-2 border border-secondary-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none transition text-sm"
                />
              </div>
            </div>

            <button
              onClick={() => handleImport()}
              disabled={loading || !repoUrl.trim()}
              className="w-full py-3 bg-primary-600 hover:bg-primary-700 text-white rounded-lg font-semibold transition disabled:opacity-50 flex items-center justify-center space-x-2 shadow-sm"
            >
              {loading ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin text-white" />
                  <span className="font-medium">
                    {importPhase === 'validating' && `Validating Repository URL… (${elapsedSeconds}s)`}
                    {importPhase === 'importing' && `Importing Repository (Shallow Clone)… (${elapsedSeconds}s)`}
                    {importPhase === 'extracting' && `Extracting Dependencies & Manifests… (${elapsedSeconds}s)`}
                    {importPhase === 'starting_scan' && `Initiating Security Scan… (${elapsedSeconds}s)`}
                  </span>
                </>
              ) : (
                <>
                  <span>Import & Start Security Scan</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>

            {loading && (
              <button
                type="button"
                onClick={handleCancel}
                className="w-full py-2 bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 rounded-lg text-xs font-semibold transition flex items-center justify-center space-x-1.5"
              >
                <StopCircle className="w-4 h-4 text-red-600" />
                <span>Cancel Clone & Import</span>
              </button>
            )}
          </div>

          {/* Quick Demo Repositories */}
          <div className="pt-4 border-t border-secondary-200">
            <h3 className="text-xs font-bold uppercase tracking-wider text-secondary-500 mb-3">
              Quick Connect — Repository
            </h3>
            <div className="space-y-2">
              {DEMO_REPOSITORIES.map((demo) => (
                <button
                  key={demo.name}
                  onClick={() => {
                    setRepoUrl(demo.url);
                    setBranch(demo.branch);
                    handleImport(demo.url, demo.branch);
                  }}
                  disabled={loading}
                  className={`w-full text-left p-3 rounded-lg border transition flex items-center justify-between group ${
                    demo.highlight
                      ? 'border-primary-400 bg-primary-50 hover:bg-primary-100 ring-1 ring-primary-300'
                      : 'border-secondary-200 hover:border-primary-400 hover:bg-primary-50/50'
                  }`}
                >
                  <div>
                    <div className={`font-semibold text-sm ${demo.highlight ? 'text-primary-800' : 'text-secondary-900 group-hover:text-primary-700'}`}>
                      {demo.name}
                    </div>
                    <div className="text-xs text-secondary-500">
                      {demo.desc}
                    </div>
                  </div>
                  <span className={`text-xs px-2 py-1 rounded font-mono ${demo.highlight ? 'bg-primary-200 text-primary-800' : 'bg-secondary-100 text-secondary-700'}`}>
                    {demo.branch}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Safety Rule Card */}
          <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 flex items-start space-x-2.5 text-xs text-blue-900">
            <Shield className="w-4 h-4 text-blue-600 flex-shrink-0 mt-0.5" />
            <div>
              <strong>SafeStack Safety Guarantee:</strong> Cloned repositories are strictly isolated in a sandbox workspace. SafeStack never pushes or modifies your original repository without your explicit action.
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
