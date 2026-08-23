import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { storage } from '../src/store/storage.js';
import { handler as checkStockHandler } from '../src/handlers/checkStock.js';
import { handler as syncInventoryHandler } from '../src/handlers/syncInventory.js';
import { handler as reserveStockHandler } from '../src/handlers/reserveStock.js';
import { handler as healthHandler } from '../src/handlers/health.js';

describe('Northstar Retail - Serverless Inventory Mini-Prototype', () => {
  beforeEach(() => {
    // Reset store to known baseline before each test
    storage.seedDefaultData();
  });

  describe('Health Handler', () => {
    it('should return 200 OK and healthy status', async () => {
      const response = await healthHandler({}, { awsRequestId: 'test-req-1' });
      assert.equal(response.statusCode, 200);
      const body = JSON.parse(response.body);
      assert.equal(body.status, 'healthy');
      assert.equal(body.service, 'northstar-inventory-sync-serverless');
    });
  });

  describe('checkStock Handler (Support Tool Query)', () => {
    it('should return accurate stock for a valid SKU across all warehouses', async () => {
      const event = {
        httpMethod: 'GET',
        queryStringParameters: { sku: 'NS-BOOT-001' }
      };
      const response = await checkStockHandler(event, { awsRequestId: 'test-check-1' });
      assert.equal(response.statusCode, 200);

      const body = JSON.parse(response.body);
      assert.equal(body.success, true);
      assert.equal(body.data.sku, 'NS-BOOT-001');
      assert.equal(body.data.inStock, true);
      // Total OnHand: 15 (WH-EAST) + 8 (WH-WEST) + 4 (RETAIL-01) = 27
      // Total Reserved: 2 (WH-EAST) + 0 (WH-WEST) + 1 (RETAIL-01) = 3
      // Total Available = 24
      assert.equal(body.data.totalOnHand, 27);
      assert.equal(body.data.totalReserved, 3);
      assert.equal(body.data.available, 24);
      assert.equal(body.data.locations['WH-EAST'].available, 13);
    });

    it('should filter stock by warehouse location', async () => {
      const event = {
        httpMethod: 'GET',
        queryStringParameters: { sku: 'NS-BOOT-001', warehouse: 'WH-EAST' }
      };
      const response = await checkStockHandler(event, { awsRequestId: 'test-check-2' });
      assert.equal(response.statusCode, 200);

      const body = JSON.parse(response.body);
      assert.equal(body.data.totalOnHand, 15);
      assert.equal(body.data.totalReserved, 2);
      assert.equal(body.data.available, 13);
    });

    it('should return 404 when SKU does not exist', async () => {
      const event = {
        httpMethod: 'GET',
        queryStringParameters: { sku: 'NON-EXISTENT-SKU' }
      };
      const response = await checkStockHandler(event, { awsRequestId: 'test-check-3' });
      assert.equal(response.statusCode, 404);
      const body = JSON.parse(response.body);
      assert.equal(body.found, false);
    });

    it('should return 400 when SKU query parameter is missing', async () => {
      const event = {
        httpMethod: 'GET',
        queryStringParameters: {}
      };
      const response = await checkStockHandler(event, { awsRequestId: 'test-check-4' });
      assert.equal(response.statusCode, 400);
      const body = JSON.parse(response.body);
      assert.match(body.error, /Missing required query parameter/i);
    });

    it('should return catalog list when requested', async () => {
      const event = {
        httpMethod: 'GET',
        queryStringParameters: { all: 'true' }
      };
      const response = await checkStockHandler(event, { awsRequestId: 'test-catalog-1' });
      assert.equal(response.statusCode, 200);
      const body = JSON.parse(response.body);
      assert.equal(body.success, true);
      assert.ok(body.count >= 4);
    });
  });

  describe('syncInventory Handler (Warehouse / ERP Ingestion)', () => {
    it('should adjust inventory with positive delta sync event', async () => {
      const event = {
        httpMethod: 'POST',
        body: {
          eventId: 'EVT-SYNC-1001',
          sku: 'NS-BOOT-001',
          location: 'WH-EAST',
          delta: 10,
          reason: 'SUPPLIER_SHIPMENT_RECEIVED'
        }
      };

      const response = await syncInventoryHandler(event, { awsRequestId: 'test-sync-1' });
      assert.equal(response.statusCode, 200);

      const body = JSON.parse(response.body);
      assert.equal(body.success, true);
      assert.equal(body.previousOnHand, 15);
      assert.equal(body.newOnHand, 25);
      assert.equal(body.availableAtLocation, 23); // 25 - 2 reserved
    });

    it('should update inventory to absolute quantity', async () => {
      const event = {
        httpMethod: 'POST',
        body: {
          eventId: 'EVT-AUDIT-2002',
          sku: 'NS-JACKET-002',
          location: 'WH-WEST',
          absoluteOnHand: 50,
          reason: 'PHYSICAL_INVENTORY_AUDIT'
        }
      };

      const response = await syncInventoryHandler(event, { awsRequestId: 'test-sync-2' });
      assert.equal(response.statusCode, 200);

      const body = JSON.parse(response.body);
      assert.equal(body.newOnHand, 50);
      assert.equal(body.previousOnHand, 12);
    });

    it('should enforce idempotency and not double-count duplicate events', async () => {
      const duplicateEvent = {
        httpMethod: 'POST',
        body: {
          eventId: 'EVT-UNIQUE-777',
          sku: 'NS-TENT-003',
          location: 'WH-EAST',
          delta: 5,
          reason: 'STOCK_RESTOCK'
        }
      };

      // First invocation
      const res1 = await syncInventoryHandler(duplicateEvent, { awsRequestId: 'test-sync-idem-1' });
      assert.equal(res1.statusCode, 200);
      const body1 = JSON.parse(res1.body);
      assert.equal(body1.newOnHand, 8); // 3 + 5

      // Second invocation with identical eventId (e.g. network retry)
      const res2 = await syncInventoryHandler(duplicateEvent, { awsRequestId: 'test-sync-idem-2' });
      assert.equal(res2.statusCode, 200);
      const body2 = JSON.parse(res2.body);
      assert.equal(body2.idempotentDuplicate, true);
      assert.equal(body2.newOnHand, 8); // Should NOT be 13!

      // Verify stored state is still 8
      const product = storage.getProduct('NS-TENT-003');
      assert.equal(product.locations['WH-EAST'].onHand, 8);
    });

    it('should reject invalid negative stock delta', async () => {
      const event = {
        httpMethod: 'POST',
        body: {
          sku: 'NS-BOOT-001',
          location: 'WH-EAST',
          delta: -999, // exceeds 15 on hand
          reason: 'OVER_DEDUCTION'
        }
      };

      const response = await syncInventoryHandler(event, { awsRequestId: 'test-sync-err-1' });
      assert.equal(response.statusCode, 400);
      const body = JSON.parse(response.body);
      assert.match(body.error, /negative stock/i);
    });
  });

  describe('reserveStock Handler (Support Hold & Release)', () => {
    it('should place a reservation hold for a customer support ticket', async () => {
      const event = {
        httpMethod: 'POST',
        body: {
          sku: 'NS-BOOT-001',
          location: 'WH-EAST',
          quantity: 2,
          supportTicketId: 'TICKET-9921',
          customerId: 'CUST-441'
        }
      };

      const response = await reserveStockHandler(event, { awsRequestId: 'test-res-1' });
      assert.equal(response.statusCode, 201);

      const body = JSON.parse(response.body);
      assert.equal(body.success, true);
      assert.ok(body.reservationId);
      assert.equal(body.quantityReserved, 2);
      assert.equal(body.remainingAvailableAtLocation, 11); // was 13, now 11
    });

    it('should reject reservation if requested quantity exceeds available stock', async () => {
      const event = {
        httpMethod: 'POST',
        body: {
          sku: 'NS-TENT-003', // onHand 3, reserved 3 -> available = 0
          location: 'WH-EAST',
          quantity: 1,
          supportTicketId: 'TICKET-1111'
        }
      };

      const response = await reserveStockHandler(event, { awsRequestId: 'test-res-2' });
      assert.equal(response.statusCode, 400);
      const body = JSON.parse(response.body);
      assert.match(body.error, /Insufficient available stock/i);
    });

    it('should release an active reservation and restore available stock', async () => {
      // Step 1: Create reservation
      const reserveEvent = {
        httpMethod: 'POST',
        body: {
          sku: 'NS-BOOT-001',
          location: 'WH-EAST',
          quantity: 3,
          supportTicketId: 'TICKET-555'
        }
      };
      const resResult = await reserveStockHandler(reserveEvent, { awsRequestId: 'test-res-create' });
      const { reservationId } = JSON.parse(resResult.body);

      // Step 2: Release reservation
      const releaseEvent = {
        httpMethod: 'POST',
        path: '/inventory/release',
        body: { reservationId }
      };
      const releaseResult = await reserveStockHandler(releaseEvent, { awsRequestId: 'test-res-release' });
      assert.equal(releaseResult.statusCode, 200);
      const releaseBody = JSON.parse(releaseResult.body);
      assert.equal(releaseBody.status, 'RELEASED');

      // Step 3: Stock available count restored
      const stockRes = await checkStockHandler(
        { httpMethod: 'GET', queryStringParameters: { sku: 'NS-BOOT-001', warehouse: 'WH-EAST' } },
        {}
      );
      const stockBody = JSON.parse(stockRes.body);
      assert.equal(stockBody.data.available, 13);
    });
  });
});
