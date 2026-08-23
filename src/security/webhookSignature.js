import crypto from 'node:crypto';

/**
 * Webhook Cryptographic Security Suite.
 * Enforces HMAC-SHA256 payload verification and timestamp replay protection.
 */
export const DEFAULT_WEBHOOK_SECRET = process.env.WEBHOOK_SECRET || 'northstar-erp-webhook-secret-key-2026';

export class WebhookSecurity {
  /**
   * Generates HMAC-SHA256 signature string for an outgoing webhook payload.
   * Format: t={timestamp},v1={hex_signature}
   */
  static generateSignature(payloadString, secret = DEFAULT_WEBHOOK_SECRET, timestamp = Math.floor(Date.now() / 1000)) {
    const signedPayload = `${timestamp}.${payloadString}`;
    const hmac = crypto.createHmac('sha256', secret);
    hmac.update(signedPayload);
    const signatureHex = hmac.digest('hex');
    
    return {
      header: `t=${timestamp},v1=${signatureHex}`,
      timestamp,
      signature: signatureHex
    };
  }

  /**
   * Verifies an incoming webhook's cryptographic signature and timestamp freshness.
   */
  static verifySignature(rawBody, signatureHeader, secret = DEFAULT_WEBHOOK_SECRET, options = {}) {
    const toleranceSeconds = options.toleranceSeconds !== undefined ? options.toleranceSeconds : 300; // 5 min default
    const now = options.currentTimestamp !== undefined ? options.currentTimestamp : Math.floor(Date.now() / 1000);

    if (!signatureHeader) {
      return {
        valid: false,
        error: 'Missing X-Northstar-Signature header'
      };
    }

    // Parse header: t=12345678,v1=abcdef...
    const elements = signatureHeader.split(',');
    let timestamp = null;
    let signature = null;

    for (const el of elements) {
      const [key, val] = el.trim().split('=');
      if (key === 't') timestamp = parseInt(val, 10);
      if (key === 'v1') signature = val;
    }

    if (!timestamp || isNaN(timestamp) || !signature) {
      return {
        valid: false,
        error: 'Malformed signature header format (expected: t={timestamp},v1={signature})'
      };
    }

    // Replay attack protection: check timestamp tolerance
    if (toleranceSeconds > 0) {
      const age = now - timestamp;
      if (age > toleranceSeconds) {
        return {
          valid: false,
          error: `Webhook timestamp expired (age: ${age}s exceeds tolerance: ${toleranceSeconds}s)`
        };
      }
      if (age < -60) {
        // More than 60s in the future
        return {
          valid: false,
          error: `Webhook timestamp is in the future (age: ${age}s)`
        };
      }
    }

    // Compute expected signature
    const signedPayload = `${timestamp}.${typeof rawBody === 'string' ? rawBody : JSON.stringify(rawBody)}`;
    const hmac = crypto.createHmac('sha256', secret);
    hmac.update(signedPayload);
    const expectedSignatureHex = hmac.digest('hex');

    // Constant-time comparison to prevent timing attacks
    const sigBuffer = Buffer.from(signature, 'hex');
    const expectedBuffer = Buffer.from(expectedSignatureHex, 'hex');

    if (sigBuffer.length !== expectedBuffer.length) {
      return {
        valid: false,
        error: 'Invalid signature mismatch'
      };
    }

    const isValid = crypto.timingSafeEqual(sigBuffer, expectedBuffer);
    if (!isValid) {
      return {
        valid: false,
        error: 'Invalid signature: payload may have been tampered with'
      };
    }

    return {
      valid: true,
      timestamp,
      signature
    };
  }
}
