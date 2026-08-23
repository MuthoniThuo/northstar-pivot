# Northstar Retail Co. – Live Inventory Sync (Architectural Pivot)

> **Sprint 2 | Architectural Pivot Project**  
> **Evolution:** From Phase 1 (Periodic Polling) to Phase 2 (Real-Time Webhooks & HMAC Security)  
> **Client Goal:** Deliver 100% accurate, sub-5ms "Is this in stock?" answers for customer support tools.

---

## 📌 Architecture Evolution & The Pivot

```
PHASE 1: POLLING ARCHITECTURE (PULL MODEL - DEPRECATED)
[Support Tool] ─── (Stale Stock) ◄─── [Local Cache] ◄─── (Periodic Poll every 5-30s) ─── [Upstream ERP]
* Problems: 5–30s stale window, 70%+ wasted API calls, 429 rate-limiting risks.

                             ⬇  THE ARCHITECTURAL PIVOT  ⬇

PHASE 2: SERVERLESS WEBHOOK ARCHITECTURE (PUSH MODEL - RECOMMENDED)
[Warehouse ERP] ── Signed Webhook (HMAC-SHA256) ──► [Serverless Webhook Receiver] ──► [Inventory State]
                                                                                              │
[Support Tool] ◄──────────── (Instant 0-Latency Real-Time Stock) ────────────────────────────┘
* Benefits: 0ms stale window, 0% wasted calls, cryptographic security, replay protection, idempotency.
```

---

## 🚀 Quick Start & Scripts

### Prerequisites
- Node.js (v18+ or v24+ recommended, zero external dependencies required)

### Run Tests & Demonstrations

```bash
# 1. Run Complete Test Suite (25 Tests)
npm test

# 2. Run Phase 1 Polling Demo (Demonstrating the stale window & wasted calls)
npm run demo:polling

# 3. Run Phase 2 Webhook Demo (Demonstrating 0-latency sync & HMAC security)
npm run demo:webhook

# 4. Run Comparative Benchmark Tool (Side-by-side performance table)
npm run compare:sync

# 5. Start Local Serverless HTTP Runner
npm start
```

---

## 📊 Benchmark Summary: Polling vs Webhook

| Performance Metric | v1 Polling Sync | v2 Webhook Sync |
| :--- | :--- | :--- |
| **Sync Model** | Pull-Based (Scheduled Interval) | Push-Based (Event-Driven) |
| **Update Latency** | 5 – 30 seconds (Stale Gap) | **< 5 ms (Instantaneous)** |
| **Support Query Stale Rate** | 70% – 100% Stale queries | **0.0% (100% accurate)** |
| **Network Call Overhead** | High (Continuous polling) | **Zero wasted requests** |
| **Wasted Calls (0 changes)** | **66.7% – 90.0% Wasted** | **0.0% Wasted** |
| **Security Layer** | API Key / Network IP | **HMAC-SHA256 Cryptographic Signatures** |
| **Replay Protection** | None | **Timestamp tolerance window (300s)** |
| **Cost Model** | Wasted compute polling idle state | **Pay strictly per warehouse event** |

---

## 📂 Project Structure

```
northstar-inventory-serverless/
├── PIVOT_REPORT.md                 # Architecture Decision Record (ADR) & Benchmark Report
├── JOURNAL.md                      # Solo Recon Learning & Blocker Journal
├── README.md                       # Project Overview & API Documentation
├── package.json                    # Project scripts & configuration
├── src/
│   ├── handlers/
│   │   ├── checkStock.js          # Serverless function: Support rep stock query
│   │   ├── webhookReceiver.js     # Serverless function: HMAC-verified push webhook receiver
│   │   ├── syncInventory.js       # Serverless function: Core sync handler
│   │   ├── reserveStock.js        # Serverless function: Support hold & release
│   │   └── health.js              # Serverless function: Health liveness check
│   ├── security/
│   │   └── webhookSignature.js    # HMAC-SHA256 signature generator & constant-time verifier
│   ├── upstream/
│   │   ├── erpServer.js           # Mock ERP system with rate limits for polling
│   │   └── erpWebhookDispatcher.js # Mock ERP automated signed webhook dispatcher
│   ├── polling/
│   │   └── inventoryPoller.js     # Phase 1: Periodic Poller service & metrics tracker
│   ├── services/
│   │   └── inventoryService.js    # Core domain business logic & calculations
│   ├── store/
│   │   └── storage.js             # Shared state & Idempotency registry
│   ├── utils/
│   │   └── logger.js              # CloudWatch-compatible structured JSON logger
│   ├── serverlessAdapter.js       # Event/Context parser & HTTP proxy builder
│   └── localServer.js             # Local dev server simulating serverless runtime
├── test/
│   ├── inventory.test.js          # Core inventory & reservation tests (13 tests)
│   ├── polling.test.js            # Phase 1 Polling tests (4 tests)
│   └── webhook.test.js            # Phase 2 Webhook & Security tests (8 tests)
└── scripts/
    ├── demo.js                    # End-to-end interactive demo
    ├── demoPolling.js             # Phase 1 Polling demonstration script
    ├── demoWebhook.js             # Phase 2 Webhook demonstration script
    └── compareSync.js             # Comparative benchmark measuring Polling vs Webhook
```

---

## 📜 Commit History
1. `feat(inventory): implement v1 polling sync architecture with ERP mock and poll scheduler`
2. `feat(inventory): pivot to v2 real-time webhook sync architecture with HMAC verification and idempotency`
3. `docs(architecture): add ADR and pivot performance comparison report for polling vs webhook`
