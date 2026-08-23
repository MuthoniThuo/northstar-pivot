import { WebhookSecurity, DEFAULT_WEBHOOK_SECRET } from '../security/webhookSignature.js';
import { handler as webhookReceiverHandler } from '../handlers/webhookReceiver.js';
import { ServerlessLogger } from '../utils/logger.js';

/**
 * Phase 2 Architecture: ERP Webhook Dispatcher
 * 
 * Automatically fires signed webhook events whenever physical warehouse actions occur,
 * delivering sub-millisecond push synchronization.
 */
export class ErpWebhookDispatcher {
  constructor(secret = DEFAULT_WEBHOOK_SECRET) {
    this.secret = secret;
    this.logger = new ServerlessLogger('ErpWebhookDispatcher');
    this.dispatchedEvents = [];
  }

  /**
   * Dispatches a signed webhook payload directly to the serverless webhook receiver.
   */
  async dispatchInventoryEvent({ eventId, sku, location = 'WH-EAST', delta, absoluteOnHand, reason = 'LIVE_ERP_EVENT', tamperedBody = null, overrideTimestamp = null }) {
    const rawEventId = eventId || `EVT-WH-${Date.now()}-${Math.random().toString(36).substring(2, 7).toUpperCase()}`;
    const payload = {
      eventId: rawEventId,
      sku: sku.toUpperCase(),
      location: location.toUpperCase(),
      delta,
      absoluteOnHand,
      reason,
      timestamp: new Date().toISOString()
    };

    const payloadString = JSON.stringify(payload);
    const ts = overrideTimestamp !== null ? overrideTimestamp : Math.floor(Date.now() / 1000);
    const { header } = WebhookSecurity.generateSignature(payloadString, this.secret, ts);

    // Allow simulating tampered payload for security testing
    const finalBody = tamperedBody ? tamperedBody : payloadString;

    const event = {
      httpMethod: 'POST',
      path: '/webhooks/inventory-update',
      headers: {
        'content-type': 'application/json',
        'x-northstar-signature': header,
        'x-event-id': rawEventId,
        'x-timestamp': String(ts)
      },
      body: finalBody
    };

    this.logger.info('Dispatching signed webhook event to Northstar serverless receiver', {
      eventId: rawEventId,
      sku,
      location,
      delta
    });

    const startTime = Date.now();
    const response = await webhookReceiverHandler(event, { awsRequestId: `webhook-call-${rawEventId}` });
    const latencyMs = Date.now() - startTime;

    const record = {
      eventId: rawEventId,
      sku,
      location,
      delta,
      statusCode: response.statusCode,
      latencyMs,
      timestamp: new Date().toISOString()
    };

    this.dispatchedEvents.push(record);
    return {
      response,
      record
    };
  }
}

export const erpDispatcher = new ErpWebhookDispatcher();
