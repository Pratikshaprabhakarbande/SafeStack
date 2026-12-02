import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  Shield,
  Github,
  Upload,
  ArrowLeft,
  Loader2,
  RefreshCw,
  AlertTriangle,
  CheckCircle,
  ExternalLink,
  GitBranch,
  Calendar,
  Layers,
  Wrench,
  Sparkles,
  ChevronRight,
  HelpCircle,
} from 'lucide-react';
import ProjectUpload from '../components/project/ProjectUpload';
import ScanProgress from '../components/scan/ScanProgress';
import { GitHubConnectModal } from '../components/project/GitHubConnectModal';
import { FixWorkflowModal } from '../components/fix/FixWorkflowModal';
import { Tooltip } from '../components/common/Tooltip';
import { ProjectListSkeleton, VulnerabilityListSkeleton } from '../components/common/Skeleton';
import { QuickGuideModal } from '../components/common/QuickGuideModal';
import { SecurityScoreGauge } from '../components/common/SecurityScoreGauge';
import { SafeMarkdown } from '../components/common/SafeMarkdown';
import { scanService } from '../services/scanService';
import { projectService } from '../services/projectService';
import { fixService } from '../services/fixService';
import { vulnerabilityService } from '../services/vulnerabilityService';
import toast from 'react-hot-toast';

type DashboardView = 'selection' | 'upload' | 'scanning';

