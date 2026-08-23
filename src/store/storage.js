/**
 * Storage Layer for Inventory & Idempotency.
 * Simulates a cloud data store (e.g. DynamoDB / Redis) accessed by serverless functions.
 */

export class InventoryStorage {
  constructor() {
    this.inventory = new Map();
    this.idempotencyRecords = new Map();
    this.reservations = new Map();
    this.seedDefaultData();
  }

  seedDefaultData() {
    this.inventory.clear();
    this.idempotencyRecords.clear();
    this.reservations.clear();

    const sampleProducts = [
      {
        sku: 'NS-BOOT-001',
        name: 'TrailMaster All-Weather Hiking Boot',
        category: 'Footwear',
        lowStockThreshold: 5,
        locations: {
          'WH-EAST': { onHand: 15, reserved: 2 },
          'WH-WEST': { onHand: 8, reserved: 0 },
          'RETAIL-01': { onHand: 4, reserved: 1 }
        },
        lastUpdated: new Date().toISOString()
      },
      {
        sku: 'NS-JACKET-002',
        name: 'StormShield Waterproof Parka',
        category: 'Apparel',
        lowStockThreshold: 10,
        locations: {
          'WH-EAST': { onHand: 22, reserved: 4 },
          'WH-WEST': { onHand: 12, reserved: 0 },
          'RETAIL-01': { onHand: 2, reserved: 2 }
        },
        lastUpdated: new Date().toISOString()
      },
      {
        sku: 'NS-TENT-003',
        name: 'SummitDome 4-Person Camping Tent',
        category: 'Equipment',
        lowStockThreshold: 3,
        locations: {
          'WH-EAST': { onHand: 3, reserved: 3 },
          'WH-WEST': { onHand: 0, reserved: 0 },
          'RETAIL-01': { onHand: 0, reserved: 0 }
        },
        lastUpdated: new Date().toISOString()
      },
      {
        sku: 'NS-BOTTLE-004',
        name: 'HydroGrip 32oz Insulated Flask',
        category: 'Accessories',
        lowStockThreshold: 20,
        locations: {
          'WH-EAST': { onHand: 50, reserved: 5 },
          'WH-WEST': { onHand: 45, reserved: 10 },
          'RETAIL-01': { onHand: 15, reserved: 0 }
        },
        lastUpdated: new Date().toISOString()
      }
    ];

    for (const item of sampleProducts) {
      this.inventory.set(item.sku.toUpperCase(), item);
    }
  }

  getProduct(sku) {
    if (!sku) return null;
    return this.inventory.get(sku.toUpperCase()) || null;
  }

  getAllProducts() {
    return Array.from(this.inventory.values());
  }

  saveProduct(product) {
    product.lastUpdated = new Date().toISOString();
    this.inventory.set(product.sku.toUpperCase(), product);
    return product;
  }

  // Idempotency support to prevent double-processing in distributed serverless invocations
  hasIdempotencyKey(key) {
    return this.idempotencyRecords.has(key);
  }

  getIdempotencyRecord(key) {
    return this.idempotencyRecords.get(key);
  }

  setIdempotencyRecord(key, response) {
    this.idempotencyRecords.set(key, {
      response,
      recordedAt: new Date().toISOString()
    });
  }

  // Support Agent Reservations
  saveReservation(reservation) {
    this.reservations.set(reservation.id, reservation);
    return reservation;
  }

  getReservation(reservationId) {
    return this.reservations.get(reservationId) || null;
  }

  deleteReservation(reservationId) {
    return this.reservations.delete(reservationId);
  }

  listReservations() {
    return Array.from(this.reservations.values());
  }
}

// Global shared singleton for the execution runtime
export const storage = new InventoryStorage();
