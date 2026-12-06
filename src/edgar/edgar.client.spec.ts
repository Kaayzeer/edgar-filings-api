import { ConfigService } from '@nestjs/config';
import { loadFixture } from '../../test/fixtures/load-fixture';
import { CompanyRef } from '../companies/companies.config';
import { Env } from '../config/env.validation';
import { EdgarClient } from './edgar.client';
import { EdgarSubmissions } from './edgar.types';
import { EdgarUpstreamError } from './edgar.errors';

const AAPL: CompanyRef = { ticker: 'AAPL', cik: '320193' };
const NFLX: CompanyRef = { ticker: 'NFLX', cik: '1065280' };
const BASE = 'https://data.sec.gov/submissions';
const UA = 'Example Org dev@example.com';

const env = (overrides: Partial<Env> = {}): Env => ({
  SEC_USER_AGENT: UA,
  PORT: 3000,
  SEC_TIMEOUT_MS: 1000,
  CACHE_TTL_MS: 600_000,
  SEC_MIN_INTERVAL_MS: 100,
  ...overrides,
});
const client = (overrides: Partial<Env> = {}) =>
  new EdgarClient(new ConfigService<Env, true>(env(overrides)));

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });

/** Serves recorded fixtures by URL; anything else is a 404. */
function serveFixtures(): Map<string, unknown> {
  return new Map<string, unknown>([
    [`${BASE}/CIK0000320193.json`, loadFixture('CIK0000320193.json')],
    [
      `${BASE}/CIK0000320193-submissions-001.json`,
      loadFixture('CIK0000320193-submissions-001.json'),
    ],
    [`${BASE}/CIK0001065280.json`, loadFixture('CIK0001065280.json')],
  ]);
}

interface Call {
  url: string;
  init: RequestInit | undefined;
  at: number;
}

function stubFetch(
  respond: (url: string, init?: RequestInit) => Promise<Response>,
): Call[] {
  const calls: Call[] = [];
  jest
    .spyOn(globalThis, 'fetch')
    .mockImplementation((input: string | URL | Request, init?: RequestInit) => {
      const url = input instanceof Request ? input.url : String(input);
      calls.push({ url, init, at: Date.now() });
      return respond(url, init);
    });
  return calls;
}

function stubFixtures(routes = serveFixtures()): Call[] {
  return stubFetch((url) => {
    const body = routes.get(url);
    return Promise.resolve(
      body === undefined ? json({ error: 'not found' }, 404) : json(body),
    );
  });
}

const header = (call: Call, name: string) =>
  new Headers(call.init?.headers).get(name);

afterEach(() => jest.restoreAllMocks());

