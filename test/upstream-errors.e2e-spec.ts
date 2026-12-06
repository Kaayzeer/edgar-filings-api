import { INestApplication, Logger } from '@nestjs/common';
import request from 'supertest';
import { EdgarUpstreamError } from '../src/edgar/edgar.errors';
import { FakeEdgarClient } from './fake-edgar-client';
import { createTestApp } from './test-app';

const ENDPOINTS = [
  '/v1/companies/AAPL',
  '/v1/companies/AAPL/filings',
  '/v1/filings/0000320193-26-000026',
];

/** Text that must never reach a client: SEC details from the upstream error. */
const SECRET_DETAIL =
  'EDGAR responded with status 503 for https://data.sec.gov/submissions/CIK0000320193.json';

describe('upstream failures (e2e, A14, A16, A17)', () => {
  let app: INestApplication;
  let client: FakeEdgarClient;
  const get = (url: string) => request(app.getHttpServer()).get(url);

  beforeEach(async () => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    ({ app, client } = await createTestApp());
  });
  afterEach(async () => {
    await app.close();
    jest.restoreAllMocks();
  });

  it.each(ENDPOINTS)(
    '%s returns a generic 502 without SEC details',
    async (url) => {
      client.failWith = new EdgarUpstreamError(SECRET_DETAIL);
      const res = await get(url).expect(502);
      expect(res.body).toEqual({
        statusCode: 502,
        message: 'Upstream service unavailable',
        error: 'Bad Gateway',
      });
      expect(res.text).not.toMatch(/EDGAR|503|sec\.gov|CIK|stack|at /);
    },
  );

  it('logs the upstream error server-side', async () => {
    const logged = jest.spyOn(Logger.prototype, 'error');
    client.failWith = new EdgarUpstreamError(SECRET_DETAIL);
    await get('/v1/companies/AAPL').expect(502);
    expect(logged).toHaveBeenCalled();
    expect(String(logged.mock.calls[0][0])).toContain('status 503');
  });

  it('does not cache the failure: the next request succeeds (A16)', async () => {
    client.failWith = new EdgarUpstreamError(SECRET_DETAIL);
    await get('/v1/companies/AAPL/filings').expect(502);
    client.failWith = undefined;
    const res = await get('/v1/companies/AAPL/filings').expect(200);
    expect(res.body).toMatchObject({ pagination: { total: 25 } });
  });

  it('turns an unexpected error into a plain 500 without internals', async () => {
    client.failWith = new TypeError(SECRET_DETAIL);
    const res = await get('/v1/companies/AAPL').expect(500);
    expect(res.body).toEqual({
      statusCode: 500,
      message: 'Internal server error',
    });
    expect(res.text).not.toMatch(/EDGAR|503|sec\.gov|TypeError/);
  });
});
