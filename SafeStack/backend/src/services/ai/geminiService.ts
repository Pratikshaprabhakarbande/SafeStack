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

  static async generateExplanation(
    packageName: string,
    currentVersion: string,
    title: string,
    description: string,
    severity: string,
    recommendedVersion?: string
  ): Promise<string> {
    const safeRecommended = recommendedVersion || 'latest safe version';

    if (!this.isConfigured || !this.genAI) {
      return this.generatePlaceholderExplanation(
        packageName,
        currentVersion,
        title,
        description,
        severity,
        safeRecommended,
        'GEMINI_API_KEY is unconfigured'
      );
    }

    try {
      const model = this.genAI.getGenerativeModel({ model: this.currentModel });

      const prompt = `You are SafeStack AI, an expert software supply-chain cybersecurity assistant. Explain this security vulnerability to a developer in a clear, professional, and student-friendly format.

Package: ${packageName}
Current Version: ${currentVersion}
Recommended Version: ${safeRecommended}
Vulnerability Title: ${title}
Description: ${description}
Severity: ${severity.toUpperCase()}

Please provide a response using EXACTLY this Markdown format:

🔴 What happened?
[Explain in 2 simple sentences what the vulnerability is]

🧠 Why it matters
[Explain the security impact and risk, such as prototype pollution, command execution, or denial of service]

📦 Affected package
\`${packageName}@${currentVersion}\`

🎯 Recommended version
\`${packageName}@${safeRecommended}\`

🛠 SafeStack recommendation
[Explain how updating the dependency resolves the issue]

🧪 What SafeStack will test
[Explain that package compatibility and automated tests will be executed in a Docker sandbox]

🔐 Safety guarantee
SafeStack executes this fix inside an isolated workspace branch (\`safestack/security-fix-...\`) and will never directly modify your main/production branch. You maintain full ownership over reviewing and merging the pull request.`;

      const result = await model.generateContent(prompt);
      const response = await result.response;
      const text = response.text();

      if (text && text.trim().length > 50) {
        logger.info('Generated live Gemini AI explanation', { packageName, length: text.length });
        this.diagnosticStatus = 'configured';
        this.diagnosticMessage = 'Last generation succeeded';
        return text;
      }

      return this.generatePlaceholderExplanation(
        packageName,
        currentVersion,
        title,
        description,
        severity,
        safeRecommended,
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
        packageName,
        diagnostic: this.diagnosticStatus,
        reason: this.diagnosticMessage,
      });

      return this.generatePlaceholderExplanation(
        packageName,
        currentVersion,
        title,
        description,
        severity,
        safeRecommended,
        this.diagnosticMessage
      );
    }
  }

  private static generatePlaceholderExplanation(
    packageName: string,
    currentVersion: string,
    title: string,
    description: string,
    severity: string,
    recommendedVersion: string,
    fallbackReason: string = 'Live AI generation unavailable'
  ): string {
    return `> [!NOTE]
> **Deterministic Security Analysis** (Live Gemini AI generation was not used: ${fallbackReason})

🔴 What happened?
The package \`${packageName}\` (version \`${currentVersion}\`) contains a known **${severity.toUpperCase()}** severity flaw: "${title}".

🧠 Why it matters
${description || 'Unpatched dependency vulnerabilities can allow unauthorized code execution, prototype pollution, or service disruption in production environments.'}

📦 Affected package
\`${packageName}@${currentVersion}\`

🎯 Recommended version
\`${packageName}@${recommendedVersion}\`

🛠 SafeStack recommendation
Upgrade \`${packageName}\` from version \`${currentVersion}\` to \`${recommendedVersion}\` to apply the vendor security patch.

🧪 What SafeStack will test
SafeStack will regenerate package lockfiles, execute dependency tree analysis, and run automated unit tests in an isolated sandbox.

🔐 Safety guarantee
SafeStack executes this fix inside an isolated workspace branch (\`safestack/security-fix-...\`) and will never directly modify your main/production branch. You maintain full ownership over reviewing and merging the pull request.`;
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
