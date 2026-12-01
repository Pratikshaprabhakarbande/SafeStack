/**
 * Utility for establishing stable, deterministic project identities
 * across SafeStack imports and uploads.
 */

export function escapeRegex(text: string): string {
  return text.replace(/[-[\]{}()*+?.,\\^$|#\s]/g, '\\$&');
}

export const GENERIC_PROJECT_NAMES = new Set([
  'app',
  'my-app',
  'frontend',
  'backend',
  'client',
  'server',
  'web',
  'api',
  'project',
  'node-app',
  'test',
  'demo',
  'starter',
  'workspace',
  'root',
  'main',
  'source',
  'src',
  'dist',
  'build',
  'example',
  'examples',
  'template',
  'sample',
  'samples',
]);

export function isGenericProjectName(name?: string): boolean {
  if (!name) return true;
  const clean = name.toLowerCase().trim();
  return GENERIC_PROJECT_NAMES.has(clean) || clean.length <= 2;
}

export interface ProjectIdentityParams {
  type: 'upload' | 'github';
  name?: string;
  githubOwner?: string;
  githubRepo?: string;
  githubRepoId?: number;
  originalFilename?: string;
}

/**
 * Computes a deterministic identity key for a project.
 *
 * For GitHub repositories:
 * - If numeric githubRepoId is known: "github:id:<repoId>"
 * - Fallback: "github:<owner>/<repo>"
 *
 * For ZIP uploads:
 * - If package.json name is distinctive (not generic like 'app' or 'frontend'):
 *   "upload:<cleanName>"
 * - If package.json name is generic or missing:
 *   "upload:<cleanFilename>" (protects distinct projects from accidentally merging)
 */
export function computeProjectKey(params: ProjectIdentityParams): string {
  if (params.type === 'github') {
    if (params.githubRepoId) {
      return `github:id:${params.githubRepoId}`;
    }
    const owner = (params.githubOwner || '').toLowerCase().trim();
    const repo = (params.githubRepo || '').replace(/\.git$/i, '').toLowerCase().trim();
    return `github:${owner}/${repo}`;
  }

  const cleanName = (params.name || '').toLowerCase().trim();
  const cleanFilename = (params.originalFilename || '')
    .replace(/\.zip$/i, '')
    .toLowerCase()
    .trim();

  // Guard against generic names accidentally colliding across different projects
  if (cleanName && !isGenericProjectName(cleanName)) {
    return `upload:${cleanName}`;
  }

  if (cleanFilename) {
    return `upload:${cleanFilename}`;
  }

  return `upload:${cleanName || 'unnamed-project'}`;
}

/**
 * Generates all candidate keys that could correspond to this GitHub repository,
 * covering repoId, owner/repo slug, and case variations.
 */
export function getGitHubCandidateKeys(owner: string, repo: string, repoId?: number): string[] {
  const cleanOwner = (owner || '').toLowerCase().trim();
  const cleanRepo = (repo || '').replace(/\.git$/i, '').toLowerCase().trim();
  const keys: string[] = [];

  if (repoId) {
    keys.push(`github:id:${repoId}`);
  }
  if (cleanOwner && cleanRepo) {
    keys.push(`github:${cleanOwner}/${cleanRepo}`);
  }

  return keys;
}
