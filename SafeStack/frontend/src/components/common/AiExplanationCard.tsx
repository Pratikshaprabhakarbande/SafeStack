import {
  AlertTriangle, Brain, Package, Target, Wrench,
  FlaskConical, ShieldCheck, AlertOctagon, ArrowRight,
} from 'lucide-react';

interface AiExplanationCardProps {
  explanation: string;
  severity: string;
  packageName: string;
  currentVersion: string;
  recommendedVersion?: string;
}

interface Section {
  icon: any;
  title: string;
  content: string;
  color: string;
  bgColor: string;
  borderColor: string;
}

const SECTION_MAP: Record<string, Omit<Section, 'content'>> = {
  'what happened': {
    icon: AlertTriangle, title: 'What Happened?', color: 'text-red-600',
    bgColor: 'bg-red-50', borderColor: 'border-red-200',
  },
  'why it matters': {
    icon: Brain, title: 'Why It Matters', color: 'text-violet-600',
    bgColor: 'bg-violet-50', borderColor: 'border-violet-200',
  },
  'why does it matter': {
    icon: Brain, title: 'Why It Matters', color: 'text-violet-600',
    bgColor: 'bg-violet-50', borderColor: 'border-violet-200',
  },
  'affected package': {
    icon: Package, title: 'Affected Package', color: 'text-amber-600',
    bgColor: 'bg-amber-50', borderColor: 'border-amber-200',
  },
  'recommended version': {
    icon: Target, title: 'Recommended Version', color: 'text-emerald-600',
    bgColor: 'bg-emerald-50', borderColor: 'border-emerald-200',
  },
  'recommended': {
    icon: Target, title: 'Recommended Version', color: 'text-emerald-600',
    bgColor: 'bg-emerald-50', borderColor: 'border-emerald-200',
  },
  'safestack recommendation': {
    icon: Wrench, title: 'SafeStack Recommendation', color: 'text-indigo-600',
    bgColor: 'bg-indigo-50', borderColor: 'border-indigo-200',
  },
  'what will safestack test': {
    icon: FlaskConical, title: 'What SafeStack Will Test', color: 'text-cyan-600',
    bgColor: 'bg-cyan-50', borderColor: 'border-cyan-200',
  },
  'what safestack will test': {
    icon: FlaskConical, title: 'What SafeStack Will Test', color: 'text-cyan-600',
    bgColor: 'bg-cyan-50', borderColor: 'border-cyan-200',
  },
  'safety guarantee': {
    icon: ShieldCheck, title: 'Safety Guarantee', color: 'text-emerald-600',
    bgColor: 'bg-emerald-50', borderColor: 'border-emerald-200',
  },
  'what could go wrong': {
    icon: AlertOctagon, title: 'What Could Go Wrong', color: 'text-orange-600',
    bgColor: 'bg-orange-50', borderColor: 'border-orange-200',
  },
  'what happens next': {
    icon: ArrowRight, title: 'What Happens Next', color: 'text-sky-600',
    bgColor: 'bg-sky-50', borderColor: 'border-sky-200',
  },
};

function parseSections(text: string): Section[] {
  const sections: Section[] = [];
  // Split by emoji headers or markdown-style headers
  const lines = text.split('\n');
  let currentKey = '';
  let currentContent: string[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    // Match section headers like "🔴 What happened?" or "🧠 Why it matters" or "## What happened"
    const headerMatch = trimmed.match(/^(?:[🔴🧠📦🎯🛠🧪🔐⚠️✅#]+\s*)+(.+?)[?？]*$/u);
    if (headerMatch) {
      const headerText = headerMatch[1].trim().replace(/[*#]/g, '').toLowerCase();
      // Check if this matches a known section
      const matchedKey = Object.keys(SECTION_MAP).find(
        (k) => headerText.includes(k) || k.includes(headerText.substring(0, 8))
      );

      if (matchedKey) {
        // Save previous section
        if (currentKey && currentContent.length > 0) {
          const meta = SECTION_MAP[currentKey];
          if (meta) {
            sections.push({ ...meta, content: currentContent.join('\n').trim() });
          }
        }
        currentKey = matchedKey;
        currentContent = [];
        continue;
      }
    }

    currentContent.push(trimmed);
  }

  // Save last section
  if (currentKey && currentContent.length > 0) {
    const meta = SECTION_MAP[currentKey];
    if (meta) {
      sections.push({ ...meta, content: currentContent.join('\n').trim() });
    }
  }

  return sections;
}

const severityGradients: Record<string, string> = {
  critical: 'from-red-600 to-rose-600',
  high: 'from-orange-500 to-amber-500',
  medium: 'from-yellow-500 to-amber-500',
  low: 'from-sky-500 to-blue-500',
};

export const AiExplanationCard = ({
  explanation,
  severity,
  packageName,
  currentVersion,
  recommendedVersion,
}: AiExplanationCardProps) => {
  const sections = parseSections(explanation);
  const hasSections = sections.length > 0;

  return (
    <div className="space-y-4 animate-fade-in-up">
      {/* Header card */}
      <div className={`bg-gradient-to-r ${severityGradients[severity] || severityGradients.low} rounded-2xl p-5 text-white`}>
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center space-x-2 text-sm font-bold uppercase tracking-wider opacity-90">
            <Brain className="w-5 h-5" />
            <span>SafeStack AI Security Analysis</span>
          </div>
          <span className="px-3 py-1 rounded-full bg-white/20 text-xs font-extrabold uppercase">
            {severity}
          </span>
        </div>
        <div className="flex items-center space-x-3 text-lg font-bold">
          <code className="bg-white/15 px-3 py-1 rounded-lg">{packageName}@{currentVersion}</code>
          {recommendedVersion && (
            <>
              <ArrowRight className="w-5 h-5 opacity-70" />
              <code className="bg-white/25 px-3 py-1 rounded-lg font-extrabold">{recommendedVersion}</code>
            </>
          )}
        </div>
      </div>

      {/* Section cards */}
      {hasSections ? (
        <div className="grid gap-3 stagger-children">
          {sections.map((section, i) => {
            const Icon = section.icon;
            return (
              <div key={i} className={`ai-section ${section.bgColor} ${section.borderColor}`}>
                <div className="flex items-center space-x-2 mb-2">
                  <Icon className={`w-5 h-5 ${section.color}`} />
                  <h4 className="font-bold text-slate-900 text-sm">{section.title}</h4>
                </div>
                <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                  {section.content}
                </p>
              </div>
            );
          })}
        </div>
      ) : (
        /* Fallback: render raw text in a formatted card */
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-5">
          <div className="prose prose-sm max-w-none text-slate-700">
            {explanation.split('\n').map((line, idx) => (
              <p key={idx} className="mb-2 leading-relaxed">{line}</p>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export default AiExplanationCard;
