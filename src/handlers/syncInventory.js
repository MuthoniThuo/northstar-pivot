import { InventoryService } from '../services/inventoryService.js';
import { ServerlessLogger } from '../utils/logger.js';
import { buildResponse, parseServerlessEvent } from '../serverlessAdapter.js';

/**
 * Serverless Function Handler: syncInventory
 * 
 * Ingests real-time inventory adjustments from warehouses, ERP, or logistics systems.
 * 
 * Signature: handler(event, context) -> Promise<{ statusCode, headers, body }>
 */
export async function handler(event = {}, context = {}) {
  const logger = new ServerlessLogger('syncInventory', context);
  const startTime = Date.now();

  try {
    const { body, headers } = parseServerlessEvent(event);

    const eventId = body.eventId || headers['idempotency-key'] || headers['Idempotency-Key'] || headers['x-event-id'];
    const { sku, location, delta, absoluteOnHand, reason, timestamp } = body;

    logger.info('Processing inventory sync event', { eventId, sku, location, delta, absoluteOnHand, reason });

    if (!sku) {
      return buildResponse(400, {
        success: false,
        error: 'Missing required field: sku'
      });
    }

    if (delta === undefined && absoluteOnHand === undefined) {
      return buildResponse(400, {
        success: false,
        error: 'Must provide either "delta" (e.g. +5, -2) or "absoluteOnHand" (e.g. 50)'
      });
    }

    const syncResult = InventoryService.syncInventory({
      eventId,
      sku,
      location: location || 'WH-EAST',
      delta,
      absoluteOnHand,
      reason: reason || 'WAREHOUSE_SYNC',
      timestamp: timestamp || new Date().toISOString()
    });

    if (syncResult.idempotentDuplicate) {
      logger.warn('Duplicate sync event received; returning cached idempotent response', { eventId, sku });
      return buildResponse(200, {
        ...syncResult,
        message: 'Duplicate event recognized; idempotent response returned without re-applying change',
        executionTimeMs: Date.now() - startTime
      });
    }

    logger.info('Inventory successfully synchronized', {
      sku: syncResult.sku,
      location: syncResult.location,
      newOnHand: syncResult.newOnHand,
      totalAvailableOverall: syncResult.totalAvailableOverall
    });

    return buildResponse(200, {
      ...syncResult,
      executionTimeMs: Date.now() - startTime
    });
  } catch (error) {
    logger.error('Failed to sync inventory event', error);
    return buildResponse(400, {
      success: false,
      error: error.message,
      executionTimeMs: Date.now() - startTime
    });
  }
}
