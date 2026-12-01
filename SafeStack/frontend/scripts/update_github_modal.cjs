const fs = require('fs');
const file = 'C:/CybersecurityProject/SafeStack/frontend/src/components/project/GitHubConnectModal.tsx';
let content = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');

// 1. Add importPhase state and progressive stage updater
const target1 = `  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);`;

const replace1 = `  const [loading, setLoading] = useState(false);
  const [importPhase, setImportPhase] = useState<'idle' | 'validating' | 'importing' | 'extracting' | 'starting_scan'>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);`;

// 2. Enhance handleImport with stages and corrected error messages
const target2 = `    setLoading(true);
    setErrorMessage(null);
    try {
      toast('Cloning repository into isolated workspace...', { icon: '⏳' });
      const result = await projectService.importGitHubRepo(finalUrl, finalBranch);
      toast.success('Repository imported successfully!');
      onClose();
      onImportComplete(result.data.projectId);
    } catch (error: any) {
      let msg = error.response?.data?.error?.message;

      if (!msg) {
        if (error.code === 'ERR_NETWORK' || error.message?.includes('Network Error')) {
          msg = 'Unable to reach SafeStack backend. Please ensure the backend is running on port 3001.';
        } else if (error.code === 'ECONNABORTED' || error.message?.includes('timeout')) {
          msg = 'Repository clone timed out. Please check repository size or network connectivity.';
        } else {
          msg = error.message || 'Failed to import repository';
        }
      }

      setErrorMessage(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }`;

const replace2 = `    setLoading(true);
    setImportPhase('validating');
    setErrorMessage(null);

    try {
      // Step 1: Validating URL
      await new Promise((r) => setTimeout(r, 200));
      setImportPhase('importing');

      // Step 2: Triggering Shallow Clone
      const importPromise = projectService.importGitHubRepo(finalUrl, finalBranch);
      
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
    }`;

// 3. Update the button text to show current progressive stage
const target3 = `            <button
              onClick={() => handleImport()}
              disabled={loading || !repoUrl.trim()}
              className="w-full py-3 bg-primary-600 hover:bg-primary-700 text-white rounded-lg font-semibold transition disabled:opacity-50 flex items-center justify-center space-x-2"
            >
              {loading ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  <span>Cloning into isolated workspace...</span>
                </>
              ) : (
                <>
                  <span>Import & Start Security Scan</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>`;

const replace3 = `            <button
              onClick={() => handleImport()}
              disabled={loading || !repoUrl.trim()}
              className="w-full py-3 bg-primary-600 hover:bg-primary-700 text-white rounded-lg font-semibold transition disabled:opacity-50 flex items-center justify-center space-x-2 shadow-sm"
            >
              {loading ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin text-white" />
                  <span className="font-medium">
                    {importPhase === 'validating' && 'Validating Repository URL…'}
                    {importPhase === 'importing' && 'Importing Repository (Shallow Clone)…'}
                    {importPhase === 'extracting' && 'Extracting Dependencies & Manifests…'}
                    {importPhase === 'starting_scan' && 'Initiating Security Scan…'}
                  </span>
                </>
              ) : (
                <>
                  <span>Import & Start Security Scan</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>`;

if (!content.includes(target1) || !content.includes(target2) || !content.includes(target3)) {
  console.error('Target not found in GitHubConnectModal.tsx');
  process.exit(1);
}

content = content.replace(target1, replace1).replace(target2, replace2).replace(target3, replace3);
fs.writeFileSync(file, content, 'utf8');
console.log('Successfully updated GitHubConnectModal.tsx with progressive import stages!');

