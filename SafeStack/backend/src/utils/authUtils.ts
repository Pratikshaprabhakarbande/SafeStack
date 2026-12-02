import { Request } from 'express';
import { AppError } from '../middleware/errorHandler';

export const DEMO_USER_ID = '000000000000000000000000';

/**
 * Validates that the requesting client has permission to view/modify the given project.
 * Uses TypeScript assertion signature to narrow project from null/undefined.
 * - Demo projects (DEMO_USER_ID) are publicly accessible for safe demonstration.
 * - Private user projects strictly require authentication (401) and ownership matching (403).
 */
export function assertProjectAccess<T>(
  project: T,
  req: Request
): asserts project is NonNullable<T> {
  if (!project) {
    throw new AppError('Project not found', 404, 'NOT_FOUND');
  }

  const projUserId = (project as any).userId?.toString();
  const isDemo = projUserId === DEMO_USER_ID;

  // Safe public demo projects do not require authorization
  if (isDemo) {
    return;
  }

  const currentUserId = ((req as any).user?.userId || (req as any).user?._id)?.toString();

  // If unauthenticated caller tries to access a private user project: 401 Unauthorized
  if (!currentUserId) {
    throw new AppError(
      'Authentication required: Please provide a valid Bearer token to access this private project',
      401,
      'UNAUTHORIZED'
    );
  }

  // If authenticated user is NOT the owner of the private project: 403 Forbidden
  if (projUserId !== currentUserId) {
    throw new AppError(
      'Access denied: You do not have permission to access or modify this project',
      403,
      'FORBIDDEN'
    );
  }
}
