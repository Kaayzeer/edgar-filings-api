import { ConfigService } from '@nestjs/config';
import { COMPANIES, CompanyRef } from '../companies/companies.config';
import { Env } from '../config/env.validation';
import { EdgarClient } from '../edgar/edgar.client';
import { EdgarUpstreamError } from '../edgar/edgar.errors';
import { CompanyFilings, Filing } from './domain/filing';
import { FilingsStore } from './filings.store';

const TTL = 600_000;
const ref = (ticker: string): CompanyRef => {
  const found = COMPANIES.find((c) => c.ticker === ticker);
  if (!found) throw new Error(`no ref ${ticker}`);
  return found;
};

const filing = (
  accessionNumber: string,
  filingDate: string,
  formType = '8-K',
): Filing => ({
  accessionNumber,
  formType,
  filingDate,
  reportDate: null,
  primaryDocumentUrl: null,
});

/** Small per-company data sets; AAPL's filings are deliberately unsorted. */
const DATA: Record<string, CompanyFilings> = {
  AAPL: {
    company: { ticker: 'AAPL', cik: '320193', name: 'Apple Inc.' },
    filings: [
      filing('0000320193-25-000079', '2025-10-31', '10-K'),
      filing('0001140361-26-046868', '2026-12-03', '4'),
      filing('9999999997-15-013472', '2015-09-18', 'CERTNYS'),
      filing('0000320193-26-000026', '2026-11-03', '10-K'),
      filing('0001140361-26-046128', '2026-12-03', '4'),
    ],
  },
  NFLX: {
    company: { ticker: 'NFLX', cik: '1065280', name: 'NETFLIX INC' },
    filings: [filing('0001065280-26-000034', '2026-01-23', '10-K')],
  },
};

function setup() {
  const loadCompany = jest.fn((r: CompanyRef): Promise<CompanyFilings> => {
    const data = DATA[r.ticker] ?? {
      company: { ticker: r.ticker, cik: r.cik, name: `${r.ticker} INC` },
      filings: [],
    };
    return Promise.resolve(structuredClone(data));
  });
  const client = { loadCompany } as unknown as EdgarClient;
  const config = new ConfigService<Env, true>({
    SEC_USER_AGENT: 'x',
    PORT: 3000,
    SEC_TIMEOUT_MS: 1000,
    CACHE_TTL_MS: TTL,
    SEC_MIN_INTERVAL_MS: 100,
  });
  return { store: new FilingsStore(client, config), loadCompany };
}

const tickersLoaded = (fn: jest.Mock) =>
  fn.mock.calls.map(([r]: [CompanyRef]) => r.ticker);

beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date('2026-12-06T12:00:00Z'));
});
afterEach(() => jest.useRealTimers());

