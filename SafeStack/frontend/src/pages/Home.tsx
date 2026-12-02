import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Shield,
  Lock,
  CheckCircle,
  Github,
  Upload,
  Search,
  Sparkles,
  Container,
  GitPullRequest,
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
} from 'lucide-react';

interface ShowcaseSlide {
  id: string;
  badge: string;
  title: string;
  subtitle: string;
  highlight: string;
  accentGradient: string;
  icon: typeof Shield;
  metrics: Array<{ label: string; value: string }>;
}

const SHOWCASE_SLIDES: ShowcaseSlide[] = [
  {
    id: 'detection',
    badge: '01 · Dual-Engine Accuracy',
    title: 'npm audit + Google OSV Correlation',
    subtitle:
      'Eliminates cross-advisory duplicates while preserving distinct transitive versions across complex lockfiles.',
    highlight: 'Up to 1 GiB ZIP streaming & shallow GitHub clone import',
    accentGradient: 'from-sky-600 via-blue-700 to-indigo-800',
    icon: Search,
    metrics: [
      { label: 'Max ZIP Upload', value: '1 GiB' },
      { label: 'Cache Lookup', value: '< 5 ms' },
      { label: 'False Auto-Fix', value: '0%' },
    ],
  },
  {
    id: 'ai-insights',
    badge: '02 · Dual-Layer Education',
    title: 'Technical Precision + Plain English',
    subtitle:
      'Pairs CWE root-cause briefs with clear everyday explanations and grounded remediation steps.',
    highlight: 'Explicit source labeling: Gemini AI or Deterministic Engine',
    accentGradient: 'from-indigo-600 via-violet-700 to-purple-800',
    icon: Sparkles,
    metrics: [
      { label: 'Layers', value: 'Tech + Simple' },
      { label: 'Advisory Grounded', value: '100%' },
      { label: 'Safe Markdown', value: 'XSS-Free' },
    ],
  },
  {
    id: 'docker-sandbox',
    badge: '03 · Fail-Closed Isolation',
    title: 'Hardened Docker Compatibility Verification',
    subtitle:
      'Regenerates lockfiles with --ignore-scripts and tests fixes inside isolated containers — never on your host.',
    highlight: 'Refuses host execution automatically if Docker is offline',
    accentGradient: 'from-emerald-600 via-teal-700 to-cyan-800',
    icon: Container,
    metrics: [
      { label: 'Host Scripts', value: 'Blocked' },
      { label: 'Fix Workspace', value: 'Isolated' },
      { label: 'Main Branch', value: 'Untouched' },
    ],
  },
  {
    id: 'pr-control',
    badge: '04 · Human-Controlled PRs',
    title: 'Verified Re-Scan & Pull Request Preview',
    subtitle:
      'Confirms target advisory resolution before generating a genuine branch diff for your explicit review.',
    highlight: 'Zero auto-push or auto-merge without developer approval',
    accentGradient: 'from-slate-800 via-secondary-900 to-indigo-950',
    icon: GitPullRequest,
    metrics: [
      { label: 'Branch Prefix', value: 'safestack/*' },
      { label: 'Post-Fix Scan', value: 'Required' },
      { label: 'Merge Control', value: '100% Yours' },
    ],
  },
];

