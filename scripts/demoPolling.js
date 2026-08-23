import { erpSystem } from '../src/upstream/erpServer.js';
import { InventoryPoller } from '../src/polling/inventoryPoller.js';
import { storage } from '../src/store/storage.js';
import { InventoryService } from '../src/services/inventoryService.js';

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
  console.log(`\n${colors.bright}${colors.yellow}[PHASE 1 - POLLING] STEP ${step}: ${text}${colors.reset}`);
  console.log(`${colors.dim}──────────────────────────────────────────────────────────────────${colors.reset}`);
}

async function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function runPollingDemo() {
  erpSystem.seedErpData();
  storage.seedDefaultData();
  const poller = new InventoryPoller({ intervalMs: 3000 });

  banner('PHASE 1: POLLING ARCHITECTURE DEMO (THE PROBLEM)');
  console.log(`${colors.dim}Demonstrating polling lag, stale data window, and wasted network requests${colors.reset}`);

  // Initial Sync
  await poller.executePoll();

  // 1. Initial State
  subheader('1', 'Customer calls Support Rep: "Do you have NS-BOOT-001 in stock?"');
  let repView = InventoryService.getStock('NS-BOOT-001', 'WH-EAST');
  console.log(`  • Support Rep Tool Query: ${colors.bright}${repView.available} pairs available at WH-EAST${colors.reset}`);
  console.log(`  • ERP Master State:      ${erpSystem.getDirectStock('NS-BOOT-001').warehouses['WH-EAST']} pairs at WH-EAST`);

  // 2. Warehouse Restock Event occurs in ERP
  subheader('2', 'Warehouse receives sudden shipment (+50 boots) at ERP level');
  console.log(`${colors.blue}Loading dock scans barcode -> ERP stock updated instantly to 65 pairs.${colors.reset}`);
  erpSystem.adjustStock('NS-BOOT-001', 'WH-EAST', 50, 'BULK_RESTOCK_PO_9910');

  // 3. Stale Data Window Simulation
  subheader('3', 'Customer calls 2 seconds later (BEFORE poll interval triggers)');
  repView = InventoryService.getStock('NS-BOOT-001', 'WH-EAST');
  console.log(`${colors.red}❌ STALE DATA BUG DETECTED!${colors.reset}`);
  console.log(`  • ERP Actual Stock:       ${colors.green}65 units${colors.reset}`);
  console.log(`  • Support Rep Sees:       ${colors.red}${repView.available} units (STALE)${colors.reset}`);
  console.log(`  • Customer Impact:        Customer was told item is low on stock, lost sale!`);

  // 4. Poller finally wakes up and runs
  subheader('4', 'Periodic Poller wakes up on interval and executes poll');
  console.log(`${colors.magenta}Poller querying GET /api/erp/inventory...${colors.reset}`);
  const pollRes = await poller.executePoll();
  console.log(`${colors.green}✓ Poller ingested changes (${pollRes.itemsUpdated} item updated in ${pollRes.durationMs}ms)${colors.reset}`);

  repView = InventoryService.getStock('NS-BOOT-001', 'WH-EAST');
  console.log(`  • Support Rep Tool View is now finally updated to: ${colors.bright}${repView.available} units${colors.reset}`);

  // 5. Wasted Poll Overhead Demonstration
  subheader('5', 'Simulating 5 idle polling cycles when warehouse activity is low');
  for (let i = 1; i <= 5; i++) {
    const res = await poller.executePoll();
    console.log(`  • Poll #${i + 2}: Status=${res.status} | Wasted Call=${res.wasted ? '⚠️ YES (No changes)' : 'NO'}`);
  }

  const metrics = poller.getMetrics();
  console.log(`\n${colors.yellow}📊 Polling Efficiency Metrics:${colors.reset}`);
  console.log(`  • Total Poll Requests Made: ${metrics.totalPolls}`);
  console.log(`  • Wasted / Redundant Polls: ${metrics.wastedPolls} (${metrics.wastedPercentage})`);
  console.log(`  • Useful Polls:             ${metrics.usefulPolls}`);
  console.log(`  • Stale Data Risk Window:   Equal to poll interval (3–30 seconds delay)`);

  banner('POLLING DEMO COMPLETE -> CONCLUSION: WE NEED AN ARCHITECTURAL PIVOT TO WEBHOOKS!');
}

runPollingDemo().catch(console.error);
