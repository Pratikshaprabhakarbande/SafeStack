import React from 'react';
import {
  X,
  Shield,
  Search,
  Brain,
  Wrench,
  Lock,
  GitBranch,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';

interface QuickGuideModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const QuickGuideModal: React.FC<QuickGuideModalProps> = ({ isOpen, onClose }) => {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 overflow-y-auto bg-black/50 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="guide-title"
    >
      <div className="bg-white rounded-2xl shadow-2xl max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden border border-secondary-200 animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="px-6 py-4 bg-gradient-to-r from-secondary-900 to-indigo-950 text-white flex items-center justify-between">
          <div className="flex items-center space-x-2.5">
            <Shield className="w-6 h-6 text-primary-400" />
            <h2 id="guide-title" className="text-lg font-bold">
              SafeStack In-App User Guide & Security Architecture
            </h2>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-secondary-300 hover:text-white hover:bg-white/10 transition"
            aria-label="Close guide"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-6 overflow-y-auto space-y-6 text-sm text-secondary-700">
          {/* Workflow Steps */}
          <div>
            <h3 className="text-base font-bold text-secondary-900 mb-3 flex items-center space-x-2">
              <span className="w-6 h-6 rounded-full bg-primary-100 text-primary-700 flex items-center justify-center text-xs font-extrabold">
                1
              </span>
              <span>The 4-Step Remediation Lifecycle</span>
            </h3>

            <div className="grid sm:grid-cols-2 gap-3">
              <div className="p-3 bg-secondary-50 border border-secondary-200 rounded-lg">
                <div className="flex items-center space-x-2 font-bold text-secondary-900 mb-1">
                  <Search className="w-4 h-4 text-primary-600" />
                  <span>1. Ingest & Scan</span>
                </div>
                <p className="text-xs text-secondary-600 leading-relaxed">
                  Import a GitHub repo or upload a ZIP. SafeStack scans dependencies across npm audit and the Open Source Vulnerability (OSV) database.
                </p>
              </div>

              <div className="p-3 bg-secondary-50 border border-secondary-200 rounded-lg">
                <div className="flex items-center space-x-2 font-bold text-secondary-900 mb-1">
                  <Brain className="w-4 h-4 text-purple-600" />
                  <span>2. AI Plain-English Rationale</span>
                </div>
                <p className="text-xs text-secondary-600 leading-relaxed">
                  Gemini AI translates complex CVEs into clear impact assessments, attack vectors, and exact upgrade targets.
                </p>
              </div>

              <div className="p-3 bg-secondary-50 border border-secondary-200 rounded-lg">
                <div className="flex items-center space-x-2 font-bold text-secondary-900 mb-1">
                  <Wrench className="w-4 h-4 text-green-600" />
                  <span>3. Isolated Sandbox Fix</span>
                </div>
                <p className="text-xs text-secondary-600 leading-relaxed">
                  SafeStack regenerates the lockfile with <code className="bg-secondary-200 px-1 py-0.5 rounded text-[11px]">--ignore-scripts</code> and verifies compatibility in isolated Docker test containers.
                </p>
              </div>

              <div className="p-3 bg-secondary-50 border border-secondary-200 rounded-lg">
                <div className="flex items-center space-x-2 font-bold text-secondary-900 mb-1">
                  <GitBranch className="w-4 h-4 text-indigo-600" />
                  <span>4. Pull Request Review</span>
                </div>
                <p className="text-xs text-secondary-600 leading-relaxed">
                  A GitHub PR is opened on a feature branch containing complete before/after vulnerability delta reports.
                </p>
              </div>
            </div>
          </div>

          {/* Core Safety Guarantees */}
          <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 space-y-2">
            <div className="flex items-center space-x-2 font-bold text-emerald-950 text-sm">
              <Lock className="w-4 h-4 text-emerald-600" />
              <span>SafeStack Safety Guarantees</span>
            </div>
            <ul className="space-y-1.5 text-xs text-emerald-800">
              <li className="flex items-start space-x-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 mt-0.5 flex-shrink-0" />
                <span>
                  <strong>Zero Production Branch Modification:</strong> Main, master, and release branches are NEVER pushed to directly.
                </span>
              </li>
              <li className="flex items-start space-x-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 mt-0.5 flex-shrink-0" />
                <span>
                  <strong>Untrusted Code Isolation:</strong> Untrusted project test scripts are strictly blocked from host execution if Docker is unavailable.
                </span>
              </li>
              <li className="flex items-start space-x-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 mt-0.5 flex-shrink-0" />
                <span>
                  <strong>Safe Downgrade Rejection:</strong> Dangerous downgrades or unsupported major semver breaking changes are automatically rejected.
                </span>
              </li>
            </ul>
          </div>

          {/* Key Terminology */}
          <div>
            <h3 className="text-base font-bold text-secondary-900 mb-3 flex items-center space-x-2">
              <AlertTriangle className="w-4 h-4 text-secondary-600" />
              <span>Key Terms & Metrics</span>
            </h3>
            <dl className="grid sm:grid-cols-2 gap-2.5 text-xs">
              <div className="p-2.5 bg-secondary-50 rounded border border-secondary-200">
                <dt className="font-bold text-secondary-900 mb-0.5">CVSS Score (0.0 - 10.0)</dt>
                <dd className="text-secondary-600">
                  Common Vulnerability Scoring System. Standardized score representing exploit severity and complexity.
                </dd>
              </div>
              <div className="p-2.5 bg-secondary-50 rounded border border-secondary-200">
                <dt className="font-bold text-secondary-900 mb-0.5">OSV Advisory ID</dt>
                <dd className="text-secondary-600">
                  Open Source Vulnerabilities database entry schema used by Google and OpenSSF.
                </dd>
              </div>
              <div className="p-2.5 bg-secondary-50 rounded border border-secondary-200">
                <dt className="font-bold text-secondary-900 mb-0.5">Security Posture Score</dt>
                <dd className="text-secondary-600">
                  Weighted 0-100% calculation reflecting repository security posture based on unpatched vulnerabilities.
                </dd>
              </div>
              <div className="p-2.5 bg-secondary-50 rounded border border-secondary-200">
                <dt className="font-bold text-secondary-900 mb-0.5">Fixable vs. Breaking</dt>
                <dd className="text-secondary-600">
                  Fixable means a secure compatible semver patch/minor release exists without breaking your project code.
                </dd>
              </div>
            </dl>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-3 bg-secondary-50 border-t border-secondary-200 flex justify-end">
          <button
            onClick={onClose}
            className="px-4 py-2 bg-secondary-900 hover:bg-black text-white text-xs font-bold rounded-lg transition"
          >
            Got it, return to Dashboard
          </button>
        </div>
      </div>
    </div>
  );
};

export default QuickGuideModal;
