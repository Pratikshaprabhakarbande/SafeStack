import { GoogleGenerativeAI } from '@google/generative-ai';
import logger from '../../utils/logger';

export type GeminiDiagnosticStatus =
  | 'unconfigured'
  | 'configured'
  | 'invalid_key'
  | 'model_error'
  | 'quota_exceeded'
  | 'error';

export interface GeminiDiagnostics {
  status: GeminiDiagnosticStatus;
  message: string;
  model: string;
  usingFallback: boolean;
  hasKeyConfigured: boolean;
}

export interface VulnerabilityExplanationContext {
  packageName: string;
  currentVersion: string;
  title: string;
  description: string;
  severity: string;
  recommendedVersion?: string;
  cveId?: string;
  osvId?: string;
  cwe?: string[];
  cvssScore?: number;
  hasFixAvailable?: boolean;
  fixEligibility?: string;
  executionStatus?: string;
  isDirect?: boolean;
}

export interface StructuredVulnerabilityExplanation {
  source: 'gemini_ai' | 'deterministic_fallback';
  sourceLabel: string;
  model?: string;
  fallbackReason?: string;
  technicalSummary: string;
  simpleSummary: string;
  whatWentWrong: string;
  whyDangerous: string;
  affectedPackage: string;
  installedVersion: string;
  patchedVersion?: string;
  remediationSteps: string[];
  fixEligibility: string;
  executionStatus: string;
  generatedAt: string;
  markdown: string;
}

export class GeminiService {
  private static genAI: GoogleGenerativeAI | null = null;
  private static isConfigured = false;
  private static diagnosticStatus: GeminiDiagnosticStatus = 'unconfigured';
  private static diagnosticMessage: string = 'Gemini AI not initialized';
  private static currentModel = 'gemini-3.5-flash';

  static initialize() {
    const apiKey = process.env.GEMINI_API_KEY;
    this.currentModel = process.env.GEMINI_MODEL || 'gemini-3.5-flash';

    if (!apiKey || apiKey === 'your-gemini-api-key' || apiKey.trim() === '') {
      this.isConfigured = false;
      this.diagnosticStatus = 'unconfigured';
      this.diagnosticMessage =
        'GEMINI_API_KEY is not configured in backend/.env. Using deterministic verified security explanations.';
      logger.info('Gemini AI: running in deterministic security explanation mode (no key configured)');
      return;
    }

    try {
      this.genAI = new GoogleGenerativeAI(apiKey);
      this.isConfigured = true;
      this.diagnosticStatus = 'configured';
      this.diagnosticMessage = 'Gemini AI client initialized. Ready for security explanation generation.';
      logger.info('Gemini AI service initialized (key present in environment)');
    } catch (error: any) {
      this.isConfigured = false;
      this.diagnosticStatus = 'error';
      this.diagnosticMessage = `Failed to initialize Gemini AI: ${error.message}`;
      logger.error('Failed to initialize Gemini AI client', { error: error.message });
    }
  }

  /**
   * For testing: inject a mocked GoogleGenerativeAI instance.
   */
  static setGenAIForTesting(mockGenAI: any, isConfigured = true) {
    this.genAI = mockGenAI;
    this.isConfigured = isConfigured;
    this.diagnosticStatus = isConfigured ? 'configured' : 'unconfigured';
    this.diagnosticMessage = isConfigured ? 'Mocked Gemini AI configured' : 'Mocked unconfigured';
  }

  /**
   * Backwards-compatible text entry point returning Markdown explanation.
   */
  static async generateExplanation(
    packageName: string,
    currentVersion: string,
    title: string,
    description: string,
    severity: string,
    recommendedVersion?: string,
    extraContext: Partial<VulnerabilityExplanationContext> = {}
  ): Promise<string> {
    const structured = await this.generateStructuredExplanation({
      packageName,
      currentVersion,
      title,
      description,
      severity,
      recommendedVersion,
      ...extraContext,
    });
    return structured.markdown;
  }

