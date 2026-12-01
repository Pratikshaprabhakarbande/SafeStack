import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { Shield, ArrowLeft, AlertTriangle, Info, CheckCircle, ChevronRight } from 'lucide-react';
import { VulnerabilityListSkeleton } from '../components/common/Skeleton';
import { Tooltip } from '../components/common/Tooltip';
import { scanService } from '../services/scanService';
import toast from 'react-hot-toast';

interface Vulnerability {
  _id: string;
  packageName: string;
  currentVersion: string;
  recommendedVersion?: string;
  hasFixAvailable?: boolean;
  fixEligibility?: 'auto_fixable' | 'breaking_change' | 'manual_review_required' | 'no_patch';
  severity: 'critical' | 'high' | 'medium' | 'low';
  title: string;
  description: string;
  status: string;
}

const ScanResults = () => {
  const { scanId } = useParams<{ scanId: string }>();
  const [vulnerabilities, setVulnerabilities] = useState<Vulnerability[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<string>('all');

  useEffect(() => {
    if (scanId) {
      loadResults();
    }
  }, [scanId]);

  const loadResults = async () => {
    try {
      const result = await scanService.getScanResults(scanId!);
      setVulnerabilities(result.data?.vulnerabilities || []);
    } catch (error) {
      toast.error('Failed to load scan results');
    } finally {
      setLoading(false);
    }
  };

  const getSeverityColor = (severity: string) => {
    const colors = {
      critical: 'bg-red-100 text-red-800 border-red-200',
      high: 'bg-orange-100 text-orange-800 border-orange-200',
      medium: 'bg-yellow-100 text-yellow-800 border-yellow-200',
      low: 'bg-blue-100 text-blue-800 border-blue-200',
    };
    return colors[severity as keyof typeof colors] || colors.low;
  };

  const getSeverityIcon = (severity: string) => {
    if (severity === 'critical' || severity === 'high') {
      return <AlertTriangle className="w-5 h-5" />;
    }
    if (severity === 'medium') {
      return <Info className="w-5 h-5" />;
    }
    return <CheckCircle className="w-5 h-5" />;
  };

  const filteredVulnerabilities = vulnerabilities.filter(v =>
    filter === 'all' || v.severity === filter
  );

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-50">
      <header className="bg-white shadow-sm border-b border-secondary-200 sticky top-0 z-40">
        <nav className="container py-3.5 flex items-center justify-between">
          <Link to="/dashboard" className="flex items-center space-x-2">
            <Shield className="w-8 h-8 text-primary-600" />
            <span className="text-2xl font-bold text-secondary-900">SafeStack</span>
          </Link>
          <Link
            to="/dashboard"
            className="flex items-center space-x-2 text-secondary-600 hover:text-secondary-900 transition text-sm font-semibold"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Dashboard</span>
          </Link>
        </nav>
      </header>

      <main className="container py-8 sm:py-12">
        <div className="max-w-6xl mx-auto space-y-6">
          <div>
            <h1 className="text-3xl sm:text-4xl font-extrabold text-secondary-900 mb-2">
              Scan Results & Vulnerability Report
            </h1>
            <p className="text-secondary-600 text-sm sm:text-base">
              Discovered {vulnerabilities.length} security advisory items across npm audit and OSV.
            </p>
          </div>

          {/* Filter Buttons */}
          <div className="flex flex-wrap gap-2">
            {['all', 'critical', 'high', 'medium', 'low'].map(severity => {
              const count = severity === 'all'
                ? vulnerabilities.length
                : vulnerabilities.filter(v => v.severity === severity).length;
              return (
                <button
                  key={severity}
                  onClick={() => setFilter(severity)}
                  className={`px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition border ${filter === severity
                      ? 'bg-primary-600 text-white border-primary-600 shadow-sm'
                      : 'bg-white text-secondary-700 hover:bg-secondary-50 border-secondary-200'
                    }`}
                >
                  {severity.charAt(0).toUpperCase() + severity.slice(1)}
                  <span className={`ml-2 px-1.5 py-0.5 rounded text-xs ${filter === severity ? 'bg-primary-700 text-white' : 'bg-secondary-100 text-secondary-600'
                    }`}>
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Vulnerabilities List or Loading */}
          {loading ? (
            <VulnerabilityListSkeleton />
          ) : (
            <div className="space-y-4">
              {filteredVulnerabilities.length === 0 ? (
                <div className="bg-white rounded-xl border border-secondary-200 shadow-sm p-12 text-center">
                  <CheckCircle className="w-14 h-14 text-green-500 mx-auto mb-3" />
                  <h2 className="text-xl font-bold text-secondary-900 mb-1">
                    No Vulnerabilities Found
                  </h2>
                  <p className="text-secondary-600 text-sm max-w-sm mx-auto mb-4">
                    {filter === 'all'
                      ? 'Your project supply-chain dependencies are secure!'
                      : `No ${filter} severity vulnerabilities detected in this scan.`}
                  </p>
                  {filter !== 'all' && (
                    <button
                      onClick={() => setFilter('all')}
                      className="px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white rounded-lg text-xs font-bold transition shadow-sm"
                    >
                      Show All Categories
                    </button>
                  )}
                </div>
              ) : (
                filteredVulnerabilities.map(vuln => (
                  <Link
                    key={vuln._id}
                    to={`/vulnerability/${vuln._id}`}
                    className="block bg-white rounded-xl border border-secondary-200 hover:border-primary-400 shadow-sm hover:shadow transition p-5 group"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <div className="flex items-center space-x-2.5 mb-2">
                          <span className={`inline-flex items-center space-x-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold uppercase tracking-wider border ${getSeverityColor(vuln.severity)}`}>
                            {getSeverityIcon(vuln.severity)}
                            <span>{vuln.severity}</span>
                          </span>
                          <h3 className="text-base font-bold text-secondary-900">
                            {vuln.packageName}
                          </h3>
                          <span className="text-xs text-secondary-500 font-mono">
                            @{vuln.currentVersion}
                          </span>
                        </div>
                        <h4 className="text-sm font-semibold text-secondary-800 mb-1">{vuln.title}</h4>
                        <p className="text-xs text-secondary-600 line-clamp-2">
                          {vuln.description}
                        </p>
                      </div>

                      <div className="flex sm:flex-col items-center sm:items-end justify-between sm:justify-center gap-2">
                        {vuln.hasFixAvailable && vuln.recommendedVersion ? (
                          <Tooltip content="SafeStack verified this upgrade has zero detected breaking changes">
                            <div className="inline-flex items-center text-xs text-green-700 font-bold bg-green-50 border border-green-200 px-2.5 py-1 rounded-md">
                              <span>Safe Fix: {vuln.recommendedVersion}</span>
                            </div>
                          </Tooltip>
                        ) : vuln.fixEligibility === 'breaking_change' ? (
                          <Tooltip content="Major version upgrade required; review for breaking changes">
                            <div className="inline-flex items-center text-xs text-amber-800 font-semibold bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-md">
                              <span>Breaking Change{vuln.recommendedVersion ? `: ${vuln.recommendedVersion}` : ''}</span>
                            </div>
                          </Tooltip>
                        ) : vuln.fixEligibility === 'manual_review_required' ? (
                          <Tooltip content="Transitive dependency; requires parent update or manual review">
                            <div className="inline-flex items-center text-xs text-secondary-700 font-semibold bg-secondary-100 border border-secondary-200 px-2.5 py-1 rounded-md">
                              <span>Manual Review</span>
                            </div>
                          </Tooltip>
                        ) : (
                          <div className="inline-flex items-center text-xs text-gray-500 font-semibold bg-gray-100 border border-gray-200 px-2.5 py-1 rounded-md">
                            <span>No Patch</span>
                          </div>
                        )}
                        <span className="text-xs text-primary-600 group-hover:text-primary-700 font-bold flex items-center">
                          Inspect <ChevronRight className="w-3.5 h-3.5 ml-0.5" />
                        </span>
                      </div>
                    </div>
                  </Link>
                ))
              )}
            </div>
          )}
        </div>
      </main>
    </div>
  );
};

export default ScanResults;
