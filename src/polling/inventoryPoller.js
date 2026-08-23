import { erpSystem } from '../upstream/erpServer.js';
import { storage } from '../store/storage.js';
import { ServerlessLogger } from '../utils/logger.js';

/**
 * Phase 1 Architecture: Periodic Polling Sync Service
 * 
 * Periodically issues HTTP GET requests to the upstream ERP API
 * to detect and apply inventory changes.
 */
export class InventoryPoller {
  constructor(options = {}) {
    this.intervalMs = options.intervalMs || 5000; // default 5s
    this.timer = null;
    this.isRunning = false;
    this.lastSyncTimestamp = null;
    this.logger = new ServerlessLogger('InventoryPoller');

    // Metrics for comparing Polling vs Webhooks
    this.metrics = {
      totalPolls: 0,
      wastedPolls: 0, // Polls that returned 0 changes
      usefulPolls: 0,
      itemsUpdated: 0,
      errors: 0,
      staleWindows: [] // durations items spent stale before poller caught them
    };
  }

  /**
   * Execute a single poll cycle against upstream ERP.
   */
  async executePoll() {
    this.metrics.totalPolls++;
    const startTime = Date.now();

    try {
      this.logger.debug('Polling upstream ERP for inventory updates...', {
        sinceTimestamp: this.lastSyncTimestamp
      });

      const response = erpSystem.pollInventory({
        sinceTimestamp: this.lastSyncTimestamp
      });

      if (!response.hasChanges || response.data.length === 0) {
        this.metrics.wastedPolls++;
        this.logger.debug('Poll complete: No new changes from ERP (Wasted network call)');
        return {
          status: 'NO_CHANGES',
          wasted: true,
          durationMs: Date.now() - startTime
        };
      }

      this.metrics.usefulPolls++;
      let updatedCount = 0;

      for (const item of response.data) {
        let localProduct = storage.getProduct(item.sku);
        if (!localProduct) {
          localProduct = {
            sku: item.sku,
            name: item.name,
            category: 'General',
            lowStockThreshold: 5,
            locations: {},
            lastUpdated: new Date().toISOString()
          };
        }

        // Apply ERP warehouse numbers to local state
        for (const [wh, qty] of Object.entries(item.warehouses)) {
          if (!localProduct.locations[wh]) {
            localProduct.locations[wh] = { onHand: 0, reserved: 0 };
          }
          localProduct.locations[wh].onHand = qty;
        }

        localProduct.lastUpdated = item.lastModified;
        storage.saveProduct(localProduct);
        updatedCount++;
      }

      this.lastSyncTimestamp = response.timestamp;
      this.metrics.itemsUpdated += updatedCount;

      this.logger.info('Poll successful: Synced changed items from ERP', {
        itemsUpdated: updatedCount,
        durationMs: Date.now() - startTime
      });

      return {
        status: 'SYNCED',
        wasted: false,
        itemsUpdated: updatedCount,
        durationMs: Date.now() - startTime
      };
    } catch (error) {
      this.metrics.errors++;
      this.logger.error('Polling cycle failed', error);
      return {
        status: 'ERROR',
        error: error.message,
        durationMs: Date.now() - startTime
      };
    }
  }

  /**
   * Start recurring background polling.
   */
  start() {
    if (this.isRunning) return;
    this.isRunning = true;
    this.logger.info(`Starting inventory poller with interval: ${this.intervalMs}ms`);

    this.timer = setInterval(async () => {
      await this.executePoll();
    }, this.intervalMs);
  }

  /**
   * Stop background polling.
   */
  stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.isRunning = false;
    this.logger.info('Stopped inventory poller');
  }

  getMetrics() {
    const wastedPercentage = this.metrics.totalPolls > 0
      ? ((this.metrics.wastedPolls / this.metrics.totalPolls) * 100).toFixed(1)
      : '0.0';

    return {
      ...this.metrics,
      wastedPercentage: `${wastedPercentage}%`
    };
  }

  resetMetrics() {
    this.metrics = {
      totalPolls: 0,
      wastedPolls: 0,
      usefulPolls: 0,
      itemsUpdated: 0,
      errors: 0,
      staleWindows: []
    };
    this.lastSyncTimestamp = null;
  }
}

export const poller = new InventoryPoller();
