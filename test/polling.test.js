import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { erpSystem } from '../src/upstream/erpServer.js';
import { InventoryPoller } from '../src/polling/inventoryPoller.js';
import { storage } from '../src/store/storage.js';
import { InventoryService } from '../src/services/inventoryService.js';

describe('Phase 1: Polling Architecture Tests', () => {
  let testPoller;

  beforeEach(() => {
    erpSystem.seedErpData();
    storage.seedDefaultData();
    testPoller = new InventoryPoller({ intervalMs: 1000 });
  });

  it('should sync ERP inventory changes when poll is executed', async () => {
    // 0. Perform initial baseline poll to align timestamps
    const baseline = await testPoller.executePoll();
    assert.equal(baseline.status, 'SYNCED');

    // 1. Initial local stock check
    const initialCheck = InventoryService.getStock('NS-BOOT-001', 'WH-EAST');
    assert.equal(initialCheck.totalOnHand, 15);

    // 2. Physical restock occurs at ERP (+20 boots)
    erpSystem.adjustStock('NS-BOOT-001', 'WH-EAST', 20, 'RESTOCK_DELIVERY');

    // 3. Before poller runs, local support tool still sees stale stock (15)
    const staleCheck = InventoryService.getStock('NS-BOOT-001', 'WH-EAST');
    assert.equal(staleCheck.totalOnHand, 15, 'Support tool sees stale data before poll');

    // 4. Poller runs
    const pollResult = await testPoller.executePoll();
    assert.equal(pollResult.status, 'SYNCED');
    assert.equal(pollResult.itemsUpdated, 1);

    // 5. After poller runs, local stock is now updated to 35
    const updatedCheck = InventoryService.getStock('NS-BOOT-001', 'WH-EAST');
    assert.equal(updatedCheck.totalOnHand, 35);
  });

  it('should record wasted polls when no inventory changes occurred', async () => {
    // First poll to baseline
    await testPoller.executePoll();

    // Second poll immediately with no changes in ERP
    const secondPoll = await testPoller.executePoll();
    assert.equal(secondPoll.status, 'NO_CHANGES');
    assert.equal(secondPoll.wasted, true);

    const metrics = testPoller.getMetrics();
    assert.equal(metrics.wastedPolls, 1);
    assert.equal(metrics.totalPolls, 2);
  });

  it('should accurately calculate wasted poll ratio over multiple cycles', async () => {
    // Baseline poll
    await testPoller.executePoll();

    // 4 empty polls
    await testPoller.executePoll();
    await testPoller.executePoll();
    await testPoller.executePoll();
    await testPoller.executePoll();

    const metrics = testPoller.getMetrics();
    assert.equal(metrics.totalPolls, 5);
    assert.equal(metrics.wastedPolls, 4);
    assert.equal(metrics.usefulPolls, 1);
    assert.equal(metrics.wastedPercentage, '80.0%');
  });

  it('should handle rate limiting error when polling exceeds limit', async () => {
    // Exceed rate limit on mock ERP (60 req/min)
    erpSystem.rateLimit.currentWindowRequests = 60;

    const result = await testPoller.executePoll();
    assert.equal(result.status, 'ERROR');
    assert.match(result.error, /429 Too Many Requests/i);
    assert.equal(testPoller.metrics.errors, 1);
  });
});