const Home = () => {
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    setPrefersReducedMotion(media.matches);
    const listener = (e: MediaQueryListEvent) => setPrefersReducedMotion(e.matches);
    media.addEventListener('change', listener);
    return () => media.removeEventListener('change', listener);
  }, []);

  useEffect(() => {
    if (isPaused || prefersReducedMotion) return;
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % SHOWCASE_SLIDES.length);
    }, 4800);
    return () => window.clearInterval(timer);
  }, [isPaused, prefersReducedMotion]);

  const goToPrev = () => {
    setActiveIndex((prev) => (prev - 1 + SHOWCASE_SLIDES.length) % SHOWCASE_SLIDES.length);
  };

  const goToNext = () => {
    setActiveIndex((prev) => (prev + 1) % SHOWCASE_SLIDES.length);
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-50 via-white to-blue-50/40 text-secondary-900">
      {/* Header */}
      <header className="bg-white/95 backdrop-blur border-b border-secondary-200 sticky top-0 z-30">
        <nav className="container py-4" aria-label="Primary Navigation">
          <div className="flex items-center justify-between">
            <Link to="/" className="flex items-center space-x-2.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 rounded-lg">
              <Shield className="w-8 h-8 text-primary-600" aria-hidden="true" />
              <span className="text-2xl font-extrabold tracking-tight text-secondary-900">SafeStack</span>
            </Link>
            <div className="flex items-center space-x-3">
              <Link
                to="/dashboard"
                className="px-5 py-2.5 bg-primary-600 text-white text-sm font-bold rounded-lg hover:bg-primary-700 transition shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
              >
                Open Dashboard
              </Link>
            </div>
          </div>
        </nav>
      </header>

      {/* Hero Section + Lightweight 3D Slideshow */}
      <section className="container pt-14 pb-16 sm:pt-20 sm:pb-20">
        <div className="max-w-4xl mx-auto text-center mb-12">
          <div className="inline-flex items-center space-x-2 px-3.5 py-1.5 rounded-full bg-primary-50 border border-primary-200 text-primary-800 text-xs font-bold uppercase tracking-wider mb-5">
            <Shield className="w-3.5 h-3.5 text-primary-600" aria-hidden="true" />
            <span>Supply-Chain Security Without Risking Production</span>
          </div>
          <h1 className="text-4xl sm:text-5xl font-extrabold text-secondary-900 tracking-tight mb-5 leading-tight">
            Secure Your Node.js Software Supply Chain
          </h1>
          <p className="text-lg sm:text-xl text-secondary-600 mb-8 max-w-2xl mx-auto leading-relaxed">
            SafeStack helps teams detect real dependency vulnerabilities, understand them in technical
            and plain-English layers, and verify patches inside isolated Docker containers.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-4">
            <Link
              to="/dashboard"
              className="inline-flex items-center px-7 py-3.5 bg-primary-600 text-white text-base font-bold rounded-xl hover:bg-primary-700 transition shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
            >
              <span>Start Security Scan</span>
              <Search className="ml-2 w-5 h-5" aria-hidden="true" />
            </Link>
            <Link
              to="/dashboard?view=upload"
              className="inline-flex items-center px-6 py-3.5 bg-white text-secondary-800 border border-secondary-300 text-base font-bold rounded-xl hover:bg-secondary-50 transition shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
            >
              <Upload className="mr-2 w-4 h-4 text-primary-600" aria-hidden="true" />
              <span>Upload ZIP Archive</span>
            </Link>
          </div>
        </div>

        {/* Interactive 3D Slideshow Carousel */}
        <div
          className="max-w-5xl mx-auto"
          onMouseEnter={() => setIsPaused(true)}
          onMouseLeave={() => setIsPaused(false)}
          onFocus={() => setIsPaused(true)}
          onBlur={() => setIsPaused(false)}
          role="region"
          aria-roledescription="carousel"
          aria-label="SafeStack Workflow Showcase"
        >
          <div className="hero-3d-stage relative h-[320px] sm:h-[300px] flex items-center justify-center overflow-hidden rounded-2xl">
            {SHOWCASE_SLIDES.map((slide, idx) => {
              const offset =
                (idx - activeIndex + SHOWCASE_SLIDES.length) % SHOWCASE_SLIDES.length;
              // Normalize offset into [-1, 0, 1, 2]
              const signedOffset =
                offset === SHOWCASE_SLIDES.length - 1 ? -1 : offset;
              const isActive = signedOffset === 0;
              const isAdjacent = Math.abs(signedOffset) === 1;
              const Icon = slide.icon;

              let transformStyle = 'translate3d(0, 0, -260px) scale(0.75)';
              let opacity = 0;
              let zIndex = 0;

              if (prefersReducedMotion) {
                transformStyle = 'none';
                opacity = isActive ? 1 : 0;
                zIndex = isActive ? 20 : 0;
              } else if (isActive) {
                transformStyle = 'translate3d(0, 0, 0) rotateY(0deg) scale(1)';
                opacity = 1;
                zIndex = 20;
              } else if (isAdjacent) {
                const dir = signedOffset > 0 ? 1 : -1;
                transformStyle = `translate3d(${dir * 42}%, 0, -140px) rotateY(${-dir * 22}deg) scale(0.84)`;
                opacity = 0.52;
                zIndex = 10;
              }

              return (
                <article
                  key={slide.id}
                  aria-hidden={!isActive}
                  onClick={() => !isActive && setActiveIndex(idx)}
                  className={`hero-3d-card absolute w-[92%] sm:w-[74%] md:w-[66%] rounded-2xl bg-gradient-to-br ${slide.accentGradient} text-white p-6 sm:p-7 shadow-xl border border-white/15 ${!isActive ? 'cursor-pointer' : ''}`}
                  style={{
                    transform: transformStyle,
                    opacity,
                    zIndex,
                    pointerEvents: isActive || isAdjacent ? 'auto' : 'none',
                  }}
                >
                  <div className="flex items-center justify-between mb-3">
                    <span className="px-3 py-1 rounded-full bg-white/15 text-xs font-bold tracking-wide uppercase">
                      {slide.badge}
                    </span>
                    <Icon className="w-6 h-6 text-white/90" aria-hidden="true" />
                  </div>

                  <h2 className="text-xl sm:text-2xl font-extrabold mb-2 tracking-tight">
                    {slide.title}
                  </h2>
                  <p className="text-sm text-white/90 leading-relaxed mb-4">
                    {slide.subtitle}
                  </p>

                  <div className="grid grid-cols-3 gap-2.5 pt-3 border-t border-white/15">
                    {slide.metrics.map((m) => (
                      <div key={m.label} className="bg-black/20 rounded-lg px-2.5 py-2 text-center">
                        <div className="text-sm sm:text-base font-extrabold">{m.value}</div>
                        <div className="text-[11px] text-white/80 font-medium">{m.label}</div>
                      </div>
                    ))}
                  </div>
                </article>
              );
            })}
          </div>

          {/* Slideshow Controls */}
          <div className="flex items-center justify-center gap-4 mt-4">
            <button
              type="button"
              onClick={goToPrev}
              aria-label="Previous feature slide"
              className="p-2 rounded-full bg-white border border-secondary-200 text-secondary-700 hover:bg-secondary-100 transition shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            <div className="flex items-center space-x-2" role="tablist" aria-label="Feature slides">
              {SHOWCASE_SLIDES.map((slide, idx) => (
                <button
                  key={slide.id}
                  type="button"
                  role="tab"
                  aria-selected={idx === activeIndex}
                  aria-label={`Slide ${idx + 1}: ${slide.title}`}
                  onClick={() => setActiveIndex(idx)}
                  className={`h-2.5 rounded-full transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 ${
                    idx === activeIndex
                      ? 'w-8 bg-primary-600'
                      : 'w-2.5 bg-secondary-300 hover:bg-secondary-400'
                  }`}
                />
              ))}
            </div>

            <button
              type="button"
              onClick={goToNext}
              aria-label="Next feature slide"
              className="p-2 rounded-full bg-white border border-secondary-200 text-secondary-700 hover:bg-secondary-100 transition shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
            >
              <ChevronRight className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setIsPaused((p) => !p)}
              aria-label={isPaused ? 'Resume slideshow' : 'Pause slideshow'}
              className="p-2 rounded-full bg-white border border-secondary-200 text-secondary-600 hover:bg-secondary-100 transition shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
              title={isPaused ? 'Resume slideshow' : 'Pause slideshow'}
            >
              {isPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>
      </section>

      {/* Features */}
      <section className="container py-14">
        <h2 className="text-3xl font-extrabold text-center text-secondary-900 mb-10">
          How SafeStack Works
        </h2>
        <div className="grid md:grid-cols-3 gap-6">
          <div className="bg-white p-6 rounded-xl shadow-sm border border-secondary-200">
            <div className="w-11 h-11 bg-primary-100 rounded-lg flex items-center justify-center mb-4">
              <Search className="w-5 h-5 text-primary-700" aria-hidden="true" />
            </div>
            <h3 className="text-lg font-bold mb-2">Detect & Deduplicate</h3>
            <p className="text-sm text-secondary-600 leading-relaxed">
              Scan dependencies using npm audit and OSV with semver eligibility checks and zero false auto-fix flags.
            </p>
          </div>

          <div className="bg-white p-6 rounded-xl shadow-sm border border-secondary-200">
            <div className="w-11 h-11 bg-indigo-100 rounded-lg flex items-center justify-center mb-4">
              <CheckCircle className="w-5 h-5 text-indigo-700" aria-hidden="true" />
            </div>
            <h3 className="text-lg font-bold mb-2">Dual-Layer AI Explanations</h3>
            <p className="text-sm text-secondary-600 leading-relaxed">
              Review concise technical briefs alongside plain-English explanations, impact context, and remediation steps.
            </p>
          </div>

          <div className="bg-white p-6 rounded-xl shadow-sm border border-secondary-200">
            <div className="w-11 h-11 bg-emerald-100 rounded-lg flex items-center justify-center mb-4">
              <Lock className="w-5 h-5 text-emerald-700" aria-hidden="true" />
            </div>
            <h3 className="text-lg font-bold mb-2">Isolated Docker Fixes</h3>
            <p className="text-sm text-secondary-600 leading-relaxed">
              Execute updates and compatibility tests in sandboxed containers and review Pull Requests before merging.
            </p>
          </div>
        </div>
      </section>

      {/* Safety Guarantee */}
      <section className="container py-10">
        <div className="bg-emerald-50 border-2 border-emerald-200 rounded-xl p-7 max-w-3xl mx-auto">
          <div className="flex items-start space-x-4">
            <Lock className="w-7 h-7 text-emerald-700 flex-shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <h3 className="text-xl font-bold text-emerald-950 mb-1.5">
                Zero Production Branch Modification Guarantee
              </h3>
              <p className="text-sm text-emerald-900 leading-relaxed">
                <strong>SafeStack never modifies main, master, or production branches directly.</strong>{' '}
                All dependency updates execute inside isolated working copies on dedicated fix branches,
                giving you full ownership over reviewing and merging changes.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Get Started Options */}
      <section className="container py-12">
        <h2 className="text-3xl font-extrabold text-center text-secondary-900 mb-10">
          Get Started in Seconds
        </h2>
        <div className="grid md:grid-cols-2 gap-8 max-w-4xl mx-auto">
          <div className="bg-white p-8 rounded-xl shadow-sm border border-secondary-200 hover:border-primary-400 transition">
            <Github className="w-10 h-10 text-secondary-800 mb-4" aria-hidden="true" />
            <h3 className="text-xl font-bold mb-2">Connect GitHub</h3>
            <p className="text-sm text-secondary-600 mb-5 leading-relaxed">
              Import your GitHub repository with fast shallow cloning, live stage tracking, and timeout controls.
            </p>
            <Link
              to="/dashboard"
              className="inline-block px-5 py-2.5 bg-secondary-900 text-white text-sm font-bold rounded-lg hover:bg-black transition focus:outline-none focus-visible:ring-2 focus-visible:ring-secondary-700"
            >
              Connect Repository
            </Link>
          </div>

          <div className="bg-white p-8 rounded-xl shadow-sm border border-secondary-200 hover:border-primary-400 transition">
            <Upload className="w-10 h-10 text-primary-600 mb-4" aria-hidden="true" />
            <h3 className="text-xl font-bold mb-2">Upload Project ZIP</h3>
            <p className="text-sm text-secondary-600 mb-5 leading-relaxed">
              Stream Node.js ZIP archives up to 1 GiB directly to disk with Zip-Slip and ZIP bomb protections.
            </p>
            <Link
              to="/dashboard?view=upload"
              className="inline-block px-5 py-2.5 bg-primary-600 text-white text-sm font-bold rounded-lg hover:bg-primary-700 transition focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
            >
              Upload ZIP
            </Link>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="bg-secondary-900 text-white py-8 mt-16">
        <div className="container text-center">
          <div className="flex items-center justify-center space-x-2 mb-3">
            <Shield className="w-6 h-6 text-primary-400" aria-hidden="true" />
            <span className="text-xl font-bold">SafeStack</span>
          </div>
          <p className="text-secondary-300 text-sm">
            AI-Powered Software Supply-Chain Security Platform
          </p>
          <p className="text-secondary-400 text-xs mt-2">
            © 2026 SafeStack. Isolated Remediation & Supply-Chain Integrity.
          </p>
        </div>
      </footer>
    </div>
  );
};

export default Home;
