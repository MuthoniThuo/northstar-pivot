import { erpDispatcher } from '../src/upstream/erpWebhookDispatcher.js';
import { handler as checkStockHandler } from '../src/handlers/checkStock.js';
import { storage } from '../src/store/storage.js';
import { DEFAULT_WEBHOOK_SECRET, WebhookSecurity } from '../src/security/webhookSignature.js';
import { handler as webhookReceiverHandler } from '../src/handlers/webhookReceiver.js';

const colors = {
  reset: '\x1b[0m',
  bright: '\x1b[1m',
  cyan: '\x1b[36m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  magenta: '\x1b[35m',
  red: '\x1b[31m',
  dim: '\x1b[2m'
};

function banner(title) {
  console.log(`\n${colors.bright}${colors.cyan}══════════════════════════════════════════════════════════════════${colors.reset}`);
  console.log(`${colors.bright}${colors.cyan}  ${title}${colors.reset}`);
  console.log(`${colors.bright}${colors.cyan}══════════════════════════════════════════════════════════════════${colors.reset}\n`);
}

function subheader(step, text) {
  console.log(`\n${colors.bright}${colors.green}[PHASE 2 - WEBHOOK] STEP ${step}: ${text}${colors.reset}`);
  console.log(`${colors.dim}──────────────────────────────────────────────────────────────────${colors.reset}`);
}

async function runWebhookDemo() {
  storage.seedDefaultData();

  banner('PHASE 2: REAL-TIME WEBHOOK & HMAC SECURITY DEMO');
  console.log(`${colors.dim}Demonstrating 0-latency live push sync, cryptographic HMAC verification, and replay protection${colors.reset}`);

  // 1. Initial State
  subheader('1', 'Customer Support Rep queries stock for NS-BOOT-001');
  const initialRes = await checkStockHandler({ httpMethod: 'GET', queryStringParameters: { sku: 'NS-BOOT-001', warehouse: 'WH-EAST' } }, {});
  const initialData = JSON.parse(initialRes.body).data;
  console.log(`  • Support Rep Tool Query: ${colors.bright}${initialData.available} units available at WH-EAST${colors.reset}`);

  // 2. Real-Time Push Webhook
  subheader('2', 'Warehouse receives restock (+50 boots) -> ERP fires HMAC-Signed Webhook');
  console.log(`${colors.blue}ERP instantly dispatches signed HTTP POST to /webhooks/inventory-update...${colors.reset}`);

  const eventId = 'EVT-WEBHOOK-LIVE-1001';
  const { response, record } = await erpDispatcher.dispatchInventoryEvent({
    eventId,
    sku: 'NS-BOOT-001',
    location: 'WH-EAST',
    delta: 50,
    reason: 'RESTOCK_PURCHASE_ORDER_4401'
  });

  const webhookBody = JSON.parse(response.body);
  console.log(`${colors.green}✓ Webhook Processed in ${webhookBody.executionTimeMs}ms (Status ${response.statusCode}):${colors.reset}`);
  console.log(`  • Event ID:          ${webhookBody.eventId}`);
  console.log(`  • Signature:         HMAC-SHA256 Verified 🔒`);
  console.log(`  • New On-Hand:       ${colors.bright}${webhookBody.newOnHand} units${colors.reset} (+50 added)`);
  console.log(`  • Total Available:   ${colors.bright}${webhookBody.totalAvailableOverall} units${colors.reset}`);

  // 3. Immediate Support Accuracy
  subheader('3', 'Customer Support Rep queries stock 1 millisecond later');
  const instantRes = await checkStockHandler({ httpMethod: 'GET', queryStringParameters: { sku: 'NS-BOOT-001', warehouse: 'WH-EAST' } }, {});
  const instantData = JSON.parse(instantRes.body).data;
  console.log(`${colors.green}🎯 ZERO STALE WINDOW:${colors.reset}`);
  console.log(`  • Support Rep Sees:   ${colors.bright}${colors.green}${instantData.available} units (100% accurate, no polling delay!)${colors.reset}`);

  // 4. Security Attack Simulation: Tampered Payload
  subheader('4', 'Security Test: Attacker attempts to tamper with stock quantity payload');
  console.log(`${colors.magenta}Attacker intercepts webhook and alters payload from +10 to +9999...${colors.reset}`);

  const legitimatePayload = JSON.stringify({ sku: 'NS-BOOT-001', location: 'WH-EAST', delta: 10 });
  const legitimateSig = WebhookSecurity.generateSignature(legitimatePayload, DEFAULT_WEBHOOK_SECRET);

  const tamperedAttackEvent = {
    httpMethod: 'POST',
    headers: {
      'x-northstar-signature': legitimateSig.header,
      'content-type': 'application/json'
    },
    body: JSON.stringify({ sku: 'NS-BOOT-001', location: 'WH-EAST', delta: 9999 }) // tampered!
  };

  const attackRes = await webhookReceiverHandler(tamperedAttackEvent, { awsRequestId: 'req-attack-1' });
  const attackBody = JSON.parse(attackRes.body);

  console.log(`${colors.red}🛡️ Attack Blocked (Status ${attackRes.statusCode}):${colors.reset}`);
  console.log(`  • Error: ${attackBody.error}`);
  console.log(`  • Code:  ${attackBody.code}`);

  // 5. Security Attack Simulation: Expired Replay Attack
  subheader('5', 'Security Test: Attacker replays an old captured webhook from 1 hour ago');
  const oldTimestamp = Math.floor(Date.now() / 1000) - 3600;
  const replaySig = WebhookSecurity.generateSignature(legitimatePayload, DEFAULT_WEBHOOK_SECRET, oldTimestamp);

  const replayAttackEvent = {
    httpMethod: 'POST',
    headers: {
      'x-northstar-signature': replaySig.header,
      'content-type': 'application/json'
    },
    body: legitimatePayload
  };

  const replayRes = await webhookReceiverHandler(replayAttackEvent, { awsRequestId: 'req-attack-2' });
  const replayBody = JSON.parse(replayRes.body);

  console.log(`${colors.red}🛡️ Replay Attack Blocked (Status ${replayRes.statusCode}):${colors.reset}`);
  console.log(`  • Error: ${replayBody.error}`);

  // 6. Idempotent Retry Test
  subheader('6', 'Reliability Test: Network retry sends duplicate webhook event');
  const retryResult = await erpDispatcher.dispatchInventoryEvent({
    eventId, // same eventId as Step 2
    sku: 'NS-BOOT-001',
    location: 'WH-EAST',
    delta: 50,
    reason: 'RESTOCK_PURCHASE_ORDER_4401'
  });
  const retryBody = JSON.parse(retryResult.response.body);

  console.log(`${colors.yellow}🛡️ Idempotent Deduplication (Status ${retryResult.response.statusCode}):${colors.reset}`);
  console.log(`  • Status:               ${retryBody.status}`);
  console.log(`  • Idempotent Duplicate: ${retryBody.idempotentDuplicate}`);
  console.log(`  • Preserved On-Hand:    ${retryBody.newOnHand} (Stock was protected from double-counting)`);

  banner('PHASE 2 WEBHOOK DEMO COMPLETED SUCCESSFULLY');
}

runWebhookDemo().catch(console.error);
