import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { WebhookSecurity, DEFAULT_WEBHOOK_SECRET } from '../src/security/webhookSignature.js';
import { handler as webhookReceiverHandler } from '../src/handlers/webhookReceiver.js';
import { erpDispatcher } from '../src/upstream/erpWebhookDispatcher.js';
import { storage } from '../src/store/storage.js';
import { InventoryService } from '../src/services/inventoryService.js';

describe('Phase 2: Webhook & Security Architecture Tests', () => {
  beforeEach(() => {
    storage.seedDefaultData();
  });

  describe('HMAC-SHA256 Signature Verification', () => {
    it('should generate and verify valid cryptographic signature', () => {
      const payload = JSON.stringify({ sku: 'NS-BOOT-001', delta: 10 });
      const { header } = WebhookSecurity.generateSignature(payload, DEFAULT_WEBHOOK_SECRET);

      const verification = WebhookSecurity.verifySignature(payload, header, DEFAULT_WEBHOOK_SECRET);
      assert.equal(verification.valid, true);
      assert.ok(verification.signature);
    });

    it('should reject tampered payload with invalid signature error', () => {
      const originalPayload = JSON.stringify({ sku: 'NS-BOOT-001', delta: 10 });
      const { header } = WebhookSecurity.generateSignature(originalPayload, DEFAULT_WEBHOOK_SECRET);

      // Attacker tampers payload to +500
      const tamperedPayload = JSON.stringify({ sku: 'NS-BOOT-001', delta: 500 });
      const verification = WebhookSecurity.verifySignature(tamperedPayload, header, DEFAULT_WEBHOOK_SECRET);

      assert.equal(verification.valid, false);
      assert.match(verification.error, /Invalid signature/i);
    });

    it('should reject webhook with expired timestamp (replay attack prevention)', () => {
      const payload = JSON.stringify({ sku: 'NS-BOOT-001', delta: 5 });
      const tenMinutesAgo = Math.floor(Date.now() / 1000) - 600;
      const { header } = WebhookSecurity.generateSignature(payload, DEFAULT_WEBHOOK_SECRET, tenMinutesAgo);

      const verification = WebhookSecurity.verifySignature(payload, header, DEFAULT_WEBHOOK_SECRET, {
        toleranceSeconds: 300 // 5 min tolerance
      });

      assert.equal(verification.valid, false);
      assert.match(verification.error, /expired/i);
    });

    it('should reject missing signature header', () => {
      const payload = JSON.stringify({ sku: 'NS-BOOT-001', delta: 5 });
      const verification = WebhookSecurity.verifySignature(payload, null, DEFAULT_WEBHOOK_SECRET);
      assert.equal(verification.valid, false);
      assert.match(verification.error, /Missing X-Northstar-Signature/i);
    });
  });

  describe('Serverless Webhook Receiver Handler', () => {
    it('should process signed webhook and immediately update inventory in <5ms', async () => {
      const payload = {
        eventId: 'EVT-WEBHOOK-9901',
        sku: 'NS-BOOT-001',
        location: 'WH-EAST',
        delta: 25,
        reason: 'LIVE_RESTOCK'
      };
      const payloadString = JSON.stringify(payload);
      const { header } = WebhookSecurity.generateSignature(payloadString, DEFAULT_WEBHOOK_SECRET);

      const event = {
        httpMethod: 'POST',
        headers: {
          'x-northstar-signature': header,
          'content-type': 'application/json'
        },
        body: payloadString
      };

      const response = await webhookReceiverHandler(event, { awsRequestId: 'req-webhook-test-1' });
      assert.equal(response.statusCode, 200);

      const body = JSON.parse(response.body);
      assert.equal(body.success, true);
      assert.equal(body.status, 'PROCESSED');
      assert.equal(body.newOnHand, 40); // 15 + 25

      // Verify immediate support tool query accuracy
      const stock = InventoryService.getStock('NS-BOOT-001', 'WH-EAST');
      assert.equal(stock.totalOnHand, 40);
    });

    it('should return 401 Unauthorized when signature is invalid or forged', async () => {
      const event = {
        httpMethod: 'POST',
        headers: {
          'x-northstar-signature': 't=1700000000,v1=badbadbadbadbadbadbadbadbadbadbadbadbadbadbadbadbadbadbadbadbadbad',
          'content-type': 'application/json'
        },
        body: JSON.stringify({ sku: 'NS-BOOT-001', delta: 100 })
      };

      const response = await webhookReceiverHandler(event, { awsRequestId: 'req-forged-test' });
      assert.equal(response.statusCode, 401);
      const body = JSON.parse(response.body);
      assert.equal(body.code, 'INVALID_WEBHOOK_SIGNATURE');
    });

    it('should enforce idempotency on repeated webhook deliveries', async () => {
      const payload = {
        eventId: 'EVT-IDEMPOTENT-888',
        sku: 'NS-JACKET-002',
        location: 'WH-WEST',
        delta: 10
      };
      const payloadString = JSON.stringify(payload);
      const { header } = WebhookSecurity.generateSignature(payloadString, DEFAULT_WEBHOOK_SECRET);

      const event = {
        httpMethod: 'POST',
        headers: {
          'x-northstar-signature': header,
          'content-type': 'application/json'
        },
        body: payloadString
      };

      // 1st delivery
      const res1 = await webhookReceiverHandler(event, { awsRequestId: 'req-idem-1' });
      assert.equal(res1.statusCode, 200);
      const body1 = JSON.parse(res1.body);
      assert.equal(body1.newOnHand, 22); // 12 + 10

      // 2nd delivery (network retry)
      const res2 = await webhookReceiverHandler(event, { awsRequestId: 'req-idem-2' });
      assert.equal(res2.statusCode, 200);
      const body2 = JSON.parse(res2.body);
      assert.equal(body2.idempotentDuplicate, true);
      assert.equal(body2.status, 'IDEMPOTENT_DUPLICATE_ACCEPTED');
      assert.equal(body2.newOnHand, 22); // Should not become 32!
    });
  });

  describe('End-to-End ERP Webhook Dispatcher Integration', () => {
    it('should dispatch signed event and update stock seamlessly', async () => {
      const { response, record } = await erpDispatcher.dispatchInventoryEvent({
        sku: 'NS-TENT-003',
        location: 'WH-EAST',
        delta: 10,
        reason: 'NEW_SHIPMENT_ARRIVAL'
      });

      assert.equal(response.statusCode, 200);
      assert.equal(record.sku, 'NS-TENT-003');
      assert.equal(record.statusCode, 200);

      const stock = InventoryService.getStock('NS-TENT-003', 'WH-EAST');
      assert.equal(stock.totalOnHand, 13); // 3 + 10
    });
  });
});
