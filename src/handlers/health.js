import { buildResponse } from '../serverlessAdapter.js';
import { ServerlessLogger } from '../utils/logger.js';

/**
 * Serverless Function Handler: health
 * Quick liveness & health check for the serverless service.
 */
export async function handler(event = {}, context = {}) {
  const logger = new ServerlessLogger('health', context);
  logger.info('Health check ping received');

  return buildResponse(200, {
    status: 'healthy',
    service: 'northstar-inventory-sync-serverless',
    timestamp: new Date().toISOString(),
    uptimeSeconds: process.uptime()
  });
}
