import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { FakeEdgarClient } from './fake-edgar-client';
import { createTestApp } from './test-app';

describe('GET /v1/filings/:accessionNumber (e2e)', () => {
  let app: INestApplication;
  let client: FakeEdgarClient;
  const get = (url: string) => request(app.getHttpServer()).get(url);

  beforeEach(async () => {
    ({ app, client } = await createTestApp());
  });
  afterEach(async () => {
    await app.close();
  });

  it('returns the filing with its company (A12)', async () => {
    const res = await get('/v1/filings/0000320193-26-000026').expect(200);
    expect(res.body).toEqual({
      accessionNumber: '0000320193-26-000026',
      formType: '10-K',
      filingDate: '2026-11-03',
      reportDate: '2026-09-26',
      primaryDocumentUrl:
        'https://www.sec.gov/Archives/edgar/data/320193/000032019326000026/aapl-20260926.htm',
      company: { ticker: 'AAPL', cik: '320193', name: 'Apple Inc.' },
    });
  });

  it('finds filings from older pages (A11, A12)', async () => {
    const res = await get('/v1/filings/0001193125-14-383437').expect(200);
    expect(res.body).toMatchObject({
      formType: '10-K',
      reportDate: '2014-09-27',
      company: { ticker: 'AAPL' },
    });
  });

  it('finds a filing of another company (A12)', async () => {
    const res = await get('/v1/filings/0001065280-26-000034').expect(200);
    expect(res.body).toMatchObject({
      formType: '10-K',
      company: { ticker: 'NFLX', cik: '1065280', name: 'NETFLIX INC' },
    });
  });

  it('resolves the company through the index, not the accession prefix (A13)', async () => {
    const paper = await get('/v1/filings/9999999997-15-013472').expect(200);
    expect(paper.body).toMatchObject({ company: { ticker: 'AAPL' } });
    const agent = await get('/v1/filings/0001140361-26-046868').expect(200);
    expect(agent.body).toMatchObject({ company: { ticker: 'AAPL' } });
  });

  it('returns null fields as null (A10)', async () => {
    const res = await get('/v1/filings/0000912057-00-024086').expect(200);
    expect(res.body).toMatchObject({
      reportDate: null,
      primaryDocumentUrl: null,
    });
  });

  it('returns exactly the contract fields plus company (A17)', async () => {
    const res = await get('/v1/filings/0000320193-26-000026').expect(200);
    expect(Object.keys(res.body as object).sort()).toEqual([
      'accessionNumber',
      'company',
      'filingDate',
      'formType',
      'primaryDocumentUrl',
      'reportDate',
    ]);
  });

  it('returns 404 for an unknown, well-formed accession number (A13)', async () => {
    const res = await get('/v1/filings/0000000000-00-000000').expect(404);
    expect(res.body).toEqual({
      statusCode: 404,
      message: 'Filing not found',
      error: 'Not Found',
    });
  });

  it.each([
    ['letters', 'abc'],
    ['too short', '0000320193-26-26'],
    ['no dashes', '000032019326000026'],
    ['an extra suffix', '0000320193-26-000026x'],
  ])(
    'returns 404 for a malformed accession number (%s) without calling SEC (D4)',
    async (_name, acc) => {
      const res = await get(`/v1/filings/${acc}`).expect(404);
      expect(res.body).toEqual({
        statusCode: 404,
        message: 'Filing not found',
        error: 'Not Found',
      });
      expect(client.calls).toEqual([]);
    },
  );
});