  /**
   * Generate a dual-layer (technical + simple human-readable) structured explanation.
   * Never fabricates patched versions or advisory identifiers.
   */
  static async generateStructuredExplanation(
    ctx: VulnerabilityExplanationContext
  ): Promise<StructuredVulnerabilityExplanation> {
    const verifiedPatch =
      ctx.recommendedVersion &&
      ctx.recommendedVersion !== 'latest' &&
      ctx.recommendedVersion !== 'latest safe version'
        ? ctx.recommendedVersion
        : undefined;

    const eligibilityLabel = this.formatEligibilityLabel(ctx.fixEligibility, ctx.hasFixAvailable);
    const executionLabel = this.formatExecutionLabel(ctx.executionStatus);

    if (!this.isConfigured || !this.genAI) {
      return this.buildDeterministicExplanation(
        ctx,
        verifiedPatch,
        eligibilityLabel,
        executionLabel,
        'GEMINI_API_KEY is unconfigured'
      );
    }

    try {
      const model = this.genAI.getGenerativeModel({ model: this.currentModel });
      const advisoryRef = Array.from(new Set([ctx.cveId, ctx.osvId].filter(Boolean))).join(', ') || 'Advisory title only';
      const cweRef = ctx.cwe && ctx.cwe.length > 0 ? ctx.cwe.join(', ') : 'Not specified';

      const prompt = `You are SafeStack AI, a software supply-chain security educator.
Return ONLY valid JSON (no markdown code fences) explaining this verified vulnerability concisely and accurately.
STRICT SAFETY RULE: Do NOT invent CVE IDs, CWE IDs, CVSS scores, or patched versions not provided below.

Verified Facts:
- Package: ${ctx.packageName}
- Installed Version: ${ctx.currentVersion}
- Dependency Type: ${ctx.isDirect === false ? 'Transitive' : 'Direct'}
- Verified Patched Version: ${verifiedPatch || 'None verified'}
- Severity: ${ctx.severity.toUpperCase()}
- Advisories: ${advisoryRef}
- CWE: ${cweRef}
- Title: ${ctx.title}
- Advisory Summary: ${(ctx.description || '').slice(0, 700)}
- Automated Fix Eligibility: ${eligibilityLabel}
- Current Execution Status: ${executionLabel}

Required JSON keys (keep technicalSummary and simpleSummary to 1-2 crisp sentences each):
{
  "technicalSummary": "1-2 sentences using accurate security engineering terminology (attack vector, CWE/primitive, affected component).",
  "simpleSummary": "1-2 sentences in plain, beginner-friendly English explaining the real-world risk without jargon.",
  "whatWentWrong": "2 sentences explaining the underlying root cause in the vulnerable package release.",
  "whyDangerous": "2 sentences explaining realistic attacker impact on a Node.js application.",
  "remediationSteps": ["Step 1 ...", "Step 2 ...", "Step 3 ..."]
}`;

      const rawText = await this.generateContentWithRetry(model, prompt, 2);

      if (rawText.length > 50) {
        const parsed = this.tryParseAIJson(rawText);
        this.diagnosticStatus = 'configured';
        this.diagnosticMessage = 'Last generation succeeded';

        if (parsed) {
          return this.assembleExplanation({
            source: 'gemini_ai',
            sourceLabel: `Gemini AI (${this.currentModel})`,
            model: this.currentModel,
            technicalSummary: parsed.technicalSummary,
            simpleSummary: parsed.simpleSummary,
            whatWentWrong: parsed.whatWentWrong,
            whyDangerous: parsed.whyDangerous,
            remediationSteps: parsed.remediationSteps,
            ctx,
            verifiedPatch,
            eligibilityLabel,
            executionLabel,
          });
        }

        // Fallback if model returned formatted Markdown instead of JSON
        const normalizedFallback = this.buildDeterministicExplanation(
          ctx,
          verifiedPatch,
          eligibilityLabel,
          executionLabel,
          'Structured format normalized'
        );
        return {
          ...normalizedFallback,
          source: 'gemini_ai',
          sourceLabel: `Gemini AI (${this.currentModel})`,
          model: this.currentModel,
          fallbackReason: undefined,
          markdown: rawText,
        };
      }

      return this.buildDeterministicExplanation(
        ctx,
        verifiedPatch,
        eligibilityLabel,
        executionLabel,
        'AI response was empty or too brief'
      );
    } catch (error: any) {
      const errMsg = error.message || '';

      if (
        errMsg.includes('API_KEY_INVALID') ||
        errMsg.includes('API key not valid') ||
        errMsg.includes('400 Bad Request') ||
        errMsg.includes('401')
      ) {
        this.diagnosticStatus = 'invalid_key';
        this.diagnosticMessage =
          'Configured GEMINI_API_KEY was rejected by Google AI Studio. Please verify key validity.';
      } else if (errMsg.includes('quota') || errMsg.includes('RESOURCE_EXHAUSTED')) {
        this.diagnosticStatus = 'quota_exceeded';
        this.diagnosticMessage = 'Gemini AI rate limit or quota exceeded.';
      } else if (errMsg.includes('404') || errMsg.includes('not found')) {
        this.diagnosticStatus = 'model_error';
        this.diagnosticMessage = `Model "${this.currentModel}" was not found or is unavailable.`;
      } else {
        this.diagnosticStatus = 'error';
        this.diagnosticMessage = `Gemini API request failed: ${errMsg}`;
      }

      logger.warn('Gemini AI generation failed — falling back to deterministic explanation', {
        packageName: ctx.packageName,
        diagnostic: this.diagnosticStatus,
        reason: this.diagnosticMessage,
      });

      return this.buildDeterministicExplanation(
        ctx,
        verifiedPatch,
        eligibilityLabel,
        executionLabel,
        this.diagnosticMessage
      );
    }
  }

