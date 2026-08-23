import http from 'node:http';
import url from 'node:url';
import { handler as checkStockHandler } from './handlers/checkStock.js';
import { handler as syncInventoryHandler } from './handlers/syncInventory.js';
import { handler as reserveStockHandler } from './handlers/reserveStock.js';
import { handler as webhookReceiverHandler } from './handlers/webhookReceiver.js';
import { handler as healthHandler } from './handlers/health.js';

const PORT = process.env.PORT || 3000;

/**
 * Maps incoming HTTP requests to Serverless Function Event objects.
 */
async function createServerlessEvent(req) {
  const parsedUrl = url.parse(req.url, true);
  
  let rawBody = '';
  for await (const chunk of req) {
    rawBody += chunk;
  }

  let body = rawBody;
  if (req.headers['content-type'] && req.headers['content-type'].includes('application/json') && rawBody) {
    try {
      body = JSON.parse(rawBody);
    } catch {
      // keep raw string if parsing fails
    }
  }

  return {
    event: {
      httpMethod: req.method,
      path: parsedUrl.pathname,
      rawPath: parsedUrl.pathname,
      queryStringParameters: parsedUrl.query || {},
      headers: req.headers,
      body
    },
    context: {
      awsRequestId: `local-req-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
      functionName: 'local-serverless-runner',
      invokedFunctionArn: 'arn:aws:lambda:us-east-1:123456789012:function:local',
      getRemainingTimeInMillis: () => 30000
    }
  };
}

const server = http.createServer(async (req, res) => {
  const parsedUrl = url.parse(req.url, true);
  const pathname = parsedUrl.pathname;
  const method = req.method;

  // Enable CORS Preflight
  if (method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type,Authorization,X-Request-Id,Idempotency-Key,X-Northstar-Signature,X-Event-ID,X-Timestamp'
    });
    res.end();
    return;
  }

  const { event, context } = await createServerlessEvent(req);
  let response;

  try {
    if (pathname === '/health' && method === 'GET') {
      response = await healthHandler(event, context);
    } else if ((pathname === '/inventory/stock' || pathname === '/inventory/catalog') && method === 'GET') {
      response = await checkStockHandler(event, context);
    } else if (pathname === '/inventory/sync' && method === 'POST') {
      response = await syncInventoryHandler(event, context);
    } else if ((pathname === '/inventory/reserve' || pathname === '/inventory/release') && method === 'POST') {
      response = await reserveStockHandler(event, context);
    } else if ((pathname === '/webhooks/inventory-update' || pathname === '/webhooks/erp' || pathname === '/inventory/webhook') && method === 'POST') {
      response = await webhookReceiverHandler(event, context);
    } else {
      response = {
        statusCode: 404,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          error: 'Route not found',
          availableRoutes: [
            'GET  /health',
            'GET  /inventory/stock?sku=NS-BOOT-001[&warehouse=WH-EAST]',
            'GET  /inventory/catalog',
            'POST /inventory/sync',
            'POST /inventory/reserve',
            'POST /inventory/release',
            'POST /webhooks/inventory-update (HMAC Signed)'
          ]
        })
      };
    }
  } catch (err) {
    response = {
      statusCode: 500,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ error: err.message || 'Internal Server Error' })
    };
  }

  res.writeHead(response.statusCode, response.headers);
  res.end(response.body);
});

if (process.env.NODE_ENV !== 'test') {
  server.listen(PORT, () => {
    console.log(`\n===============================================================`);
    console.log(`🚀 Northstar Retail Serverless Functions Local Runner`);
    console.log(`📡 Listening on http://localhost:${PORT}`);
    console.log(`===============================================================`);
    console.log(`Available Serverless Endpoints:`);
    console.log(`  - GET  http://localhost:${PORT}/inventory/stock?sku=NS-BOOT-001`);
    console.log(`  - GET  http://localhost:${PORT}/inventory/catalog`);
    console.log(`  - POST http://localhost:${PORT}/inventory/sync`);
    console.log(`  - POST http://localhost:${PORT}/inventory/reserve`);
    console.log(`  - POST http://localhost:${PORT}/webhooks/inventory-update`);
    console.log(`  - GET  http://localhost:${PORT}/health\n`);
  });
}

export { server };
