/**
 * Mock Upstream Warehouse ERP System.
 * Simulates the centralized ERP database where warehouse stock receipts and audits occur.
 */

export class MockErpSystem {
  constructor() {
    this.stock = new Map();
    this.totalPollRequests = 0;
    this.lastModifiedTimes = new Map();
    this.rateLimit = {
      maxRequestsPerMinute: 60,
      currentWindowRequests: 0,
      windowStart: Date.now()
    };
    this.seedErpData();
  }

  seedErpData() {
    this.stock.clear();
    this.lastModifiedTimes.clear();
    this.totalPollRequests = 0;

    const initialData = [
      {
        sku: 'NS-BOOT-001',
        name: 'TrailMaster All-Weather Hiking Boot',
        warehouses: {
          'WH-EAST': 15,
          'WH-WEST': 8,
          'RETAIL-01': 4
        }
      },
      {
        sku: 'NS-JACKET-002',
        name: 'StormShield Waterproof Parka',
        warehouses: {
          'WH-EAST': 22,
          'WH-WEST': 12,
          'RETAIL-01': 2
        }
      },
      {
        sku: 'NS-TENT-003',
        name: 'SummitDome 4-Person Camping Tent',
        warehouses: {
          'WH-EAST': 3,
          'WH-WEST': 0,
          'RETAIL-01': 0
        }
      },
      {
        sku: 'NS-BOTTLE-004',
        name: 'HydroGrip 32oz Insulated Flask',
        warehouses: {
          'WH-EAST': 50,
          'WH-WEST': 45,
          'RETAIL-01': 15
        }
      }
    ];

    const now = new Date().toISOString();
    for (const item of initialData) {
      this.stock.set(item.sku, { ...item });
      this.lastModifiedTimes.set(item.sku, now);
    }
  }

  /**
   * Warehouse dock receives physical inventory or adjustment.
   */
  adjustStock(sku, warehouse, delta, reason = 'WAREHOUSE_RECEIPT') {
    const item = this.stock.get(sku.toUpperCase());
    if (!item) {
      throw new Error(`ERP Error: SKU ${sku} does not exist in master catalog`);
    }

    const currentQty = item.warehouses[warehouse] || 0;
    const newQty = currentQty + delta;
    if (newQty < 0) {
      throw new Error(`ERP Error: Negative stock adjustment rejected (Current: ${currentQty}, Delta: ${delta})`);
    }

    item.warehouses[warehouse] = newQty;
    const timestamp = new Date().toISOString();
    this.lastModifiedTimes.set(sku.toUpperCase(), timestamp);

    return {
      success: true,
      sku: item.sku,
      warehouse,
      previousQuantity: currentQty,
      newQuantity: newQty,
      delta,
      reason,
      updatedAt: timestamp
    };
  }

  /**
   * Endpoint polled by client applications: GET /api/erp/inventory
   */
  pollInventory({ sinceTimestamp = null } = {}) {
    this.totalPollRequests++;
    
    // Simulate rate limiting checks
    const now = Date.now();
    if (now - this.rateLimit.windowStart > 60000) {
      this.rateLimit.windowStart = now;
      this.rateLimit.currentWindowRequests = 0;
    }
    this.rateLimit.currentWindowRequests++;

    if (this.rateLimit.currentWindowRequests > this.rateLimit.maxRequestsPerMinute) {
      const err = new Error('429 Too Many Requests: ERP Polling Rate Limit Exceeded (60 req/min)');
      err.statusCode = 429;
      throw err;
    }

    const items = [];
    let hasChanges = false;

    for (const [sku, item] of this.stock.entries()) {
      const lastMod = this.lastModifiedTimes.get(sku);
      if (!sinceTimestamp || new Date(lastMod) > new Date(sinceTimestamp)) {
        hasChanges = true;
        items.push({
          sku: item.sku,
          name: item.name,
          warehouses: { ...item.warehouses },
          lastModified: lastMod
        });
      }
    }

    return {
      status: 200,
      timestamp: new Date().toISOString(),
      pollCount: this.totalPollRequests,
      hasChanges,
      itemCount: items.length,
      data: items
    };
  }

  getDirectStock(sku) {
    return this.stock.get(sku.toUpperCase()) || null;
  }
}

export const erpSystem = new MockErpSystem();