describe('EdgarClient.loadCompany', () => {
  describe('happy path (A11, A15)', () => {
    it('fetches the padded-CIK submissions, then each older page', async () => {
      const calls = stubFixtures();
      await client().loadCompany(AAPL);
      expect(calls.map((c) => c.url)).toEqual([
        `${BASE}/CIK0000320193.json`,
        `${BASE}/CIK0000320193-submissions-001.json`,
      ]);
    });

    it('returns the company and recent plus older filings as domain types', async () => {
      stubFixtures();
      const { company, filings } = await client().loadCompany(AAPL);
      expect(company).toEqual({
        ticker: 'AAPL',
        cik: '320193',
        name: 'Apple Inc.',
      });
      expect(filings).toHaveLength(25);
      expect(filings.map((f) => f.formType)).toContain('10-K/A');
      expect(Object.keys(filings[0]).sort()).toEqual([
        'accessionNumber',
        'filingDate',
        'formType',
        'primaryDocumentUrl',
        'reportDate',
      ]);
    });

    it('makes one request when there are no older pages', async () => {
      const calls = stubFixtures();
      const { filings } = await client().loadCompany(NFLX);
      expect(calls).toHaveLength(1);
      expect(filings).toHaveLength(10);
    });

    it('sends the User-Agent from config on every request', async () => {
      const calls = stubFixtures();
      await client().loadCompany(AAPL);
      expect(calls.map((c) => header(c, 'user-agent'))).toEqual([UA, UA]);
    });

    it('passes an abort signal (timeout) on every request', async () => {
      const calls = stubFixtures();
      await client().loadCompany(AAPL);
      for (const c of calls) {
        expect(c.init?.signal).toBeInstanceOf(AbortSignal);
      }
    });
  });

  describe('rate limit (A15)', () => {
    it('starts requests at least SEC_MIN_INTERVAL_MS apart, also across concurrent loads', async () => {
      const calls = stubFixtures();
      const c = client({ SEC_MIN_INTERVAL_MS: 100 });
      await Promise.all([c.loadCompany(AAPL), c.loadCompany(NFLX)]);
      expect(calls).toHaveLength(3);
      const starts = calls.map((x) => x.at).sort((a, b) => a - b);
      for (let i = 1; i < starts.length; i++) {
        expect(starts[i] - starts[i - 1]).toBeGreaterThanOrEqual(95);
      }
    });
  });

  describe('failures become EdgarUpstreamError (A14)', () => {
    it('on a non-2xx status', async () => {
      stubFetch(() => Promise.resolve(json({ message: 'denied' }, 403)));
      await expect(client().loadCompany(AAPL)).rejects.toBeInstanceOf(
        EdgarUpstreamError,
      );
    });

    it('when an older page fails', async () => {
      const routes = serveFixtures();
      routes.delete(`${BASE}/CIK0000320193-submissions-001.json`);
      stubFixtures(routes);
      await expect(client().loadCompany(AAPL)).rejects.toBeInstanceOf(
        EdgarUpstreamError,
      );
    });

    it('on a network error', async () => {
      stubFetch(() => Promise.reject(new TypeError('fetch failed')));
      await expect(client().loadCompany(AAPL)).rejects.toBeInstanceOf(
        EdgarUpstreamError,
      );
    });

    it('on a timeout', async () => {
      stubFetch(
        (_url, init) =>
          new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () =>
              reject(init.signal?.reason),
            );
          }),
      );
      const started = Date.now();
      await expect(
        client({ SEC_TIMEOUT_MS: 50 }).loadCompany(AAPL),
      ).rejects.toBeInstanceOf(EdgarUpstreamError);
      expect(Date.now() - started).toBeLessThan(1000);
    });

    it('on a body that is not JSON', async () => {
      stubFetch(() => Promise.resolve(new Response('<html>busy</html>')));
      await expect(client().loadCompany(AAPL)).rejects.toBeInstanceOf(
        EdgarUpstreamError,
      );
    });

    it('on JSON with an unexpected shape', async () => {
      stubFetch(() => Promise.resolve(json({ cik: '0000320193' })));
      await expect(client().loadCompany(AAPL)).rejects.toBeInstanceOf(
        EdgarUpstreamError,
      );
    });

    it('on an older page with an unexpected shape', async () => {
      const routes = serveFixtures();
      routes.set(`${BASE}/CIK0000320193-submissions-001.json`, {
        accessionNumber: 'not-an-array',
      });
      stubFixtures(routes);
      await expect(client().loadCompany(AAPL)).rejects.toBeInstanceOf(
        EdgarUpstreamError,
      );
    });

    it('on an older page name that is not an SEC submissions file, without fetching it', async () => {
      const routes = serveFixtures();
      const aapl = loadFixture<EdgarSubmissions>('CIK0000320193.json');
      aapl.filings.files = [{ name: '../../evil.example/x.json' }];
      routes.set(`${BASE}/CIK0000320193.json`, aapl);
      const calls = stubFixtures(routes);
      await expect(client().loadCompany(AAPL)).rejects.toBeInstanceOf(
        EdgarUpstreamError,
      );
      expect(calls.map((c) => c.url)).toEqual([`${BASE}/CIK0000320193.json`]);
    });
  });
});
