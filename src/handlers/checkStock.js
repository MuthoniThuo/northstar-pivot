import { InventoryService } from '../services/inventoryService.js';
import { ServerlessLogger } from '../utils/logger.js';
import { buildResponse, parseServerlessEvent } from '../serverlessAdapter.js';

/**
 * Serverless Function Handler: checkStock
 * 
 * Invoked by Northstar Retail customer support tools to get real-time "Is this in stock?" status.
 * 
 * Signature: handler(event, context) -> Promise<{ statusCode, headers, body }>
 */
export async function handler(event = {}, context = {}) {
  const logger = new ServerlessLogger('checkStock', context);
  const startTime = Date.now();

  try {
    const { queryParams, path } = parseServerlessEvent(event);
    const sku = queryParams.sku || queryParams.SKU;
    const warehouse = queryParams.warehouse || queryParams.location;

    logger.info('Received stock check request', { sku, warehouse, path });

    // Handle catalog list if requested
    if (!sku && (queryParams.all === 'true' || path.endsWith('/catalog'))) {
      const catalog = InventoryService.listAll();
      logger.info('Retrieved complete catalog stock list', { itemCount: catalog.length });
      return buildResponse(200, {
        success: true,
        count: catalog.length,
        items: catalog,
        executionTimeMs: Date.now() - startTime
      });
    }

    if (!sku) {
      logger.warn('Stock check missing SKU query parameter');
      return buildResponse(400, {
        success: false,
        error: 'Missing required query parameter: sku (e.g. /inventory/stock?sku=NS-BOOT-001)'
      });
    }

    const stockResult = InventoryService.getStock(sku, warehouse);

    if (!stockResult.found) {
      logger.warn('SKU not found in inventory catalog', { sku });
      return buildResponse(404, {
        success: false,
        ...stockResult,
        executionTimeMs: Date.now() - startTime
      });
    }

    logger.info('Stock check successful', {
      sku: stockResult.sku,
      available: stockResult.available,
      inStock: stockResult.inStock
    });

    return buildResponse(200, {
      success: true,
      data: stockResult,
      executionTimeMs: Date.now() - startTime
    });
  } catch (error) {
    logger.error('Error during checkStock execution', error);
    return buildResponse(500, {
      success: false,
      error: error.message || 'Internal Server Error',
      executionTimeMs: Date.now() - startTime
    });
  }
}
