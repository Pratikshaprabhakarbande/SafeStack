import React, { useState } from 'react';
import { Tooltip } from './Tooltip';
import { ShieldAlert, ShieldCheck, HelpCircle, X, CheckCircle } from 'lucide-react';

interface SecurityScoreGaugeProps {
  critical: number;
  high: number;
  medium: number;
  low: number;
  isScanned: boolean;
  className?: string;
}

export const calculateSecurityScore = (
  critical: number,
  high: number,
  medium: number,
  low: number
): { score: number; grade: string; color: string; label: string; penalty: number } => {
  const penalty = critical * 25 + high * 12 + medium * 5 + low * 2;
  const score = Math.max(0, Math.min(100, 100 - penalty));

  if (score >= 90) {
    return { score, grade: 'A', color: 'text-emerald-400 border-emerald-500 bg-emerald-950/40', label: 'Excellent', penalty };
  }
  if (score >= 75) {
    return { score, grade: 'B', color: 'text-blue-400 border-blue-500 bg-blue-950/40', label: 'Good', penalty };
  }
  if (score >= 50) {
    return { score, grade: 'C', color: 'text-yellow-400 border-yellow-500 bg-yellow-950/40', label: 'Moderate Risk', penalty };
  }
  if (score >= 25) {
    return { score, grade: 'D', color: 'text-orange-400 border-orange-500 bg-orange-950/40', label: 'High Risk', penalty };
  }
  return { score, grade: 'F', color: 'text-red-400 border-red-500 bg-red-950/40', label: 'Critical Risk', penalty };
};

