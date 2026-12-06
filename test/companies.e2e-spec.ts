import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createTestApp } from './test-app';

describe('GET /v1/companies/:ticker (e2e)', () => {
  let app: INestApplication;

  beforeEach(async () => {
    ({ app } = await createTestApp());
  });
  afterEach(async () => {
    await app.close();
  });

  it('returns ticker, unpadded cik and the name as SEC writes it (A1)', async () => {
    const res = await request(app.getHttpServer())
      .get('/v1/companies/AAPL')
      .expect(200);
    expect(res.body).toEqual({
      ticker: 'AAPL',
      cik: '320193',
      name: 'Apple Inc.',
    });
  });

  it('treats the ticker case-insensitively (A2)', async () => {
    const res = await request(app.getHttpServer())
      .get('/v1/companies/nflx')
      .expect(200);
    expect(res.body).toEqual({
      ticker: 'NFLX',
      cik: '1065280',
      name: 'NETFLIX INC',
    });
  });

  it('returns 404 with a clear message for a ticker outside the six (A3)', async () => {
    const res = await request(app.getHttpServer())
      .get('/v1/companies/TSLA')
      .expect(404);
    expect(res.body).toEqual({
      statusCode: 404,
      message: 'Company not found',
      error: 'Not Found',
    });
  });

  it('does not call SEC for an unknown ticker', async () => {
    const { app: app2, client } = await createTestApp();
    await request(app2.getHttpServer()).get('/v1/companies/TSLA').expect(404);
    expect(client.calls).toEqual([]);
    await app2.close();
  });

  it('serves the API only under /v1', async () => {
    await request(app.getHttpServer()).get('/companies/AAPL').expect(404);
  });
});
