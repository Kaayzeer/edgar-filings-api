/**
 * The parts of SEC's submissions JSON this API reads, and nothing more: every field here is checked
 * at runtime by the guards in edgar.client.ts. Only src/edgar/ may import this file;
 * code outside it imports EdgarUpstreamError from edgar.errors.ts.
 * Shape verified on 2026-12-06 against data.sec.gov (see test/fixtures/README.md).
 */

/** Columnar filings: index i across all arrays is one filing. Used by `filings.recent` and by each older page. */
export interface EdgarFilingColumns {
  accessionNumber: string[];
  filingDate: string[];
  reportDate: string[];
  form: string[];
  primaryDocument: string[];
}

/** An entry of `filings.files`: an older page at https://data.sec.gov/submissions/{name}. */
export interface EdgarFileRef {
  name: string;
}

export interface EdgarSubmissions {
  /** Padded to 10 digits, e.g. "0000320193". */
  cik: string;
  name: string;
  filings: {
    recent: EdgarFilingColumns;
    files: EdgarFileRef[];
  };
}
