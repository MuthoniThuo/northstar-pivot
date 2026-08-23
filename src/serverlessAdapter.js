/**
 * Serverless response and event helper utilities.
 * Conforms to AWS Lambda / Cloud Functions HTTP Proxy specifications.
 */

export function buildResponse(statusCode, body, customHeaders = {}) {
  return {
    statusCode,
    headers: {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Content-Type,Authorization,X-Request-Id,Idempotency-Key',
      'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
      ...customHeaders
    },
    body: typeof body === 'string' ? body : JSON.stringify(body, null, 2)
  };
}

/**
 * Normalizes incoming serverless event into consistent query params, body object, and headers.
 */
export function parseServerlessEvent(event) {
  const queryParams = event.queryStringParameters || {};
  let body = {};

  if (event.body) {
    if (typeof event.body === 'object') {
      body = event.body;
    } else if (typeof event.body === 'string') {
      try {
        body = JSON.parse(event.body);
      } catch (err) {
        throw new Error('Invalid JSON in request body');
      }
    }
  }

  const headers = event.headers || {};
  const httpMethod = event.httpMethod || (event.requestContext && event.requestContext.http && event.requestContext.http.method) || 'GET';
  const path = event.path || event.rawPath || '/';

  return {
    queryParams,
    body,
    headers,
    httpMethod,
    path
  };
}
