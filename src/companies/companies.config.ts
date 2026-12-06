/**
 * The fixed set of companies this API exposes: ticker → SEC CIK (unpadded).
 * Company names are not kept here; they come from SEC's submissions data.
 * CIKs are verified against SEC's company_tickers.json in slice S1.
 */
export interface CompanyRef {
  readonly ticker: string;
  readonly cik: string;
}

export const COMPANIES: readonly CompanyRef[] = [
  { ticker: 'AAPL', cik: '320193' },
  { ticker: 'META', cik: '1326801' },
  { ticker: 'GOOGL', cik: '1652044' },
  { ticker: 'AMZN', cik: '1018724' },
  { ticker: 'NFLX', cik: '1065280' },
  { ticker: 'GS', cik: '886982' },
];

/** Case-insensitive lookup; undefined for tickers outside the fixed set. */
export function findCompanyRef(ticker: string): CompanyRef | undefined {
  const wanted = ticker.trim().toUpperCase();
  return COMPANIES.find((c) => c.ticker === wanted);
}
