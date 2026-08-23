import { handler as checkStockHandler } from '../src/handlers/checkStock.js';
import { handler as syncInventoryHandler } from '../src/handlers/syncInventory.js';
import { handler as reserveStockHandler } from '../src/handlers/reserveStock.js';
import { storage } from '../src/store/storage.js';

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
  console.log(`\n${colors.bright}${colors.yellow}[STEP ${step}] ${text}${colors.reset}`);
  console.log(`${colors.dim}──────────────────────────────────────────────────────────────────${colors.reset}`);
}

async function runDemo() {
  storage.seedDefaultData();

  banner('NORTHSTAR RETAIL CO. - SERVERLESS INVENTORY SYNC DEMO');
  console.log(`${colors.dim}Simulating Serverless Function Invocations for Support Tool & Live Sync${colors.reset}`);

  // -------------------------------------------------------------
  // STEP 1: Support agent queries stock
  // -------------------------------------------------------------
  subheader('1', 'Customer Support Agent asks: "Is SKU NS-BOOT-001 in stock?"');
  console.log(`${colors.blue}Invoking Serverless Handler: checkStock (GET /inventory/stock?sku=NS-BOOT-001)${colors.reset}`);

  const checkEvent1 = {
    httpMethod: 'GET',
    queryStringParameters: { sku: 'NS-BOOT-001' }
  };
  const res1 = await checkStockHandler(checkEvent1, { awsRequestId: 'req-support-101' });
  const data1 = JSON.parse(res1.body).data;

  console.log(`${colors.green}✓ Response Received (Status ${res1.statusCode}):${colors.reset}`);
  console.log(`  • Product:           ${data1.name} (${data1.sku})`);
  console.log(`  • Total On Hand:     ${data1.totalOnHand}`);
  console.log(`  • Total Reserved:    ${data1.totalReserved}`);
  console.log(`  • Available to Sell: ${colors.bright}${data1.available}${colors.reset}`);
  console.log(`  • In Stock Status:   ${data1.inStock ? '🟢 YES' : '🔴 NO'}`);
  console.log(`  • Warehouse Breakdown:`);
  for (const [loc, val] of Object.entries(data1.locations)) {
    console.log(`     - ${loc.padEnd(10)}: OnHand=${val.onHand}, Reserved=${val.reserved}, Available=${val.available}`);
  }

  // -------------------------------------------------------------
  // STEP 2: Live Ingestion - Warehouse restock arrives
  // -------------------------------------------------------------
  subheader('2', 'Warehouse receives restock (+15 units at WH-EAST)');
  console.log(`${colors.blue}Invoking Serverless Handler: syncInventory (POST /inventory/sync)${colors.reset}`);

  const syncEvent = {
    httpMethod: 'POST',
    body: {
      eventId: 'EVT-SHIPMENT-8801',
      sku: 'NS-BOOT-001',
      location: 'WH-EAST',
      delta: 15,
      reason: 'SUPPLIER_PURCHASE_ORDER_RECEIPT'
    }
  };
  const res2 = await syncInventoryHandler(syncEvent, { awsRequestId: 'req-event-sync-202' });
  const data2 = JSON.parse(res2.body);

  console.log(`${colors.green}✓ Ingestion Synced (Status ${res2.statusCode}):${colors.reset}`);
  console.log(`  • Event ID:          ${data2.eventId}`);
  console.log(`  • Warehouse:         ${data2.location}`);
  console.log(`  • Previous OnHand:   ${data2.previousOnHand}`);
  console.log(`  • New OnHand:        ${colors.bright}${data2.newOnHand}${colors.reset} (+15 added)`);
  console.log(`  • New Overall Avail: ${colors.bright}${data2.totalAvailableOverall}${colors.reset}`);

  // -------------------------------------------------------------
  // STEP 3: Support rep re-checks stock (Immediate Real-Time Visibility)
  // -------------------------------------------------------------
  subheader('3', 'Customer Support Agent checks stock again after live sync');
  console.log(`${colors.blue}Invoking Serverless Handler: checkStock (GET /inventory/stock?sku=NS-BOOT-001)${colors.reset}`);

  const checkEvent2 = {
    httpMethod: 'GET',
    queryStringParameters: { sku: 'NS-BOOT-001' }
  };
  const res3 = await checkStockHandler(checkEvent2, { awsRequestId: 'req-support-103' });
  const data3 = JSON.parse(res3.body).data;

  console.log(`${colors.green}✓ Immediate Real-Time Result:${colors.reset}`);
  console.log(`  • Available to Sell: ${colors.bright}${colors.green}${data3.available} units (up from ${data1.available})${colors.reset}`);
  console.log(`  • WH-EAST Available: ${data3.locations['WH-EAST'].available} units (was ${data1.locations['WH-EAST'].available})`);

  // -------------------------------------------------------------
  // STEP 4: Support rep reserves items for an active customer ticket
  // -------------------------------------------------------------
  subheader('4', 'Support Agent places a hold on 2 units for Customer CUST-901');
  console.log(`${colors.blue}Invoking Serverless Handler: reserveStock (POST /inventory/reserve)${colors.reset}`);

  const reserveEvent = {
    httpMethod: 'POST',
    body: {
      sku: 'NS-BOOT-001',
      location: 'WH-EAST',
      quantity: 2,
      supportTicketId: 'TICKET-7842',
      customerId: 'CUST-901'
    }
  };
  const res4 = await reserveStockHandler(reserveEvent, { awsRequestId: 'req-support-res-404' });
  const data4 = JSON.parse(res4.body);

  console.log(`${colors.green}✓ Hold Confirmed (Status ${res4.statusCode}):${colors.reset}`);
  console.log(`  • Reservation ID:    ${data4.reservationId}`);
  console.log(`  • Reserved Quantity: ${data4.quantityReserved}`);
  console.log(`  • WH-EAST Remaining: ${data4.remainingAvailableAtLocation}`);

  // -------------------------------------------------------------
  // STEP 5: Idempotency Protection - Network retry sends duplicate event
  // -------------------------------------------------------------
  subheader('5', 'Network Retry sends duplicate sync event (eventId: EVT-SHIPMENT-8801)');
  console.log(`${colors.magenta}Simulating distributed serverless retry of the same event...${colors.reset}`);

  const res5 = await syncInventoryHandler(syncEvent, { awsRequestId: 'req-retry-505' });
  const data5 = JSON.parse(res5.body);

  console.log(`${colors.yellow}🛡️ Idempotency Protection Triggered (Status ${res5.statusCode}):${colors.reset}`);
  console.log(`  • Idempotent Duplicate: ${colors.bright}${data5.idempotentDuplicate}${colors.reset}`);
  console.log(`  • Message:              ${data5.message}`);
  console.log(`  • OnHand preserved at:  ${data5.newOnHand} (Stock was NOT double-incremented)`);

  // -------------------------------------------------------------
  // STEP 6: Complete Catalog Overview
  // -------------------------------------------------------------
  subheader('6', 'Northstar Real-Time Inventory Catalog Overview');
  const catalogRes = await checkStockHandler({ httpMethod: 'GET', queryStringParameters: { all: 'true' } }, {});
  const catalog = JSON.parse(catalogRes.body).items;

  console.log(`\n${'SKU'.padEnd(15)} ${'Product Name'.padEnd(38)} ${'On-Hand'.padEnd(10)} ${'Reserved'.padEnd(10)} ${'Available'.padEnd(10)} Status`);
  console.log('─'.repeat(95));
  for (const item of catalog) {
    const statusStr = item.inStock ? `${colors.green}IN STOCK${colors.reset}` : `${colors.red}OUT OF STOCK${colors.reset}`;
    console.log(
      `${item.sku.padEnd(15)} ${item.name.substring(0, 36).padEnd(38)} ${String(item.totalOnHand).padEnd(10)} ${String(item.totalReserved).padEnd(10)} ${colors.bright}${String(item.available).padEnd(10)}${colors.reset} ${statusStr}`
    );
  }

  banner('DEMO COMPLETED SUCCESSFULLY');
}

runDemo().catch(console.error);
