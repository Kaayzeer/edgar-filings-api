/**
 * Errors that may leave src/edgar/. Unlike edgar.types.ts, this file holds no SEC data format.
 */

/** Any failure talking to SEC or reading its data. The service maps it to 502; the message is for server logs only. */
export class EdgarUpstreamError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'EdgarUpstreamError';
  }
}
