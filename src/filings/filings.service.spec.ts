import {
  BadGatewayException,
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import { CompanyRef } from '../companies/companies.config';
import { EdgarUpstreamError } from '../edgar/edgar.errors';
import { Filing } from './domain/filing';
import { ListFilingsQuery } from './dto/list-filings.query';
import { FilingsService } from './filings.service';
import { FilingsStore } from './filings.store';

const f = (
  accessionNumber: string,
  formType: string,
  filingDate: string,
  reportDate: string | null,
): Filing => ({
  accessionNumber,
  formType,
  filingDate,
  reportDate,
  primaryDocumentUrl: null,
});

/** Already newest first, as the store returns it. */
const FILINGS: Filing[] = [
  f('a-08', '4', '2026-12-03', '2026-12-01'),
  f('a-07', '144', '2026-11-27', null),
  f('a-06', '10-K', '2026-11-03', '2026-09-26'),
  f('a-05', '8-K', '2026-11-02', '2026-11-02'),
  f('a-04', '10-K', '2025-10-31', '2025-09-27'),
  f('a-03', '10-K/A', '2025-01-15', '2024-09-28'),
  f('a-02', '10-K405', '2001-12-21', '2001-09-29'),
  f('a-01', '10-K', '2024-11-01', '2024-09-28'),
];

const query = (q: Partial<ListFilingsQuery> = {}): ListFilingsQuery =>
  Object.assign(new ListFilingsQuery(), q);

function setup() {
  const getForCompany = jest.fn((_ref: CompanyRef) =>
    Promise.resolve([...FILINGS]),
  );
  const store = { getForCompany } as unknown as FilingsStore;
  return { service: new FilingsService(store), getForCompany };
}

const ids = (list: Filing[]) => list.map((x) => x.accessionNumber);

describe('FilingsService.listFilings', () => {
  it('returns the envelope with defaults limit 20 and offset 0 (A8)', async () => {
    const { service } = setup();
    await expect(service.listFilings('AAPL', query())).resolves.toEqual({
      data: FILINGS,
      pagination: { limit: 20, offset: 0, total: 8 },
    });
  });

  it('keeps the store order (newest first) (A4)', async () => {
    const { service } = setup();
    const { data } = await service.listFilings('AAPL', query());
    expect(ids(data)).toEqual(ids(FILINGS));
  });

  it('resolves the ticker case-insensitively (A2)', async () => {
    const { service, getForCompany } = setup();
    await service.listFilings('aapl', query());
    expect(getForCompany).toHaveBeenCalledWith({
      ticker: 'AAPL',
      cik: '320193',
    });
  });

  describe('form filter (A5)', () => {
    it('matches the form type exactly: 10-K excludes 10-K/A and 10-K405', async () => {
      const { service } = setup();
      const res = await service.listFilings('AAPL', query({ form: '10-K' }));
      expect(ids(res.data)).toEqual(['a-06', 'a-04', 'a-01']);
      expect(res.pagination.total).toBe(3);
    });

    it('returns an empty page for a form type with no filings', async () => {
      const { service } = setup();
      const res = await service.listFilings('AAPL', query({ form: 'S-1' }));
      expect(res).toEqual({
        data: [],
        pagination: { limit: 20, offset: 0, total: 0 },
      });
    });
  });

  describe('date range on reportDate (A6)', () => {
    it('includes both boundaries', async () => {
      const { service } = setup();
      const res = await service.listFilings(
        'AAPL',
        query({ from: '2024-09-28', to: '2025-09-27' }),
      );
      expect(ids(res.data)).toEqual(['a-04', 'a-03', 'a-01']);
    });

    it('filters on reportDate, not filingDate', async () => {
      const { service } = setup();
      // a-03 was filed in 2025 but reports on 2024-09-28.
      const res = await service.listFilings(
        'AAPL',
        query({ from: '2024-01-01', to: '2024-12-31' }),
      );
      expect(ids(res.data)).toEqual(['a-03', 'a-01']);
    });

    it('supports only from, or only to', async () => {
      const { service } = setup();
      const fromOnly = await service.listFilings(
        'AAPL',
        query({ from: '2026-11-01' }),
      );
      expect(ids(fromOnly.data)).toEqual(['a-08', 'a-05']);
      const toOnly = await service.listFilings(
        'AAPL',
        query({ to: '2001-12-31' }),
      );
      expect(ids(toOnly.data)).toEqual(['a-02']);
    });

    it('excludes filings without a reportDate when a range is given', async () => {
      const { service } = setup();
      const res = await service.listFilings(
        'AAPL',
        query({ from: '1900-01-01' }),
      );
      expect(ids(res.data)).not.toContain('a-07');
      expect(res.pagination.total).toBe(7);
    });

    it('keeps filings without a reportDate when no range is given', async () => {
      const { service } = setup();
      const res = await service.listFilings('AAPL', query());
      expect(ids(res.data)).toContain('a-07');
    });

    it('combines the form filter and the range', async () => {
      const { service } = setup();
      const res = await service.listFilings(
        'AAPL',
        query({ form: '10-K', from: '2025-01-01' }),
      );
      expect(ids(res.data)).toEqual(['a-06', 'a-04']);
    });

    it('rejects from after to with 400 (A7)', async () => {
      const { service, getForCompany } = setup();
      await expect(
        service.listFilings(
          'AAPL',
          query({ from: '2025-01-02', to: '2025-01-01' }),
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(getForCompany).not.toHaveBeenCalled();
    });

    it('accepts from equal to to', async () => {
      const { service } = setup();
      const res = await service.listFilings(
        'AAPL',
        query({ from: '2024-09-28', to: '2024-09-28' }),
      );
      expect(ids(res.data)).toEqual(['a-03', 'a-01']);
    });
  });

  describe('pagination (A8)', () => {
    it('counts total before paging and returns the requested window', async () => {
      const { service } = setup();
      const res = await service.listFilings(
        'AAPL',
        query({ limit: 3, offset: 2 }),
      );
      expect(ids(res.data)).toEqual(['a-06', 'a-05', 'a-04']);
      expect(res.pagination).toEqual({ limit: 3, offset: 2, total: 8 });
    });

    it('returns an empty page when offset is past the end', async () => {
      const { service } = setup();
      const res = await service.listFilings(
        'AAPL',
        query({ limit: 5, offset: 100 }),
      );
      expect(res).toEqual({
        data: [],
        pagination: { limit: 5, offset: 100, total: 8 },
      });
    });

    it('paginates after filtering', async () => {
      const { service } = setup();
      const res = await service.listFilings(
        'AAPL',
        query({ form: '10-K', limit: 1, offset: 1 }),
      );
      expect(ids(res.data)).toEqual(['a-04']);
      expect(res.pagination.total).toBe(3);
    });
  });

  describe('errors', () => {
    it('returns 404 for an unknown ticker without touching the store (A3)', async () => {
      const { service, getForCompany } = setup();
      await expect(service.listFilings('TSLA', query())).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(getForCompany).not.toHaveBeenCalled();
    });

    it('maps an upstream failure to a generic 502 (A14)', async () => {
      const { service, getForCompany } = setup();
      getForCompany.mockRejectedValueOnce(
        new EdgarUpstreamError('EDGAR responded with status 503'),
      );
      const err: unknown = await service
        .listFilings('AAPL', query())
        .catch((e: unknown) => e);
      expect(err).toBeInstanceOf(BadGatewayException);
      expect(
        JSON.stringify((err as BadGatewayException).getResponse()),
      ).not.toMatch(/EDGAR|503|sec\.gov/);
    });

    it('passes other errors through unchanged', async () => {
      const { service, getForCompany } = setup();
      const bug = new TypeError('bug');
      getForCompany.mockRejectedValueOnce(bug);
      await expect(service.listFilings('AAPL', query())).rejects.toBe(bug);
    });
  });
});