describe('FilingsStore', () => {
  describe('getForCompany (A4)', () => {
    it('returns filings newest first by filingDate, then accessionNumber descending', async () => {
      const { store } = setup();
      const list = await store.getForCompany(ref('AAPL'));
      expect(list.map((f) => f.accessionNumber)).toEqual([
        '0001140361-26-046868',
        '0001140361-26-046128',
        '0000320193-26-000026',
        '0000320193-25-000079',
        '9999999997-15-013472',
      ]);
    });
  });

  describe('getCompany (A1)', () => {
    it('returns the company from the same cached load', async () => {
      const { store, loadCompany } = setup();
      await store.getForCompany(ref('AAPL'));
      await expect(store.getCompany(ref('AAPL'))).resolves.toEqual({
        ticker: 'AAPL',
        cik: '320193',
        name: 'Apple Inc.',
      });
      expect(loadCompany).toHaveBeenCalledTimes(1);
    });
  });

  describe('cache (A16)', () => {
    it('de-duplicates concurrent loads of the same ticker', async () => {
      const { store, loadCompany } = setup();
      await Promise.all([
        store.getForCompany(ref('AAPL')),
        store.getForCompany(ref('AAPL')),
        store.getCompany(ref('AAPL')),
      ]);
      expect(loadCompany).toHaveBeenCalledTimes(1);
    });

    it('serves from cache within the TTL and reloads after it', async () => {
      const { store, loadCompany } = setup();
      await store.getForCompany(ref('AAPL'));
      jest.setSystemTime(Date.now() + TTL - 1);
      await store.getForCompany(ref('AAPL'));
      expect(loadCompany).toHaveBeenCalledTimes(1);
      jest.setSystemTime(Date.now() + 2);
      await store.getForCompany(ref('AAPL'));
      expect(loadCompany).toHaveBeenCalledTimes(2);
    });

    it('never caches a failed load; the next call retries', async () => {
      const { store, loadCompany } = setup();
      loadCompany.mockRejectedValueOnce(new EdgarUpstreamError('down'));
      await expect(store.getForCompany(ref('AAPL'))).rejects.toBeInstanceOf(
        EdgarUpstreamError,
      );
      await expect(store.getForCompany(ref('AAPL'))).resolves.toHaveLength(5);
      expect(loadCompany).toHaveBeenCalledTimes(2);
    });

    it('lets concurrent callers share the failure, then retries', async () => {
      const { store, loadCompany } = setup();
      loadCompany.mockRejectedValueOnce(new EdgarUpstreamError('down'));
      const results = await Promise.allSettled([
        store.getForCompany(ref('AAPL')),
        store.getForCompany(ref('AAPL')),
      ]);
      expect(results.map((r) => r.status)).toEqual(['rejected', 'rejected']);
      await store.getForCompany(ref('AAPL'));
      expect(loadCompany).toHaveBeenCalledTimes(2);
    });
  });

  describe('findByAccession (A12, A13)', () => {
    it('finds a filing of a loaded company without another upstream call', async () => {
      const { store, loadCompany } = setup();
      await store.getForCompany(ref('AAPL'));
      await expect(
        store.findByAccession('0000320193-26-000026'),
      ).resolves.toEqual({
        ...filing('0000320193-26-000026', '2026-11-03', '10-K'),
        company: { ticker: 'AAPL', cik: '320193', name: 'Apple Inc.' },
      });
      expect(loadCompany).toHaveBeenCalledTimes(1);
    });

    it('loads uncached companies in config order and stops at the first hit', async () => {
      const { store, loadCompany } = setup();
      const found = await store.findByAccession('0001065280-26-000034');
      expect(found?.company.ticker).toBe('NFLX');
      expect(tickersLoaded(loadCompany)).toEqual([
        'AAPL',
        'META',
        'GOOGL',
        'AMZN',
        'NFLX',
      ]);
    });

    it('skips companies that are already cached', async () => {
      const { store, loadCompany } = setup();
      await store.getForCompany(ref('AAPL'));
      await store.findByAccession('0001065280-26-000034');
      expect(tickersLoaded(loadCompany)).toEqual([
        'AAPL',
        'META',
        'GOOGL',
        'AMZN',
        'NFLX',
      ]);
    });

    it('finds a filing whose company is still loading, instead of reporting not found', async () => {
      const { store, loadCompany } = setup();
      let release: () => void = () => undefined;
      const gate = new Promise<void>((resolve) => (release = resolve));
      loadCompany.mockImplementationOnce(async (r: CompanyRef) => {
        await gate;
        return structuredClone(DATA[r.ticker]);
      });
      const loading = store.getForCompany(ref('AAPL'));
      const lookup = store.findByAccession('0000320193-26-000026');
      release();
      await loading;
      await expect(lookup).resolves.toMatchObject({
        accessionNumber: '0000320193-26-000026',
        company: { ticker: 'AAPL' },
      });
      expect(tickersLoaded(loadCompany)).toEqual(['AAPL']);
    });

    it('uses the index, not the accession prefix, to find the company', async () => {
      const { store } = setup();
      const found = await store.findByAccession('9999999997-15-013472');
      expect(found?.company.ticker).toBe('AAPL');
      const agent = await store.findByAccession('0001140361-26-046868');
      expect(agent?.company.ticker).toBe('AAPL');
    });

    it('returns undefined after checking all six companies, and does not reload them within the TTL', async () => {
      const { store, loadCompany } = setup();
      await expect(
        store.findByAccession('0000000000-00-000000'),
      ).resolves.toBeUndefined();
      expect(loadCompany).toHaveBeenCalledTimes(6);
      await store.findByAccession('0000000000-00-000001');
      expect(loadCompany).toHaveBeenCalledTimes(6);
    });

    it('propagates an upstream failure during the search instead of reporting not found', async () => {
      const { store, loadCompany } = setup();
      loadCompany.mockImplementation((r: CompanyRef) =>
        r.ticker === 'META'
          ? Promise.reject(new EdgarUpstreamError('down'))
          : Promise.resolve({
              company: { ticker: r.ticker, cik: r.cik, name: r.ticker },
              filings: [],
            }),
      );
      await expect(
        store.findByAccession('0000000000-00-000000'),
      ).rejects.toBeInstanceOf(EdgarUpstreamError);
    });
  });
});
