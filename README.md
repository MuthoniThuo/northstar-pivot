# Northstar Retail Co. - Live Inventory Sync (Serverless Mini-Prototype)

> **Sprint 2 | Solo Recon Assignment 1**  
> **Topic:** Serverless Functions (Function-as-a-Service / FaaS)  
> **Client Goal:** Live inventory synchronization service so customer support tools receive accurate, real-time "Is this in stock?" answers.

---

## 📌 Architecture Overview

This prototype demonstrates a production-grade serverless architecture for inventory synchronization and real-time support queries:

```
                                 ┌────────────────────────────────────────────────────────┐
                                 │                   SERVERLESS COMPUTE                   │
                                 │                                                        │
[Support Tool] ── HTTP GET ────► │  checkStock.handler()                                  │
                                 │    - Instant multi-warehouse stock calculation         │
                                 │    - Real-time availability breakdown                  │
                                 │                                                        │
[Warehouse ERP] ── HTTP POST ──► │  syncInventory.handler()                               │ ───► [Inventory Store]
 (Restock/Audit)                 │    - Real-time stock delta / absolute count            │       (Atomic State &
                                 │    - Idempotency deduplication via eventId             │        Idempotency Cache)
                                 │                                                        │
[Support Hold] ── HTTP POST ───► │  reserveStock.handler()                                │
                                 │    - Atomic inventory reservation / release            │
                                 └────────────────────────────────────────────────────────┘
```

---

## 🚀 Quick Start

### Prerequisites
- Node.js (v18+ or v24+ recommended, zero external dependencies required)

### Installation
```bash
cd northstar-inventory-serverless
npm install
```

### 1. Run Automated Test Suite
Runs all 13 unit and integration tests using Node's native test runner:
```bash
npm test
```

### 2. Run Interactive Live Demo Simulation
Runs an end-to-end multi-step scenario showing live warehouse sync, support tool queries, hold reservations, and idempotency protection:
```bash
npm run demo
```

### 3. Start Local Serverless Dev Server
Starts the local serverless HTTP adapter on port 3000:
```bash
npm start
```

---

## 📡 API Reference

### 1. Check Stock (`GET /inventory/stock`)
Query real-time stock levels for a specific SKU.
```http
GET /inventory/stock?sku=NS-BOOT-001 HTTP/1.1
```
**Sample Response (200 OK):**
```json
{
  "success": true,
  "data": {
    "found": true,
    "sku": "NS-BOOT-001",
    "name": "TrailMaster All-Weather Hiking Boot",
    "category": "Footwear",
    "lowStockThreshold": 5,
    "totalOnHand": 27,
    "totalReserved": 3,
    "available": 24,
    "inStock": true,
    "lowStock": false,
    "locations": {
      "WH-EAST": { "onHand": 15, "reserved": 2, "available": 13 },
      "WH-WEST": { "onHand": 8, "reserved": 0, "available": 8 },
      "RETAIL-01": { "onHand": 4, "reserved": 1, "available": 3 }
    }
  },
  "executionTimeMs": 2
}
```

### 2. Sync Live Inventory (`POST /inventory/sync`)
Ingest warehouse restocks, sales deductions, or physical inventory audits.
```http
POST /inventory/sync HTTP/1.1
Content-Type: application/json

{
  "eventId": "EVT-SHIPMENT-1002",
  "sku": "NS-BOOT-001",
  "location": "WH-EAST",
  "delta": 15,
  "reason": "SUPPLIER_PURCHASE_ORDER_RECEIPT"
}
```
**Sample Response (200 OK):**
```json
{
  "success": true,
  "eventId": "EVT-SHIPMENT-1002",
  "sku": "NS-BOOT-001",
  "location": "WH-EAST",
  "previousOnHand": 15,
  "newOnHand": 30,
  "reserved": 2,
  "availableAtLocation": 28,
  "totalAvailableOverall": 39,
  "inStock": true,
  "syncedAt": "2026-08-22T20:35:53.867Z"
}
```

*Note: If the exact same `eventId` is resent due to network retry, the service returns the previous response with `"idempotentDuplicate": true` and will NOT double-count the inventory.*

### 3. Reserve Stock for Support Ticket (`POST /inventory/reserve`)
Place a temporary hold for a high-priority customer ticket.
```http
POST /inventory/reserve HTTP/1.1
Content-Type: application/json

{
  "sku": "NS-BOOT-001",
  "location": "WH-EAST",
  "quantity": 2,
  "supportTicketId": "TICKET-8891",
  "customerId": "CUST-551"
}
```

### 4. Health Check (`GET /health`)
```http
GET /health HTTP/1.1
```

---

## 📂 Project Structure

```
northstar-inventory-serverless/
├── JOURNAL.md                  # Solo Recon Learning & Blocker Journal (Assignment Deliverable)
├── README.md                   # Project documentation & API Guide
├── package.json                # Project scripts and configuration
├── src/
│   ├── handlers/
│   │   ├── checkStock.js       # Serverless function: Support rep stock query
│   │   ├── syncInventory.js    # Serverless function: Live ERP/warehouse ingestion
│   │   ├── reserveStock.js     # Serverless function: Support hold & release
│   │   └── health.js           # Serverless function: Health liveness check
│   ├── services/
│   │   └── inventoryService.js # Core domain business logic & calculations
│   ├── store/
│   │   └── storage.js          # Shared state & Idempotency registry
│   ├── utils/
│   │   └── logger.js           # CloudWatch-compatible structured JSON logger
│   ├── serverlessAdapter.js    # Event/Context parser & HTTP proxy builder
│   └── localServer.js          # Local dev server simulating serverless runtime
├── test/
│   └── inventory.test.js       # Automated test suite (13 tests)
└── scripts/
    └── demo.js                 # Interactive CLI simulation
```

---

## 📖 Solo Recon Journal
Read [`JOURNAL.md`](./JOURNAL.md) for the full breakdown of:
- Serverless mental models & stateless compute
- How Serverless addresses Northstar Retail's latency & accuracy challenges
- Blockers encountered and resolved (Idempotency, shared state, cold starts)
- Comparative analysis against Message Queues, Webhooks, GraphQL, and Retry/Backoff
