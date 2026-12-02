import { Router, Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import PullRequest from '../models/PullRequest';
import Fix from '../models/Fix';
import logger from '../utils/logger';
import config from '../config/environment';

import WebhookDelivery from '../models/WebhookDelivery';

const router = Router();

// In-memory bounded cache for fast replay / idempotency checks
const MAX_DELIVERY_CACHE_SIZE = 10000;
const processedDeliveries = new Map<string, number>();

/**
 * Verify GitHub webhook HMAC-SHA256 signature using timingSafeEqual.
 */
export function verifyGitHubSignature(
  payload: Buffer | string | undefined,
  signature: string | undefined,
  secret: string
): boolean {
  if (!signature || !secret || !payload) return false;
  if (!signature.startsWith('sha256=')) return false;

  try {
    const rawBuffer = Buffer.isBuffer(payload) ? payload : Buffer.from(payload);
    const expectedHex = crypto.createHmac('sha256', secret).update(rawBuffer).digest('hex');
    const expectedSignature = `sha256=${expectedHex}`;

    const sigBuffer = Buffer.from(signature);
    const expectedBuffer = Buffer.from(expectedSignature);

    if (sigBuffer.length !== expectedBuffer.length) {
      return false;
    }

    return crypto.timingSafeEqual(sigBuffer, expectedBuffer);
  } catch {
    return false;
  }
}

/**
 * Check if a webhook delivery has already been processed (replay attack / duplicate event).
 * Checks both in-memory cache and persistent database for restart resilience.
 */
export async function isDeliveryProcessed(deliveryId: string): Promise<boolean> {
  if (!deliveryId) return false;
  if (processedDeliveries.has(deliveryId)) return true;

  try {
    const existing = await WebhookDelivery.findOne({ deliveryId }).lean();
    if (existing) {
      processedDeliveries.set(deliveryId, Date.now());
      return true;
    }
  } catch {
    // Offline / unit-test fallback to memory cache
  }

  return false;
}

/**
 * Record delivery ID in cache with LRU eviction and persist to database.
 */
export async function markDeliveryProcessed(deliveryId: string, event: string = 'unknown'): Promise<void> {
  if (!deliveryId) return;
  if (processedDeliveries.size >= MAX_DELIVERY_CACHE_SIZE) {
    const iter = processedDeliveries.keys();
    for (let i = 0; i < 1000; i++) {
      const key = iter.next().value;
      if (key) processedDeliveries.delete(key);
    }
  }
  processedDeliveries.set(deliveryId, Date.now());

  try {
    await WebhookDelivery.create({ deliveryId, event });
  } catch {
    // Duplicate or offline DB non-fatal
  }
}

/**
 * Clear delivery cache (used in tests).
 */
export function clearDeliveryCache(): void {
  processedDeliveries.clear();
}

/**
 * POST /api/v1/webhooks/github
 * Safe, hardened GitHub webhook receiver.
 */
router.post('/github', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const signature = req.headers['x-hub-signature-256'] as string | undefined;
    const event = (req.headers['x-github-event'] as string) || 'unknown';
    const deliveryId = (req.headers['x-github-delivery'] as string) || '';

    const webhookSecret = process.env.GITHUB_WEBHOOK_SECRET || (config.nodeEnv !== 'production' ? 'safestack-github-webhook-secret' : '');
    if (!webhookSecret) {
      logger.error('GitHub webhook received but GITHUB_WEBHOOK_SECRET is not configured on this server');
      return res.status(500).json({
        success: false,
        error: {
          code: 'WEBHOOK_NOT_CONFIGURED',
          message: 'GitHub webhook secret is not configured on this server.',
        },
      });
    }

    // 1. Signature Verification
    const rawPayload = (req as any).rawBody || Buffer.from(JSON.stringify(req.body));
    const isValid = verifyGitHubSignature(rawPayload, signature, webhookSecret);

    if (!isValid) {
      logger.warn('GitHub webhook signature verification failed', {
        event,
        deliveryId,
        hasSignature: !!signature,
      });
      return res.status(401).json({
        success: false,
        error: {
          code: 'INVALID_SIGNATURE',
          message: 'HMAC-SHA256 signature verification failed. Provide a valid X-Hub-Signature-256.',
        },
      });
    }

    // 2. Replay & Idempotency Protection (checks memory + persistent DB)
    if (deliveryId && (await isDeliveryProcessed(deliveryId))) {
      logger.info('GitHub webhook delivery already processed (idempotent)', { deliveryId, event });
      return res.status(200).json({
        success: true,
        message: 'Event delivery already processed',
        deliveryId,
      });
    }

    if (deliveryId) {
      await markDeliveryProcessed(deliveryId, event);
    }

    // 3. Handle GitHub "ping" event
    if (event === 'ping') {
      logger.info('GitHub webhook ping received', { zen: req.body?.zen, hookId: req.body?.hook_id });
      return res.status(200).json({
        success: true,
        message: 'pong',
        zen: req.body?.zen,
      });
    }

    // 4. Handle "pull_request" events
    if (event === 'pull_request') {
      const action = req.body?.action;
      const prData = req.body?.pull_request;
      const prNumber = prData?.number;
      const headBranch = prData?.head?.ref;
      const repoFullName = req.body?.repository?.full_name;

      logger.info('Processing GitHub pull_request webhook event', {
        action,
        prNumber,
        headBranch,
        repo: repoFullName,
      });

      // Find matching PullRequest record
      const query: any[] = [];
      if (prNumber) query.push({ githubPrNumber: prNumber });
      if (headBranch) query.push({ headBranch });

      let localPr = null;
      if (query.length > 0) {
        localPr = await PullRequest.findOne({ $or: query });
      }

      if (action === 'closed') {
        const isMerged = !!prData?.merged;
        if (localPr) {
          if (isMerged) {
            localPr.status = 'merged';
            localPr.mergedAt = prData?.merged_at ? new Date(prData.merged_at) : new Date();
            localPr.mergedBy = prData?.merged_by?.login || 'github';
            await localPr.save();

            // When PR is merged, mark linked Fix as applied!
            if (localPr.fixId) {
              await Fix.findByIdAndUpdate(localPr.fixId, {
                status: 'applied',
                completedAt: new Date(),
              });
              logger.info('Fix marked as applied after GitHub PR merge', {
                fixId: localPr.fixId,
                prNumber,
              });
            }
          } else {
            localPr.status = 'closed';
            localPr.closedAt = prData?.closed_at ? new Date(prData.closed_at) : new Date();
            await localPr.save();
          }
        }
      } else if (action === 'reopened') {
        if (localPr) {
          localPr.status = 'open';
          await localPr.save();
        }
      }

      return res.status(200).json({
        success: true,
        message: `Handled pull_request event (${action})`,
        matchedLocalPr: !!localPr,
        prNumber,
      });
    }

    // 5. Default handler for other recognized events
    logger.info('GitHub webhook event acknowledged', { event, deliveryId });
    return res.status(200).json({
      success: true,
      message: `Event acknowledged: ${event}`,
    });
  } catch (error) {
    next(error);
  }
});

export default router;
