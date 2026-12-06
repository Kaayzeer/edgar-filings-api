import { CompanyRef } from '../src/companies/companies.config';
import { mergeFilings, toCompany, toFilings } from '../src/edgar/edgar.mapper';
import { EdgarFilingColumns, EdgarSubmissions } from '../src/edgar/edgar.types';
import { CompanyFilings } from '../src/filings/domain/filing';
import { loadFixture } from './fixtures/load-fixture';

/**
 * Replaces EdgarClient in e2e tests. AAPL (recent + one older page) and NFLX come
 * from recorded SEC fixtures through the real mapper; the other four companies
 * have no filings. Never touches the network.
 */
export class FakeEdgarClient {
  /** Set to make every load fail, e.g. with an EdgarUpstreamError. */
  failWith: Error | undefined;
  readonly calls: string[] = [];

  loadCompany(ref: CompanyRef): Promise<CompanyFilings> {
    this.calls.push(ref.ticker);
    if (this.failWith) return Promise.reject(this.failWith);

    if (ref.ticker === 'AAPL') {
      const subs = loadFixture<EdgarSubmissions>('CIK0000320193.json');
      const page = loadFixture<EdgarFilingColumns>(
        'CIK0000320193-submissions-001.json',
      );
      return Promise.resolve({
        company: toCompany(ref, subs),
        filings: mergeFilings(
          toFilings(ref.cik, subs.filings.recent),
          toFilings(ref.cik, page),
        ),
      });
    }
    if (ref.ticker === 'NFLX') {
      const subs = loadFixture<EdgarSubmissions>('CIK0001065280.json');
      return Promise.resolve({
        company: toCompany(ref, subs),
        filings: toFilings(ref.cik, subs.filings.recent),
      });
    }
    return Promise.resolve({
      company: { ticker: ref.ticker, cik: ref.cik, name: `${ref.ticker} TEST` },
      filings: [],
    });
  }
}
