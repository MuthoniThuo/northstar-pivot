import { storage } from '../store/storage.js';

/**
 * Service encapsulating Northstar Retail's core inventory calculations and updates.
 */
export class InventoryService {
  /**
   * Check real-time stock for support reps.
   * @param {string} sku
   * @param {string|null} warehouseFilter
   */
  static getStock(sku, warehouseFilter = null) {
    if (!sku) {
      throw new Error('SKU is required');
    }

    const product = storage.getProduct(sku);
    if (!product) {
      return {
        found: false,
        sku: sku.toUpperCase(),
        message: `Product with SKU ${sku.toUpperCase()} not found in catalog`
      };
    }

    const normalizedFilter = warehouseFilter ? warehouseFilter.toUpperCase() : null;
    let totalOnHand = 0;
    let totalReserved = 0;
    const locationBreakdown = {};

    for (const [loc, data] of Object.entries(product.locations)) {
      if (normalizedFilter && loc !== normalizedFilter) {
        continue;
      }
      const available = Math.max(0, data.onHand - data.reserved);
      totalOnHand += data.onHand;
      totalReserved += data.reserved;
      locationBreakdown[loc] = {
        onHand: data.onHand,
        reserved: data.reserved,
        available
      };
    }

    if (normalizedFilter && Object.keys(locationBreakdown).length === 0) {
      return {
        found: true,
        sku: product.sku,
        name: product.name,
        warehouse: normalizedFilter,
        message: `No inventory records for warehouse ${normalizedFilter}`,
        totalOnHand: 0,
        totalReserved: 0,
        available: 0,
        inStock: false,
        lowStock: true,
        locations: {}
      };
    }

    const totalAvailable = Math.max(0, totalOnHand - totalReserved);
    const inStock = totalAvailable > 0;
    const isLowStock = totalAvailable <= product.lowStockThreshold;

    return {
      found: true,
      sku: product.sku,
      name: product.name,
      category: product.category,
      lowStockThreshold: product.lowStockThreshold,
      totalOnHand,
      totalReserved,
      available: totalAvailable,
      inStock,
      lowStock: isLowStock,
      locations: locationBreakdown,
      lastUpdated: product.lastUpdated
    };
  }

  /**
   * Process a live inventory sync event from warehouse/ERP.
   * Includes idempotency protection.
   */
  static syncInventory({ eventId, sku, location = 'WH-EAST', delta, absoluteOnHand, reason = 'LIVE_SYNC', timestamp }) {
    if (!sku) {
      throw new Error('SKU is required for inventory sync');
    }
    if (delta === undefined && absoluteOnHand === undefined) {
      throw new Error('Either delta or absoluteOnHand must be specified');
    }

    // Idempotency check: if eventId provided and already processed, return previous result
    if (eventId && storage.hasIdempotencyKey(eventId)) {
      const cached = storage.getIdempotencyRecord(eventId);
      return {
        ...cached.response,
        idempotentDuplicate: true,
        cachedAt: cached.recordedAt
      };
    }

    let product = storage.getProduct(sku);
    if (!product) {
      // Auto-initialize new SKU if not yet in store
      product = {
        sku: sku.toUpperCase(),
        name: `Product ${sku.toUpperCase()}`,
        category: 'General',
        lowStockThreshold: 5,
        locations: {},
        lastUpdated: new Date().toISOString()
      };
    }

    const locKey = location.toUpperCase();
    if (!product.locations[locKey]) {
      product.locations[locKey] = { onHand: 0, reserved: 0 };
    }

    const currentLoc = product.locations[locKey];
    const previousOnHand = currentLoc.onHand;

    if (absoluteOnHand !== undefined) {
      if (absoluteOnHand < 0) {
        throw new Error('absoluteOnHand cannot be negative');
      }
      currentLoc.onHand = Number(absoluteOnHand);
    } else if (delta !== undefined) {
      const newOnHand = currentLoc.onHand + Number(delta);
      if (newOnHand < 0) {
        throw new Error(`Adjustment would result in negative stock (current: ${currentLoc.onHand}, delta: ${delta})`);
      }
      currentLoc.onHand = newOnHand;
    }

    storage.saveProduct(product);

    const stockSummary = this.getStock(sku);
    const result = {
      success: true,
      eventId: eventId || null,
      sku: product.sku,
      location: locKey,
      previousOnHand,
      newOnHand: currentLoc.onHand,
      reserved: currentLoc.reserved,
      availableAtLocation: Math.max(0, currentLoc.onHand - currentLoc.reserved),
      totalAvailableOverall: stockSummary.available,
      inStock: stockSummary.inStock,
      reason,
      syncedAt: new Date().toISOString()
    };

    if (eventId) {
      storage.setIdempotencyRecord(eventId, result);
    }

    return result;
  }

  /**
   * Reserve stock on behalf of a support agent during customer interaction.
   */
  static reserveStock({ sku, location = 'WH-EAST', quantity = 1, supportTicketId, customerId }) {
    if (!sku) throw new Error('SKU is required');
    if (quantity <= 0) throw new Error('Reservation quantity must be greater than 0');

    const product = storage.getProduct(sku);
    if (!product) {
      throw new Error(`SKU ${sku.toUpperCase()} not found`);
    }

    const locKey = location.toUpperCase();
    const locData = product.locations[locKey];
    if (!locData) {
      throw new Error(`Location ${locKey} does not exist for product ${sku.toUpperCase()}`);
    }

    const currentAvailable = locData.onHand - locData.reserved;
    if (currentAvailable < quantity) {
      throw new Error(
        `Insufficient available stock at ${locKey} for SKU ${sku.toUpperCase()}. Available: ${currentAvailable}, Requested: ${quantity}`
      );
    }

    locData.reserved += quantity;
    storage.saveProduct(product);

    const reservationId = `RES-${Date.now()}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`;
    const reservation = {
      id: reservationId,
      sku: product.sku,
      location: locKey,
      quantity,
      supportTicketId: supportTicketId || 'N/A',
      customerId: customerId || 'N/A',
      status: 'ACTIVE',
      createdAt: new Date().toISOString()
    };

    storage.saveReservation(reservation);

    return {
      success: true,
      reservationId,
      sku: product.sku,
      location: locKey,
      quantityReserved: quantity,
      remainingAvailableAtLocation: locData.onHand - locData.reserved,
      supportTicketId: reservation.supportTicketId,
      createdAt: reservation.createdAt
    };
  }

  /**
   * Release an active reservation.
   */
  static releaseReservation(reservationId) {
    if (!reservationId) throw new Error('reservationId is required');

    const reservation = storage.getReservation(reservationId);
    if (!reservation) {
      throw new Error(`Reservation ${reservationId} not found`);
    }

    if (reservation.status !== 'ACTIVE') {
      return { success: false, message: `Reservation ${reservationId} is already ${reservation.status}` };
    }

    const product = storage.getProduct(reservation.sku);
    if (product && product.locations[reservation.location]) {
      product.locations[reservation.location].reserved = Math.max(
        0,
        product.locations[reservation.location].reserved - reservation.quantity
      );
      storage.saveProduct(product);
    }

    reservation.status = 'RELEASED';
    reservation.releasedAt = new Date().toISOString();
    storage.saveReservation(reservation);

    return {
      success: true,
      reservationId,
      sku: reservation.sku,
      status: 'RELEASED',
      releasedAt: reservation.releasedAt
    };
  }

  /**
   * Get all catalog items with summarized stock.
   */
  static listAll() {
    const products = storage.getAllProducts();
    return products.map(p => this.getStock(p.sku));
  }
}
