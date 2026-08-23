/**
 * Structured Logger for Serverless Functions.
 * Follows cloud-native structured logging (CloudWatch / Cloud Logging compatible).
 */

let isColdStart = true;

export class ServerlessLogger {
  constructor(functionName = 'unnamed-function', context = {}) {
    this.functionName = functionName;
    this.awsRequestId = context.awsRequestId || context.requestId || `local-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
    this.isColdStart = isColdStart;
    
    // Cold start flag is consumed after the first invocation in this execution environment
    if (isColdStart) {
      isColdStart = false;
    }
  }

  _format(level, message, meta = {}) {
    const entry = {
      timestamp: new Date().toISOString(),
      level: level.toUpperCase(),
      service: 'northstar-inventory-sync',
      functionName: this.functionName,
      requestId: this.awsRequestId,
      coldStart: this.isColdStart,
      message,
      ...meta
    };
    return JSON.stringify(entry);
  }

  info(message, meta) {
    console.log(this._format('info', message, meta));
  }

  warn(message, meta) {
    console.warn(this._format('warn', message, meta));
  }

  error(message, errorOrMeta) {
    let meta = {};
    if (errorOrMeta instanceof Error) {
      meta = {
        errorMessage: errorOrMeta.message,
        stack: errorOrMeta.stack
      };
    } else if (typeof errorOrMeta === 'object') {
      meta = errorOrMeta;
    }
    console.error(this._format('error', message, meta));
  }

  debug(message, meta) {
    if (process.env.DEBUG === 'true' || process.env.NODE_ENV === 'development') {
      console.log(this._format('debug', message, meta));
    }
  }
}