export const SecurityScoreGauge: React.FC<SecurityScoreGaugeProps> = ({
  critical,
  high,
  medium,
  low,
  isScanned,
  className = '',
}) => {
  const [showExplanationModal, setShowExplanationModal] = useState(false);

  if (!isScanned) {
    return (
      <div className={`flex items-center space-x-3 px-3.5 py-2 rounded-xl bg-white/10 border border-white/20 text-white ${className}`}>
        <div className="w-10 h-10 rounded-full border-2 border-dashed border-white/40 flex items-center justify-center font-bold text-sm text-white/70">
          --
        </div>
        <div>
          <div className="text-xs uppercase tracking-wider text-secondary-300 font-semibold">Security Score</div>
          <div className="text-sm font-bold text-white/80">Pending Scan</div>
        </div>
      </div>
    );
  }

  const { score, grade, color, label, penalty } = calculateSecurityScore(critical, high, medium, low);

  // SVG circular gauge properties
  const radius = 22;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (score / 100) * circumference;

  return (
    <>
      <Tooltip
        content={`Security Score: ${score}/100 (${grade} - ${label}). Click to view detailed calculation formula.`}
      >
        <button
          type="button"
          onClick={() => setShowExplanationModal(true)}
          className={`flex items-center space-x-3 px-3.5 py-2 rounded-xl border ${color} ${className} transition-transform hover:scale-[1.02] text-left cursor-pointer focus:outline-none focus:ring-2 focus:ring-primary-400`}
          aria-label="View Security Score Calculation Breakdown"
        >
          <div className="relative w-12 h-12 flex items-center justify-center">
            <svg className="w-12 h-12 -rotate-90 transform" viewBox="0 0 54 54">
              <circle
                cx="27"
                cy="27"
                r={radius}
                stroke="currentColor"
                strokeWidth="4"
                className="text-white/10"
                fill="transparent"
              />
              <circle
                cx="27"
                cy="27"
                r={radius}
                stroke="currentColor"
                strokeWidth="4"
                strokeDasharray={circumference}
                strokeDashoffset={strokeDashoffset}
                strokeLinecap="round"
                className="transition-all duration-700 ease-out"
                fill="transparent"
              />
            </svg>
            <span className="absolute font-extrabold text-sm">{grade}</span>
          </div>

          <div>
            <div className="flex items-center space-x-1.5">
              <span className="text-xs uppercase tracking-wider text-secondary-300 font-semibold">
                Security Score
              </span>
              {score >= 75 ? (
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <ShieldAlert className="w-3.5 h-3.5 text-amber-400" />
              )}
              <HelpCircle className="w-3 h-3 text-secondary-300 opacity-80" />
            </div>
            <div className="flex items-baseline space-x-1.5">
              <span className="text-lg font-extrabold tracking-tight">{score}</span>
              <span className="text-xs opacity-75 font-medium">/ 100 • {label}</span>
            </div>
          </div>
        </button>
      </Tooltip>

      {/* Security Score Explanation Modal */}
      {showExplanationModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-secondary-200 text-secondary-900 space-y-4">
            <div className="flex items-center justify-between border-b border-secondary-100 pb-3">
              <div className="flex items-center space-x-2">
                <div className={`w-8 h-8 rounded-lg flex items-center justify-center font-bold text-sm ${color}`}>
                  {grade}
                </div>
                <div>
                  <h3 className="font-bold text-lg text-secondary-900">Security Score Calculation</h3>
                  <p className="text-xs text-secondary-500">How SafeStack calculates supply-chain health</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowExplanationModal(false)}
                className="text-secondary-400 hover:text-secondary-700 transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-secondary-50 p-3.5 rounded-lg border border-secondary-200 text-xs font-mono space-y-1">
              <div className="font-bold text-secondary-800">Formula:</div>
              <div className="text-primary-700 font-semibold">
                Score = Math.max(0, 100 - [Critical×25 + High×12 + Medium×5 + Low×2])
              </div>
            </div>

            <div className="space-y-2 text-xs">
              <div className="font-semibold text-secondary-700">Deduction Breakdown for this Project:</div>
              <div className="grid grid-cols-2 gap-2 text-secondary-800">
                <div className="p-2.5 rounded bg-red-50 border border-red-100">
                  <span className="font-bold text-red-700">{critical} Critical</span> (× 25) ={' '}
                  <span className="font-bold text-red-800">-{critical * 25} pts</span>
                </div>
                <div className="p-2.5 rounded bg-orange-50 border border-orange-100">
                  <span className="font-bold text-orange-700">{high} High</span> (× 12) ={' '}
                  <span className="font-bold text-orange-800">-{high * 12} pts</span>
                </div>
                <div className="p-2.5 rounded bg-yellow-50 border border-yellow-100">
                  <span className="font-bold text-yellow-700">{medium} Medium</span> (× 5) ={' '}
                  <span className="font-bold text-yellow-800">-{medium * 5} pts</span>
                </div>
                <div className="p-2.5 rounded bg-blue-50 border border-blue-100">
                  <span className="font-bold text-blue-700">{low} Low</span> (× 2) ={' '}
                  <span className="font-bold text-blue-800">-{low * 2} pts</span>
                </div>
              </div>
              <div className="text-secondary-600 pt-1 flex justify-between font-medium">
                <span>Total Calculated Deduction:</span>
                <span className="font-bold text-red-600">-{penalty} points</span>
              </div>
              <div className="text-secondary-600 flex justify-between font-medium">
                <span>Resulting Score (Clamped 0 to 100):</span>
                <span className="font-bold text-secondary-900">{score} / 100 (Grade {grade})</span>
              </div>
            </div>

            <div className="p-3 bg-emerald-50 rounded-lg border border-emerald-200 text-xs text-emerald-800 space-y-1">
              <div className="font-bold flex items-center">
                <CheckCircle className="w-3.5 h-3.5 mr-1 text-emerald-600" />
                How to Improve Your Score:
              </div>
              <p>
                Applying automated safe fixes removes the vulnerability penalties from your project. Resolving critical and high findings yields the fastest score recovery towards 100 (Grade A).
              </p>
            </div>

            <div className="pt-2 text-right">
              <button
                type="button"
                onClick={() => setShowExplanationModal(false)}
                className="px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white rounded-lg text-xs font-semibold shadow transition"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default SecurityScoreGauge;