  private static async generateContentWithRetry(
    model: any,
    prompt: string,
    maxRetries = 2
  ): Promise<string> {
    let lastError: any;
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        const result = await model.generateContent(prompt);
        const response = await result.response;
        return (response.text() || '').trim();
      } catch (err: any) {
        lastError = err;
        const msg = (err?.message || '').toLowerCase();
        const isNonRetryable =
          msg.includes('api_key_invalid') ||
          msg.includes('api key not valid') ||
          msg.includes('400 bad request') ||
          msg.includes('401') ||
          msg.includes('404') ||
          msg.includes('not found');
        if (isNonRetryable || attempt === maxRetries) {
          throw err;
        }
        const delayMs = 700 * (attempt + 1);
        logger.info('Gemini AI transient error, retrying with bounded backoff', {
          attempt: attempt + 1,
          delayMs,
          error: err?.message,
        });
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
    }
    throw lastError;
  }

  private static tryParseAIJson(rawText: string): {
    technicalSummary: string;
    simpleSummary: string;
    whatWentWrong: string;
    whyDangerous: string;
    remediationSteps: string[];
  } | null {
    try {
      const cleaned = rawText
        .replace(/^```json\s*/i, '')
        .replace(/^```\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim();
      const obj = JSON.parse(cleaned);
      if (obj && typeof obj.technicalSummary === 'string' && typeof obj.simpleSummary === 'string') {
        return {
          technicalSummary: obj.technicalSummary.trim(),
          simpleSummary: obj.simpleSummary.trim(),
          whatWentWrong: String(obj.whatWentWrong || obj.technicalSummary).trim(),
          whyDangerous: String(obj.whyDangerous || obj.simpleSummary).trim(),
          remediationSteps: Array.isArray(obj.remediationSteps)
            ? obj.remediationSteps.map((s: any) => String(s).trim()).filter(Boolean)
            : [],
        };
      }
    } catch {
      // Non-JSON response
    }
    return null;
  }

  private static buildDeterministicExplanation(
    ctx: VulnerabilityExplanationContext,
    verifiedPatch: string | undefined,
    eligibilityLabel: string,
    executionLabel: string,
    fallbackReason: string
  ): StructuredVulnerabilityExplanation {
    const sev = ctx.severity.toUpperCase();
    const advisoryRef = Array.from(new Set([ctx.cveId, ctx.osvId].filter(Boolean))).join(' / ');
    const cweText = ctx.cwe && ctx.cwe.length > 0 ? ` (${ctx.cwe.join(', ')})` : '';
    const lowerTitle = (ctx.title || '').toLowerCase();

    const riskCategory = this.classifyRiskPattern(lowerTitle);

    const technicalSummary = `${ctx.packageName}@${ctx.currentVersion} is affected by a ${sev} severity ${riskCategory.techTerm}${cweText}${advisoryRef ? ` tracked as ${advisoryRef}` : ''}. ${riskCategory.techMechanism}`;

    const simpleSummary = `An older version of ${ctx.packageName} (${ctx.currentVersion}) has a ${sev.toLowerCase()} security flaw that could ${riskCategory.plainImpact}. ${verifiedPatch ? `Updating to ${verifiedPatch} closes this gap.` : 'No automatic vendor patch is verified for this release yet.'}`;

    const cleanDescription =
      ctx.description && !ctx.description.startsWith('http')
        ? ctx.description.trim()
        : `"${ctx.title}" reported against ${ctx.packageName} version ${ctx.currentVersion}.`;

    const whatWentWrong = `${cleanDescription} ${riskCategory.rootCause}`;
    const whyDangerous = `${riskCategory.dangerExplanation} Severity is rated ${sev}${ctx.cvssScore ? ` (CVSS ${ctx.cvssScore})` : ''}.`;

    const remediationSteps = this.buildRemediationSteps(
      ctx.packageName,
      ctx.currentVersion,
      verifiedPatch,
      ctx.fixEligibility,
      ctx.hasFixAvailable
    );

    return this.assembleExplanation({
      source: 'deterministic_fallback',
      sourceLabel: 'Deterministic Security Analysis',
      fallbackReason,
      technicalSummary,
      simpleSummary,
      whatWentWrong,
      whyDangerous,
      remediationSteps,
      ctx,
      verifiedPatch,
      eligibilityLabel,
      executionLabel,
    });
  }

  private static classifyRiskPattern(lowerTitle: string): {
    techTerm: string;
    techMechanism: string;
    plainImpact: string;
    rootCause: string;
    dangerExplanation: string;
  } {
    if (lowerTitle.includes('prototype pollution')) {
      return {
        techTerm: 'Prototype Pollution vulnerability',
        techMechanism: 'Improper sanitization of recursive object property keys allows injection into Object.prototype.',
        plainImpact: 'let attackers tamper with shared program data or crash your app using specially crafted inputs',
        rootCause: 'Deep-merge or path-assignment helpers fail to guard __proto__, constructor, and prototype keys.',
        dangerExplanation: 'Mutating Object.prototype alters properties across every JavaScript object in the runtime, risking auth bypass or denial of service.',
      };
    }
    if (lowerTitle.includes('injection') || lowerTitle.includes('command') || lowerTitle.includes('rce') || lowerTitle.includes('code execution')) {
      return {
        techTerm: 'Arbitrary Code / Command Injection vulnerability',
        techMechanism: 'Untrusted input reaches an execution sink or template compiler without strict escaping or sandboxing.',
        plainImpact: 'allow attackers to run unauthorized system commands on your server',
        rootCause: 'User-controlled strings or option keys are interpolated into shell commands or dynamic code evaluators.',
        dangerExplanation: 'Successful exploitation grants attackers code execution under your Node.js process privileges, risking host data exfiltration.',
      };
    }
    if (lowerTitle.includes('redos') || lowerTitle.includes('denial of service') || lowerTitle.includes('dos')) {
      return {
        techTerm: 'Denial of Service (DoS / ReDoS) vulnerability',
        techMechanism: 'Pathological input triggers catastrophic backtracking or unbounded resource allocation on the event loop.',
        plainImpact: 'freeze or crash your server so legitimate users cannot access it',
        rootCause: 'Unbounded loops or exponential regular expressions block the single-threaded Node.js event loop.',
        dangerExplanation: 'A single crafted payload can peg CPU utilization at 100% and cause service-wide availability outages.',
      };
    }
    if (lowerTitle.includes('ssrf') || lowerTitle.includes('redirect') || lowerTitle.includes('request')) {
      return {
        techTerm: 'Request Forgery / Header Leakage vulnerability',
        techMechanism: 'Insufficient validation of redirect targets or outbound request parameters leaks credentials or internal endpoints.',
        plainImpact: 'trick your server into sending sensitive tokens or requests to attacker-controlled servers',
        rootCause: 'HTTP clients preserve Authorization headers across cross-origin redirects or accept unvalidated internal URLs.',
        dangerExplanation: 'Attackers can harvest API credentials or pivot into internal cloud metadata and private microservices.',
      };
    }
    if (lowerTitle.includes('traversal') || lowerTitle.includes('path')) {
      return {
        techTerm: 'Path Traversal vulnerability',
        techMechanism: 'Unnormalized filesystem paths allow escaping intended directories via ../ sequences.',
        plainImpact: 'expose private files stored on your server',
        rootCause: 'File-handling routines join user-provided path segments without canonical boundary checks.',
        dangerExplanation: 'External callers could read configuration files, source code, or credentials outside the public root.',
      };
    }
    return {
      techTerm: 'supply-chain dependency vulnerability',
      techMechanism: 'Flawed input validation or unsafe state handling exposes consumers to security compromise.',
      plainImpact: 'expose your application to unauthorized access, data tampering, or crashes',
      rootCause: 'Upstream advisory trackers confirmed unsafe behavior in the installed package version.',
      dangerExplanation: 'Running known-vulnerable dependencies increases exploit surface whenever untrusted inputs reach the affected code path.',
    };
  }

  private static buildRemediationSteps(
    packageName: string,
    currentVersion: string,
    verifiedPatch: string | undefined,
    fixEligibility?: string,
    hasFixAvailable?: boolean
  ): string[] {
    if (hasFixAvailable && verifiedPatch) {
      return [
        `Trigger "Apply Safe Fix" in SafeStack to update ${packageName} from ${currentVersion} to ${verifiedPatch} on an isolated fix branch.`,
        `SafeStack regenerates package-lock.json with --ignore-scripts and runs compatibility tests inside a hardened Docker container.`,
        `Verify the automated post-fix re-scan confirms the advisory is resolved, then review and approve the generated Pull Request.`,
      ];
    }
    if (fixEligibility === 'breaking_change' && verifiedPatch) {
      return [
        `Review release notes and breaking API changes between ${packageName}@${currentVersion} and ${verifiedPatch}.`,
        `Update ${packageName} manually on a dedicated test branch and refactor any incompatible API calls.`,
        `Run your test suite and re-scan in SafeStack to confirm remediation before merging.`,
      ];
    }
    if (fixEligibility === 'manual_review_required') {
      return [
        `Inspect the dependency tree (npm ls ${packageName}) to identify which direct dependency pulls in ${packageName}@${currentVersion}.`,
        verifiedPatch
          ? `Upgrade the parent package cleanly or configure a tested npm "overrides" entry targeting ${verifiedPatch}.`
          : `Monitor upstream parent packages for a patched release and test compatibility before pinning overrides.`,
        `Re-run SafeStack scan after lockfile regeneration to verify the transitive path is resolved.`,
      ];
    }
    return [
      `No verified upstream patch version is currently published for ${packageName}@${currentVersion}.`,
      `Evaluate whether the vulnerable API surface is reachable in your application and apply input validation or feature flags.`,
      `Track upstream security advisories and re-scan periodically or consider an actively maintained alternative package.`,
    ];
  }

  private static assembleExplanation(params: {
    source: 'gemini_ai' | 'deterministic_fallback';
    sourceLabel: string;
    model?: string;
    fallbackReason?: string;
    technicalSummary: string;
    simpleSummary: string;
    whatWentWrong: string;
    whyDangerous: string;
    remediationSteps: string[];
    ctx: VulnerabilityExplanationContext;
    verifiedPatch?: string;
    eligibilityLabel: string;
    executionLabel: string;
  }): StructuredVulnerabilityExplanation {
    const {
      source,
      sourceLabel,
      model,
      fallbackReason,
      technicalSummary,
      simpleSummary,
      whatWentWrong,
      whyDangerous,
      remediationSteps,
      ctx,
      verifiedPatch,
      eligibilityLabel,
      executionLabel,
    } = params;

    const noteHeader =
      source === 'deterministic_fallback'
        ? `> [!NOTE]\n> **Deterministic Security Analysis** (Live Gemini AI generation was not used: ${fallbackReason || 'Fallback active'})`
        : `> [!NOTE]\n> **Generated by ${sourceLabel}** — Grounded strictly in verified advisory data.`;

    const stepsMd = remediationSteps.map((s, idx) => `${idx + 1}. ${s}`).join('\n');
    const patchDisplay = verifiedPatch
      ? `\`${ctx.packageName}@${verifiedPatch}\` (verified upgrade from \`${ctx.currentVersion}\`)`
      : `No verified patch available for \`${ctx.packageName}@${ctx.currentVersion}\``;

    const markdown = `${noteHeader}

🔬 Technical Explanation
${technicalSummary}

💡 Simple Human-Readable Explanation
${simpleSummary}

🔴 What went wrong?
${whatWentWrong}

🧠 Why it matters
${whyDangerous}

📦 Affected package
\`${ctx.packageName}@${ctx.currentVersion}\` (${ctx.isDirect === false ? 'Transitive' : 'Direct'} dependency)

🎯 Recommended version
${patchDisplay}

🛠 Remediation Guidance
${stepsMd}

🔐 SafeStack Status & Eligibility
- **Fix Eligibility:** ${eligibilityLabel}
- **Execution Status:** ${executionLabel}
- **Safety Guarantee:** Automated updates execute only on isolated \`safestack/security-fix-...\` branches with Docker container verification and never alter \`main\`/\`master\`.`;

    return {
      source,
      sourceLabel,
      model,
      fallbackReason,
      technicalSummary,
      simpleSummary,
      whatWentWrong,
      whyDangerous,
      affectedPackage: ctx.packageName,
      installedVersion: ctx.currentVersion,
      patchedVersion: verifiedPatch,
      remediationSteps,
      fixEligibility: eligibilityLabel,
      executionStatus: executionLabel,
      generatedAt: new Date().toISOString(),
      markdown,
    };
  }

  private static formatEligibilityLabel(fixEligibility?: string, hasFixAvailable?: boolean): string {
    if (hasFixAvailable || fixEligibility === 'auto_fixable') return 'Automated Safe Fix Eligible';
    if (fixEligibility === 'breaking_change') return 'Manual Review Required (Breaking Major Change)';
    if (fixEligibility === 'manual_review_required') return 'Manual Review Required (Transitive Dependency)';
    return 'No Upstream Patch Available';
  }

  private static formatExecutionLabel(executionStatus?: string): string {
    if (executionStatus === 'fixed') return 'Resolved & Verified';
    if (executionStatus === 'fixing') return 'Fix Pipeline In Progress';
    if (executionStatus === 'ignored') return 'Marked Ignored by Reviewer';
    return 'Open (Not Yet Remediated)';
  }

  static isAvailable(): boolean {
    return this.isConfigured;
  }

  static getDiagnostics(): GeminiDiagnostics {
    return {
      status: this.diagnosticStatus,
      message: this.diagnosticMessage,
      model: this.currentModel,
      usingFallback: this.diagnosticStatus !== 'configured',
      hasKeyConfigured: !!(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim() !== ''),
    };
  }
}

// Initialize on module load
GeminiService.initialize();
