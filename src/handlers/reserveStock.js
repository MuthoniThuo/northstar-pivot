import { InventoryService } from '../services/inventoryService.js';
import { ServerlessLogger } from '../utils/logger.js';
import { buildResponse, parseServerlessEvent } from '../serverlessAdapter.js';

/**
 * Serverless Function Handler: reserveStock
 * 
 * Allows customer support reps to place/release temporary holds on stock during high-touch calls.
 * 
 * Signature: handler(event, context) -> Promise<{ statusCode, headers, body }>
 */
export async function handler(event = {}, context = {}) {
  const logger = new ServerlessLogger('reserveStock', context);
  const startTime = Date.now();

  try {
    const { body, httpMethod, path } = parseServerlessEvent(event);

    // Support release action
    if (path.endsWith('/release') || body.action === 'RELEASE') {
      const reservationId = body.reservationId;
      if (!reservationId) {
        return buildResponse(400, {
          success: false,
          error: 'Missing required field: reservationId'
        });
      }
      logger.info('Releasing inventory reservation', { reservationId });
      const releaseResult = InventoryService.releaseReservation(reservationId);
      return buildResponse(200, {
        ...releaseResult,
        executionTimeMs: Date.now() - startTime
      });
    }

    const { sku, location, quantity, supportTicketId, customerId } = body;

    logger.info('Attempting stock reservation for support rep', { sku, location, quantity, supportTicketId });

    if (!sku) {
      return buildResponse(400, {
        success: false,
        error: 'Missing required field: sku'
      });
    }

    const reserveResult = InventoryService.reserveStock({
      sku,
      location: location || 'WH-EAST',
      quantity: quantity !== undefined ? Number(quantity) : 1,
      supportTicketId,
      customerId
    });

    logger.info('Stock reservation created', {
      reservationId: reserveResult.reservationId,
      sku: reserveResult.sku,
      location: reserveResult.location,
      remainingAvailable: reserveResult.remainingAvailableAtLocation
    });

    return buildResponse(201, {
      ...reserveResult,
      executionTimeMs: Date.now() - startTime
    });
  } catch (error) {
    logger.error('Stock reservation failed', error);
    return buildResponse(400, {
      success: false,
      error: error.message,
      executionTimeMs: Date.now() - startTime
    });
  }
}