export const Dashboard = () => {
  const [view, setView] = useState<DashboardView>(() => {
    const params = new URLSearchParams(window.location.search);
    const viewParam = params.get('view');
    if (viewParam === 'upload' || viewParam === 'selection' || viewParam === 'scanning') {
      return viewParam as DashboardView;
    }
    return 'selection';
  });
  const [currentScanId, setCurrentScanId] = useState<string | null>(null);
  const [projects, setProjects] = useState<any[]>([]);
  const [loadingProjects, setLoadingProjects] = useState(false);
  const [isGitHubModalOpen, setIsGitHubModalOpen] = useState(false);
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [vulnerabilities, setVulnerabilities] = useState<any[]>([]);
  const [loadingVulnerabilities, setLoadingVulnerabilities] = useState(false);
  const [selectedVulnerabilityForFix, setSelectedVulnerabilityForFix] = useState<any | null>(null);
  const [generatingAiId, setGeneratingAiId] = useState<string | null>(null);
  const [isGuideOpen, setIsGuideOpen] = useState(false);
  const [integrationStatus, setIntegrationStatus] = useState<{
    github: { configured: boolean; authenticated: boolean; login?: string; error?: string };
    gemini: { configured: boolean };
  } | null>(null);

  useEffect(() => {
    loadProjects();
    loadIntegrationStatus();
  }, []);

  const loadIntegrationStatus = async () => {
    try {
      const res = await fixService.getIntegrationStatus();
      setIntegrationStatus(res.data);
    } catch (err) {
      console.error('Failed to load integration status:', err);
    }
  };

  const loadProjects = async () => {
    setLoadingProjects(true);
    try {
      const result = await projectService.getProjects();
      const loadedProjects = result.data || [];
      setProjects(loadedProjects);
      setSelectedProjectId((prevId) => {
        if (prevId && loadedProjects.some((p: any) => p._id === prevId)) {
          return prevId;
        }
        const urlProjectId = new URLSearchParams(window.location.search).get('projectId');
        if (urlProjectId && loadedProjects.some((p: any) => p._id === urlProjectId)) {
          return urlProjectId;
        }
        const firstScanned = loadedProjects.find(
          (p: any) => p.latestCompletedScan || p.latestScan?.status === 'completed'
        );
        return (firstScanned || loadedProjects[0])?._id ?? null;
      });
    } catch (error) {
      console.error('Failed to load projects:', error);
    } finally {
      setLoadingProjects(false);
    }
  };

  const selectedProject = projects.find((p) => p._id === selectedProjectId) || projects[0];
  const latestScan = selectedProject?.latestScan;
  const latestCompletedScan =
    selectedProject?.latestCompletedScan ||
    (latestScan?.status === 'completed' ? latestScan : null);

  // Derive which scan to display:
  // If latest scan is completed, show it. If latest scan is running/failed,
  // display the latest completed scan if available so historical data remains visible,
  // but clearly flag the current running/failed state.
  const scanToDisplay = latestCompletedScan || latestScan;
  const isScanRunning = latestScan?.status === 'running' || latestScan?.status === 'queued';
  const isLatestScanFailed = latestScan?.status === 'failed';

  // Load vulnerabilities for selected project's scan
  useEffect(() => {
    if (scanToDisplay?._id && scanToDisplay?.status === 'completed') {
      loadVulnerabilities(scanToDisplay._id);
    } else {
      setVulnerabilities([]);
    }
  }, [scanToDisplay?._id, scanToDisplay?.status]);

  const loadVulnerabilities = async (scanId: string) => {
    setLoadingVulnerabilities(true);
    try {
      const result = await scanService.getScanResults(scanId);
      setVulnerabilities(result.data?.vulnerabilities || []);
    } catch (err) {
      console.error('Failed to load vulnerabilities:', err);
      toast.error('Failed to load vulnerability details');
      setVulnerabilities([]);
    } finally {
      setLoadingVulnerabilities(false);
    }
  };

  // Derive all metrics consistently from the active displayed scan and loaded vulnerabilities
  // If vulnerabilities have loaded from DB, prefer their direct count so UI cards exactly equal the table length!
  const hasLoadedVulns = vulnerabilities.length > 0;

  const displayTotal = hasLoadedVulns
    ? vulnerabilities.length
    : (scanToDisplay?.vulnerableCount ?? 0);

  const displayCritical = hasLoadedVulns
    ? vulnerabilities.filter((v: any) => v.severity === 'critical').length
    : (scanToDisplay?.criticalCount ?? 0);

  const displayHigh = hasLoadedVulns
    ? vulnerabilities.filter((v: any) => v.severity === 'high').length
    : (scanToDisplay?.highCount ?? 0);

  const displayMedium = hasLoadedVulns
    ? vulnerabilities.filter((v: any) => v.severity === 'medium').length
    : (scanToDisplay?.mediumCount ?? 0);

  const displayLow = hasLoadedVulns
    ? vulnerabilities.filter((v: any) => v.severity === 'low').length
    : (scanToDisplay?.lowCount ?? 0);

  const displayFixable = hasLoadedVulns
    ? vulnerabilities.filter((v: any) => v.hasFixAvailable).length
    : (scanToDisplay?.fixableCount ?? 0);

  const handleProjectImported = async (projectId: string) => {
    toast.success('Starting security scan...');
    try {
      const result = await scanService.createScan(projectId);
      setCurrentScanId(result.data.scanId);
      setView('scanning');
      await loadProjects();
      setSelectedProjectId(projectId);
    } catch (error: any) {
      toast.error('Failed to start scan');
      console.error(error);
    }
  };

  const handleScanComplete = async () => {
    if (currentScanId) {
      await loadProjects();
      setView('selection');
      toast.success('Scan complete! Viewing security posture.');
    }
  };

  const startScan = async (projectId: string) => {
    try {
      const result = await scanService.createScan(projectId);
      setCurrentScanId(result.data.scanId);
      setView('scanning');
      toast.success('Security scan initiated!');
    } catch (error: any) {
      toast.error(error.response?.data?.error?.message || 'Failed to start scan');
    }
  };

  const handleGenerateAiExplanation = async (vulnId: string) => {
    setGeneratingAiId(vulnId);
    try {
      const res = await vulnerabilityService.generateExplanation(vulnId);
      setVulnerabilities((prev) =>
        prev.map((v) =>
          v._id === vulnId
            ? {
                ...v,
                aiExplanation: res.data.explanation,
                aiExplanationStructured: res.data.structured,
                aiExplanationSource: res.data.source,
                aiExplanationModel: res.data.model,
                aiExplanationGenerated: true,
              }
            : v
        )
      );
      toast.success('AI explanation generated!');
    } catch (err) {
      toast.error('Failed to generate AI explanation');
    } finally {
      setGeneratingAiId(null);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-50">
      {/* Header */}
      <header className="bg-white shadow-sm border-b border-secondary-200 sticky top-0 z-40">
        <nav className="max-w-7xl mx-auto px-4 py-3.5 sm:px-6 lg:px-8 flex items-center justify-between">
          <div className="flex items-center space-x-4">
            <Link to="/" className="flex items-center space-x-2">
              <Shield className="w-8 h-8 text-primary-600" />
              <span className="text-2xl font-bold text-secondary-900">SafeStack</span>
            </Link>
            <span className="hidden sm:inline-block px-2.5 py-1 bg-secondary-100 text-secondary-700 rounded-md text-xs font-semibold">
              Software Supply-Chain Platform
            </span>
          </div>

          {/* Guide & Help Button */}
          <button
            onClick={() => setIsGuideOpen(true)}
            className="flex items-center space-x-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-secondary-100 hover:bg-secondary-200 text-secondary-700 border border-secondary-200 transition"
            title="SafeStack In-App User Guide"
            aria-label="Open User Guide"
          >
            <HelpCircle className="w-3.5 h-3.5 text-primary-600" />
            <span className="hidden sm:inline">Guide</span>
          </button>

          {/* Integration Status Badge */}
          <div className="flex items-center space-x-3">
            {integrationStatus && (
              <div
                className={`hidden md:flex items-center space-x-2 px-3 py-1.5 rounded-full text-xs font-semibold border ${integrationStatus.github.authenticated
                  ? 'bg-green-50 text-green-800 border-green-200'
                  : integrationStatus.github.configured
                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                    : 'bg-secondary-100 text-secondary-700 border-secondary-200'
                  }`}
                title={
                  integrationStatus.github.authenticated
                    ? `Authenticated with GitHub as @${integrationStatus.github.login}`
                    : integrationStatus.github.configured
                      ? `GitHub Auth Failed: ${integrationStatus.github.error || 'Invalid or expired token'}`
                      : 'GitHub integration is optional. Configure GITHUB_TOKEN in .env or connect your account to enable live PR creation.'
                }
              >
                <Github className="w-3.5 h-3.5" />
                {integrationStatus.github.authenticated ? (
                  <span>Connected as @{integrationStatus.github.login}</span>
                ) : integrationStatus.github.configured ? (
                  <span className="flex items-center space-x-1">
                    <AlertTriangle className="w-3 h-3 text-amber-600" />
                    <span>GitHub Auth Issue</span>
                  </span>
                ) : (
                  <span className="text-secondary-600">GitHub: Optional (Not Configured)</span>
                )}
              </div>
            )}

            {view !== 'selection' && (
              <button
                onClick={() => setView('selection')}
                className="flex items-center space-x-1.5 text-secondary-600 hover:text-secondary-900 transition text-sm font-semibold"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Dashboard</span>
              </button>
            )}
          </div>
        </nav>
      </header>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-4 py-8 sm:px-6 lg:px-8">
        {view === 'selection' && (
          <div className="space-y-8">
            {/* Top Hero / Action Bar */}
            <div className="bg-white rounded-xl shadow-sm border border-secondary-200 p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <h1 className="text-2xl font-extrabold text-secondary-900">
                  Security Overview & Automated Fix Dashboard
                </h1>
                <p className="text-sm text-secondary-600 mt-1">
                  Connect GitHub repositories, run supply-chain vulnerability scans, inspect AI rationale, and apply automated fixes.
                </p>
              </div>

              <div className="flex items-center space-x-3">
                <button
                  onClick={() => setIsGitHubModalOpen(true)}
                  className="px-4 py-2.5 bg-gray-900 hover:bg-black text-white rounded-lg text-sm font-bold transition flex items-center space-x-2 shadow-sm"
                >
                  <Github className="w-4 h-4" />
                  <span>Connect GitHub</span>
                </button>

                <button
                  onClick={() => setView('upload')}
                  className="px-4 py-2.5 bg-primary-600 hover:bg-primary-700 text-white rounded-lg text-sm font-bold transition flex items-center space-x-2 shadow-sm"
                >
                  <Upload className="w-4 h-4" />
                  <span>Upload Project ZIP</span>
                </button>
              </div>
            </div>

            {/* Selected Project Security Metrics & Status Panel */}
            {selectedProject && (
              <div className="bg-white rounded-xl shadow-md border border-secondary-200 overflow-hidden">
                <div className="p-6 bg-gradient-to-r from-secondary-900 via-indigo-950 to-slate-900 text-white flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div>
                    <div className="flex items-center space-x-3">
                      <h2 className="text-2xl font-bold">{selectedProject.name}</h2>
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-white/20 text-white uppercase tracking-wider">
                        {selectedProject.type}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-4 text-xs text-secondary-300 mt-2 font-mono">
                      <span className="flex items-center space-x-1">
                        <GitBranch className="w-3.5 h-3.5 text-primary-400" />
                        <span>Branch: {selectedProject.defaultBranch || 'main'}</span>
                      </span>
                      <span className="flex items-center space-x-1">
                        <Calendar className="w-3.5 h-3.5 text-primary-400" />
                        <span>
                          {isScanRunning ? (
                            'Scanning in progress...'
                          ) : isLatestScanFailed ? (
                            `Latest scan failed (${new Date(latestScan.completedAt || latestScan.createdAt).toLocaleString()})`
                          ) : scanToDisplay?.completedAt ? (
                            `Last Scan: ${new Date(scanToDisplay.completedAt).toLocaleString()}`
                          ) : (
                            'Not scanned yet'
                          )}
                        </span>
                      </span>
                      <span className="flex items-center space-x-1">
                        <Layers className="w-3.5 h-3.5 text-primary-400" />
                        <span>Dependencies: {scanToDisplay?.totalDependencies || latestScan?.totalDependencies || 0}</span>
                      </span>
                    </div>
                  </div>

                  {/* Security Health Score Gauge */}
                  <div className="flex items-center space-x-4">
                    <SecurityScoreGauge
                      critical={displayCritical}
                      high={displayHigh}
                      medium={displayMedium}
                      low={displayLow}
                      isScanned={!!scanToDisplay && scanToDisplay.status === 'completed'}
                    />

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        onClick={() => startScan(selectedProject._id)}
                        className="px-4 py-2 bg-primary-600 hover:bg-primary-500 text-white rounded-lg text-xs font-bold transition flex items-center space-x-1.5 shadow"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>{scanToDisplay ? 'Re-scan Project' : 'Scan Project'}</span>
                      </button>
                      {scanToDisplay && scanToDisplay.status === 'completed' && (
                        <Link
                          to={`/scan/${scanToDisplay._id}/results`}
                          className="px-4 py-2 bg-white text-secondary-900 hover:bg-secondary-100 rounded-lg text-xs font-bold transition flex items-center space-x-1.5 shadow"
                        >
                          <span>Full Report</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </Link>
                      )}
                    </div>
                  </div>
                </div>

                {/* Metrics Breakdown */}
                <div className="p-6 bg-white border-b border-secondary-200">
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-secondary-500">
                      Security Vulnerability Breakdown
                    </h3>
                    <span className="text-xs text-secondary-400">Hover metrics for severity definitions</span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 text-center">
                    <div className="bg-secondary-50 border border-secondary-200 rounded-lg p-3.5">
                      <div className="text-2xl font-extrabold text-secondary-900">
                        {displayTotal}
                      </div>
                      <div className="text-xs text-secondary-500 font-semibold mt-1">
                        <Tooltip content="Total unique unpatched vulnerabilities discovered across npm audit and OSV databases">
                          Total
                        </Tooltip>
                      </div>
                    </div>

                    <div className="bg-red-50 border border-red-200 rounded-lg p-3.5">
                      <div className="text-2xl font-extrabold text-red-600">
                        {displayCritical}
                      </div>
                      <div className="text-xs text-red-700 font-semibold mt-1">
                        <Tooltip content="Immediate exploit threat (CVSS 9.0–10.0): Remote code execution or total system takeover">
                          Critical
                        </Tooltip>
                      </div>
                    </div>

                    <div className="bg-orange-50 border border-orange-200 rounded-lg p-3.5">
                      <div className="text-2xl font-extrabold text-orange-600">
                        {displayHigh}
                      </div>
                      <div className="text-xs text-orange-700 font-semibold mt-1">
                        <Tooltip content="High risk (CVSS 7.0–8.9): Privilege escalation, unauthorized access, or sensitive data leakage">
                          High
                        </Tooltip>
                      </div>
                    </div>

                    <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-3.5">
                      <div className="text-2xl font-extrabold text-yellow-600">
                        {displayMedium}
                      </div>
                      <div className="text-xs text-yellow-700 font-semibold mt-1">
                        <Tooltip content="Medium risk (CVSS 4.0–6.9): Denial of service, CSRF, or conditional security bypass">
                          Medium
                        </Tooltip>
                      </div>
                    </div>

                    <div className="bg-blue-50 border border-blue-200 rounded-lg p-3.5">
                      <div className="text-2xl font-extrabold text-blue-600">
                        {displayLow}
                      </div>
                      <div className="text-xs text-blue-700 font-semibold mt-1">
                        <Tooltip content="Low risk (CVSS 0.1–3.9): Minor informational or difficult-to-exploit issues">
                          Low
                        </Tooltip>
                      </div>
                    </div>

                    <div className="bg-green-50 border border-green-200 rounded-lg p-3.5">
                      <div className="text-2xl font-extrabold text-green-600">
                        {displayFixable}
                      </div>
                      <div className="text-xs text-green-700 font-semibold mt-1">
                        <Tooltip content="SafeStack identified a verified safe semver upgrade version with zero breaking changes">
                          Fixable
                        </Tooltip>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Vulnerabilities & Safe Automated Fix Section */}
                <div className="p-6">
                  <div className="flex items-center justify-between mb-4">
                    <div>
                      <h3 className="text-lg font-bold text-secondary-900">
                        Detected Vulnerabilities & Fix Pipeline
                      </h3>
                      <p className="text-xs text-secondary-500">
                        Inspect AI rationale and trigger branch-isolated fixes with automated test runner and GitHub PR creation.
                      </p>
                    </div>
                    {scanToDisplay && scanToDisplay.status === 'completed' && (
                      <span className="text-xs font-mono font-semibold text-secondary-500">
                        {vulnerabilities.length} items detected
                      </span>
                    )}
                  </div>

                  {loadingVulnerabilities ? (
                    <VulnerabilityListSkeleton />
                  ) : !scanToDisplay ? (
                    <div className="text-center py-8 bg-secondary-50 border border-dashed border-secondary-300 rounded-lg">
                      <Shield className="w-8 h-8 text-secondary-400 mx-auto mb-2" />
                      <p className="text-sm font-semibold text-secondary-700 mb-2">
                        Project not scanned yet
                      </p>
                      <button
                        onClick={() => startScan(selectedProject._id)}
                        className="px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white rounded-lg text-xs font-bold transition shadow-sm"
                      >
                        Run Security Scan Now
                      </button>
                    </div>
                  ) : scanToDisplay.status === 'failed' ? (
                    <div className="text-center py-8 bg-amber-50 border border-amber-200 rounded-lg">
                      <AlertTriangle className="w-8 h-8 text-amber-600 mx-auto mb-2" />
                      <p className="text-sm font-bold text-amber-900">Scan Failed</p>
                      <p className="text-xs text-amber-700 mb-3">
                        {scanToDisplay.errorMessage || 'Scan could not complete. Check dependencies or retry.'}
                      </p>
                      <button
                        onClick={() => startScan(selectedProject._id)}
                        className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-xs font-bold transition shadow-sm"
                      >
                        Retry Security Scan
                      </button>
                    </div>
                  ) : scanToDisplay.status === 'running' || scanToDisplay.status === 'queued' ? (
                    <div className="text-center py-8 bg-blue-50 border border-blue-200 rounded-lg">
                      <Loader2 className="w-8 h-8 text-blue-600 animate-spin mx-auto mb-2" />
                      <p className="text-sm font-bold text-blue-900">Scan in Progress...</p>
                      <p className="text-xs text-blue-700">Analyzing project dependencies and lockfiles.</p>
                    </div>
                  ) : scanToDisplay.vulnerableCount > 0 && vulnerabilities.length === 0 ? (
                    <div className="text-center py-8 bg-amber-50 border border-amber-200 rounded-lg">
                      <AlertTriangle className="w-8 h-8 text-amber-600 mx-auto mb-2" />
                      <p className="text-sm font-bold text-amber-900">
                        {scanToDisplay.vulnerableCount} Vulnerabilities Detected
                      </p>
                      <p className="text-xs text-amber-700 mb-3">
                        Vulnerability details could not be loaded from server.
                      </p>
                      <button
                        onClick={() => loadVulnerabilities(scanToDisplay._id)}
                        className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-xs font-bold transition shadow-sm"
                      >
                        Retry Loading Vulnerabilities
                      </button>
                    </div>
                  ) : vulnerabilities.length === 0 ? (
                    <div className="text-center py-8 bg-green-50 border border-green-200 rounded-lg">
                      <CheckCircle className="w-8 h-8 text-green-600 mx-auto mb-2" />
                      <p className="text-sm font-bold text-green-900">No vulnerabilities detected!</p>
                      <p className="text-xs text-green-700">Your supply-chain dependencies are secure.</p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {vulnerabilities.map((vuln) => (
                        <div
                          key={vuln._id}
                          className="border border-secondary-200 hover:border-secondary-300 rounded-lg p-4 bg-white transition space-y-3"
                        >
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <div className="flex items-center space-x-3">
                              <span
                                className={`px-2.5 py-0.5 rounded-full text-xs font-bold uppercase tracking-wider border ${vuln.severity === 'critical'
                                  ? 'bg-red-100 text-red-900 border-red-200'
                                  : vuln.severity === 'high'
                                    ? 'bg-orange-100 text-orange-900 border-orange-200'
                                    : vuln.severity === 'medium'
                                      ? 'bg-amber-100 text-amber-900 border-amber-200'
                                      : 'bg-sky-100 text-sky-900 border-sky-200'
                                  }`}
                              >
                                {vuln.severity}
                              </span>
                              <span className="font-bold text-secondary-900 text-base">
                                {vuln.packageName}
                              </span>
                              <div className="flex items-center space-x-1.5 text-xs text-secondary-600 font-mono">
                                <span>{vuln.currentVersion}</span>
                                {vuln.recommendedVersion && (
                                  <>
                                    <ChevronRight className="w-3.5 h-3.5 text-secondary-400" />
                                    <span className="text-green-600 font-bold bg-green-50 px-1.5 py-0.5 rounded">
                                      {vuln.recommendedVersion}
                                    </span>
                                  </>
                                )}
                              </div>
                            </div>

                            {/* Fix Action Buttons */}
                            <div className="flex items-center space-x-2">
                              {!vuln.aiExplanationGenerated && (
                                <button
                                  onClick={() => handleGenerateAiExplanation(vuln._id)}
                                  disabled={generatingAiId === vuln._id}
                                  className="px-3 py-1.5 bg-secondary-100 hover:bg-secondary-200 text-secondary-800 rounded text-xs font-bold transition flex items-center space-x-1"
                                >
                                  {generatingAiId === vuln._id ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin text-primary-600" />
                                  ) : (
                                    <Sparkles className="w-3.5 h-3.5 text-yellow-600" />
                                  )}
                                  <span>AI Explain</span>
                                </button>
                              )}

                              {vuln.hasFixAvailable ? (
                                <button
                                  onClick={() => setSelectedVulnerabilityForFix(vuln)}
                                  className="px-3.5 py-1.5 bg-green-600 hover:bg-green-700 text-white rounded text-xs font-bold transition flex items-center space-x-1 shadow-sm"
                                  title={`Automated safe semver upgrade to ${vuln.recommendedVersion || 'compatible version'}`}
                                >
                                  <Wrench className="w-3.5 h-3.5" />
                                  <span>Apply Safe Fix</span>
                                </button>
                              ) : vuln.fixEligibility === 'breaking_change' ? (
                                <span
                                  className="px-2.5 py-1.5 bg-amber-50 text-amber-800 rounded text-xs font-semibold flex items-center space-x-1 border border-amber-200 cursor-help"
                                  title="Requires major version upgrade. Manual review recommended to avoid breaking changes."
                                >
                                  <AlertTriangle className="w-3 h-3 text-amber-500" />
                                  <span>Breaking Change</span>
                                </span>
                              ) : vuln.fixEligibility === 'manual_review_required' ? (
                                <span
                                  className="px-2.5 py-1.5 bg-secondary-100 text-secondary-600 rounded text-xs font-semibold flex items-center space-x-1 border border-secondary-200 cursor-help"
                                  title="Transitive dependency. Manual dependency review required."
                                >
                                  <AlertTriangle className="w-3 h-3 text-secondary-400" />
                                  <span>Manual Review</span>
                                </span>
                              ) : (
                                <span
                                  className="px-2.5 py-1.5 bg-gray-100 text-gray-500 rounded text-xs font-semibold flex items-center space-x-1 border border-gray-200 cursor-help"
                                  title="No advisory patch released by upstream maintainers."
                                >
                                  <span>No Patch</span>
                                </span>
                              )}

                              <Link
                                to={`/vulnerability/${vuln._id}`}
                                className="px-3 py-1.5 bg-secondary-100 hover:bg-secondary-200 text-secondary-800 rounded text-xs font-bold transition"
                              >
                                Details
                              </Link>
                            </div>
                          </div>

                          <p className="text-xs text-secondary-600 line-clamp-2">{vuln.title || vuln.description}</p>

                          {vuln.aiExplanation && (
                            <div className="rounded-lg border border-indigo-200/80 bg-gradient-to-br from-indigo-50/60 to-slate-50 p-3.5 text-xs space-y-2.5">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="font-bold flex items-center text-indigo-950">
                                  <Sparkles className="w-3.5 h-3.5 text-amber-500 mr-1.5" aria-hidden="true" />
                                  <span>
                                    {vuln.aiExplanationSource === 'gemini_ai'
                                      ? `Gemini AI (${vuln.aiExplanationModel || 'AI'})`
                                      : 'Deterministic Security Analysis'}
                                  </span>
                                </span>
                                <Link
                                  to={`/vulnerability/${vuln._id}`}
                                  className="text-primary-700 hover:text-primary-800 font-bold underline underline-offset-2"
                                >
                                  Full Dual-Layer Breakdown →
                                </Link>
                              </div>

                              {vuln.aiExplanationStructured ? (
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                                  <div className="bg-white/90 border border-slate-200 rounded-md p-2.5">
                                    <span className="block text-[10px] font-bold uppercase tracking-wider text-indigo-700 mb-1">
                                      Technical Brief
                                    </span>
                                    <SafeMarkdown content={vuln.aiExplanationStructured.technicalSummary} />
                                  </div>
                                  <div className="bg-white/90 border border-emerald-200 rounded-md p-2.5">
                                    <span className="block text-[10px] font-bold uppercase tracking-wider text-emerald-700 mb-1">
                                      Simple Plain-English
                                    </span>
                                    <SafeMarkdown content={vuln.aiExplanationStructured.simpleSummary} />
                                  </div>
                                </div>
                              ) : (
                                <SafeMarkdown content={vuln.aiExplanation.split('\n').slice(0, 4).join('\n')} />
                              )}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Repositories & Projects Grid */}
            <div className="bg-white rounded-xl shadow-md border border-secondary-200 p-6">
              <div className="flex items-center justify-between mb-6">
                <div>
                  <h2 className="text-xl font-bold text-secondary-900">Your Repositories & Projects</h2>
                  <p className="text-sm text-secondary-500">
                    Select a project to view vulnerability posture or initiate scans
                  </p>
                </div>
                <button
                  onClick={loadProjects}
                  className="p-2 text-secondary-500 hover:text-secondary-800 transition"
                  title="Refresh Projects"
                >
                  <RefreshCw className="w-4 h-4" />
                </button>
              </div>

              {loadingProjects ? (
                <ProjectListSkeleton />
              ) : projects.length === 0 ? (
                <div className="text-center py-12 border-2 border-dashed border-secondary-200 rounded-lg">
                  <Shield className="w-12 h-12 text-secondary-400 mx-auto mb-3" />
                  <h3 className="text-base font-semibold text-secondary-900 mb-1">
                    No Projects Added Yet
                  </h3>
                  <p className="text-sm text-secondary-500 mb-4 max-w-sm mx-auto">
                    Upload a Node.js project ZIP or import a GitHub repository to begin supply-chain scanning.
                  </p>
                  <div className="flex justify-center space-x-3">
                    <button
                      onClick={() => setView('upload')}
                      className="px-4 py-2 bg-primary-600 text-white rounded-lg text-sm font-semibold hover:bg-primary-700 transition"
                    >
                      Upload ZIP
                    </button>
                    <button
                      onClick={() => setIsGitHubModalOpen(true)}
                      className="px-4 py-2 bg-gray-900 text-white rounded-lg text-sm font-semibold hover:bg-black transition"
                    >
                      Connect GitHub
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  {projects.map((project) => {
                    const isSelected = project._id === selectedProject?._id;
                    const scan = project.latestScan;
                    return (
                      <div
                        key={project._id}
                        onClick={() => setSelectedProjectId(project._id)}
                        className={`cursor-pointer border rounded-lg p-4 transition flex flex-col md:flex-row md:items-center justify-between gap-4 ${isSelected
                          ? 'border-primary-500 bg-primary-50/30 ring-1 ring-primary-500'
                          : 'border-secondary-200 hover:border-secondary-300 bg-white'
                          }`}
                      >
                        <div className="flex items-start space-x-3">
                          <div className="p-2 rounded-lg bg-secondary-100 text-secondary-700 mt-1">
                            {project.type === 'github' ? (
                              <Github className="w-5 h-5" />
                            ) : (
                              <Upload className="w-5 h-5" />
                            )}
                          </div>
                          <div>
                            <div className="flex items-center space-x-2">
                              <h3 className="font-bold text-secondary-900">{project.name}</h3>
                              <span className="text-xs bg-secondary-100 text-secondary-700 px-2 py-0.5 rounded font-mono">
                                {project.defaultBranch || 'main'}
                              </span>
                            </div>
                            <p className="text-xs text-secondary-500 mt-1">
                              {project.type === 'github'
                                ? `GitHub Repo: ${project.githubRepoUrl || project.name}`
                                : 'Uploaded ZIP Archive'}
                              {' • Added '}
                              {new Date(project.createdAt).toLocaleDateString()}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center space-x-3">
                          {!scan ? (
                            <span className="text-xs text-secondary-400 italic">Not scanned</span>
                          ) : scan.status === 'queued' || scan.status === 'running' ? (
                            <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-blue-100 text-blue-800">
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              <span>Scanning...</span>
                            </span>
                          ) : scan.status === 'failed' ? (
                            <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-100 text-amber-800">
                              <AlertTriangle className="w-3.5 h-3.5" />
                              <span>Scan Failed</span>
                            </span>
                          ) : scan.status === 'completed' && scan.vulnerableCount > 0 ? (
                            <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-red-100 text-red-800">
                              <AlertTriangle className="w-3.5 h-3.5" />
                              <span>{scan.vulnerableCount} {scan.vulnerableCount === 1 ? 'Vulnerability' : 'Vulnerabilities'}</span>
                            </span>
                          ) : scan.status === 'completed' && scan.vulnerableCount === 0 ? (
                            <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-green-100 text-green-800">
                              <CheckCircle className="w-3.5 h-3.5" />
                              <span>Secure</span>
                            </span>
                          ) : (
                            <span className="text-xs text-secondary-400 italic">Not scanned</span>
                          )}

                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              startScan(project._id);
                            }}
                            className="px-3.5 py-1.5 bg-primary-600 hover:bg-primary-700 text-white rounded text-xs font-bold transition"
                          >
                            Scan Now
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Core Safety Guarantee Banner */}
            <div className="bg-emerald-50 border-2 border-emerald-200 rounded-xl p-5 flex items-start space-x-3">
              <Shield className="w-6 h-6 text-emerald-600 flex-shrink-0 mt-0.5" />
              <div>
                <h4 className="font-bold text-emerald-950 text-sm">
                  SafeStack Core Safety Guarantee: Zero Production Branch Modification
                </h4>
                <p className="text-xs text-emerald-800 mt-1 leading-relaxed">
                  SafeStack <strong>never directly modifies main, master, or production branches</strong>. All dependency updates, lockfile regenerations, and compatibility tests execute in an isolated sandbox branch (<code className="font-mono bg-emerald-100 px-1 py-0.5 rounded">safestack/security-fix-...</code>). You maintain total ownership over reviewing and merging pull requests on GitHub.
                </p>
              </div>
            </div>
          </div>
        )}

        {view === 'upload' && (
          <div className="max-w-3xl mx-auto space-y-6">
            <div className="flex items-center justify-between">
              <h1 className="text-3xl font-bold text-secondary-900">Upload Node.js Project ZIP</h1>
              <button
                onClick={() => setView('selection')}
                className="px-3 py-1.5 bg-secondary-200 hover:bg-secondary-300 text-secondary-800 rounded-lg text-xs font-bold transition"
              >
                Cancel
              </button>
            </div>
            <p className="text-secondary-600">
              Upload a ZIP archive of your Node.js application to run vulnerability scans and generate automated safe fixes.
            </p>
            <ProjectUpload onUploadComplete={handleProjectImported} />
          </div>
        )}

        {view === 'scanning' && currentScanId && (
          <div className="max-w-2xl mx-auto space-y-6">
            <h1 className="text-3xl font-bold text-secondary-900 text-center">
              Scanning Dependencies
            </h1>
            <ScanProgress
              scanId={currentScanId}
              onScanComplete={handleScanComplete}
              onRetry={() => selectedProjectId && startScan(selectedProjectId)}
            />
          </div>
        )}
      </main>

      {/* GitHub Connect Modal */}
      <GitHubConnectModal
        isOpen={isGitHubModalOpen}
        onClose={() => setIsGitHubModalOpen(false)}
        onImportComplete={handleProjectImported}
      />

      {/* Interactive Fix Workflow Modal */}
      {selectedVulnerabilityForFix && (
        <FixWorkflowModal
          isOpen={!!selectedVulnerabilityForFix}
          onClose={() => setSelectedVulnerabilityForFix(null)}
          vulnerability={selectedVulnerabilityForFix}
          onFixCompleted={() => {
            if (latestScan?._id) loadVulnerabilities(latestScan._id);
            loadProjects();
          }}
        />
      )}

      {/* Quick Guide Onboarding Modal */}
      <QuickGuideModal
        isOpen={isGuideOpen}
        onClose={() => setIsGuideOpen(false)}
      />
    </div>
  );
};

export default Dashboard;
