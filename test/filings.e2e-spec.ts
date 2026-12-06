import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createTestApp } from './test-app';

interface FilingBody {
  accessionNumber: string;
  formType: string;
  filingDate: string;
  reportDate: string | null;
  primaryDocumentUrl: string | null;
}
interface ListBody {
  data: FilingBody[];
  pagination: { limit: number; offset: number; total: number };
}

describe('GET /v1/companies/:ticker/filings (e2e)', () => {
  let app: INestApplication;
  const get = (url: string) => request(app.getHttpServer()).get(url);

  beforeEach(async () => {
    ({ app } = await createTestApp());
  });
  afterEach(async () => {
    await app.close();
  });

  it('lists filings newest first in the envelope, 20 by default (A4, A8, A10)', async () => {
    const res = await get('/v1/companies/AAPL/filings').expect(200);
    const body = res.body as ListBody;
    expect(body.pagination).toEqual({ limit: 20, offset: 0, total: 25 });
    expect(body.data).toHaveLength(20);
    expect(body.data[0]).toEqual({
      accessionNumber: '0001140361-26-046868',
      formType: '4',
      filingDate: '2026-12-03',
      reportDate: '2026-12-01',
      primaryDocumentUrl:
        'https://www.sec.gov/Archives/edgar/data/320193/000114036126046868/xslF345X06/form4.xml',
    });
    const dates = body.data.map((x) => x.filingDate);
    expect(dates).toEqual([...dates].sort().reverse());
  });

  it('returns exactly the contract fields, with null instead of empty strings (A10, A17)', async () => {
    const res = await get('/v1/companies/AAPL/filings?limit=100').expect(200);
    const body = res.body as ListBody;
    for (const item of body.data) {
      expect(Object.keys(item).sort()).toEqual([
        'accessionNumber',
        'filingDate',
        'formType',
        'primaryDocumentUrl',
        'reportDate',
      ]);
    }
    const all = JSON.stringify(body);
    expect(all).not.toContain('""');
    expect(body.data.some((x) => x.reportDate === null)).toBe(true);
    expect(body.data.some((x) => x.primaryDocumentUrl === null)).toBe(true);
  });

  it('includes filings from older pages (A11)', async () => {
    const res = await get('/v1/companies/AAPL/filings?limit=100').expect(200);
    const body = res.body as ListBody;
    expect(body.data.map((x) => x.accessionNumber)).toContain(
      '0001193125-14-383437',
    );
  });

  it('filters on one form type, case-insensitive input, exact match (A5)', async () => {
    const res = await get('/v1/companies/aapl/filings?form=10-k').expect(200);
    const body = res.body as ListBody;
    expect(body.pagination.total).toBe(7);
    expect(new Set(body.data.map((x) => x.formType))).toEqual(
      new Set(['10-K']),
    );
  });

  it('filters on the reportDate range, inclusive (A6)', async () => {
    const res = await get(
      '/v1/companies/AAPL/filings?from=2024-09-28&to=2025-09-27',
    ).expect(200);
    const body = res.body as ListBody;
    expect(body.data.map((x) => x.accessionNumber)).toEqual([
      '0000320193-25-000079',
      '0000320193-24-000123',
    ]);
  });

  it('pages with limit and offset (A8)', async () => {
    const all = (
      (await get('/v1/companies/AAPL/filings?limit=100').expect(200))
        .body as ListBody
    ).data;
    const res = await get('/v1/companies/AAPL/filings?limit=2&offset=1').expect(
      200,
    );
    const body = res.body as ListBody;
    expect(body.pagination).toEqual({ limit: 2, offset: 1, total: 25 });
    expect(body.data).toEqual(all.slice(1, 3));
  });

  it('returns an empty page past the end (A8)', async () => {
    const res = await get('/v1/companies/AAPL/filings?offset=1000').expect(200);
    expect(res.body).toEqual({
      data: [],
      pagination: { limit: 20, offset: 1000, total: 25 },
    });
  });

  it('returns 404 for an unknown ticker (A3)', async () => {
    const res = await get('/v1/companies/TSLA/filings').expect(404);
    expect(res.body).toEqual({
      statusCode: 404,
      message: 'Company not found',
      error: 'Not Found',
    });
  });

  describe('400 for invalid queries (A7, A8, A9)', () => {
    it.each([
      ['an impossible date', 'from=2025-13-01'],
      ['a date that is not YYYY-MM-DD', 'from=2025-1-1'],
      ['a timestamp instead of a date', 'to=2025-01-01T00:00:00Z'],
      ['from after to', 'from=2025-01-02&to=2025-01-01'],
      ['limit 0', 'limit=0'],
      ['limit 101', 'limit=101'],
      ['a non-numeric limit', 'limit=abc'],
      ['a fractional limit', 'limit=1.5'],
      ['a negative offset', 'offset=-1'],
      ['an unknown parameter', 'foo=1'],
      ['more than one form', 'form=10-K&form=8-K'],
      ['an empty form', 'form='],
    ])('%s', async (_name, qs) => {
      const res = await get(`/v1/companies/AAPL/filings?${qs}`).expect(400);
      expect(res.body).toMatchObject({ statusCode: 400, error: 'Bad Request' });
    });
  });
});
