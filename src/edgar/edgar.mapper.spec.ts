import { loadFixture } from '../../test/fixtures/load-fixture';
import { CompanyRef } from '../companies/companies.config';
import { Filing } from '../filings/domain/filing';
import {
  mergeFilings,
  primaryDocumentUrl,
  toCompany,
  toFilings,
} from './edgar.mapper';
import { EdgarFilingColumns, EdgarSubmissions } from './edgar.types';
import { EdgarUpstreamError } from './edgar.errors';

const AAPL: CompanyRef = { ticker: 'AAPL', cik: '320193' };
const aapl = () => loadFixture<EdgarSubmissions>('CIK0000320193.json');
const aaplPage = () =>
  loadFixture<EdgarFilingColumns>('CIK0000320193-submissions-001.json');

describe('edgar.mapper', () => {
  describe('toCompany (A1)', () => {
    it('uses the config ticker, the unpadded CIK and the name as SEC writes it', () => {
      expect(toCompany(AAPL, aapl())).toEqual({
        ticker: 'AAPL',
        cik: '320193',
        name: 'Apple Inc.',
      });
    });
  });

  describe('toFilings (A10, A17)', () => {
    const filings = () => toFilings(AAPL.cik, aapl().filings.recent);
    const byAccession = (list: Filing[], acc: string) =>
      list.find((f) => f.accessionNumber === acc);

    it('maps one row per filing, in SEC order', () => {
      const list = filings();
      expect(list).toHaveLength(15);
      expect(list[0].accessionNumber).toBe('0001140361-26-046868');
      expect(list[14].accessionNumber).toBe('0000320193-23-000106');
    });

    it('maps a 10-K to the contract fields, with the sec.gov document link', () => {
      expect(byAccession(filings(), '0000320193-26-000026')).toEqual({
        accessionNumber: '0000320193-26-000026',
        formType: '10-K',
        filingDate: '2026-11-03',
        reportDate: '2026-09-26',
        primaryDocumentUrl:
          'https://www.sec.gov/Archives/edgar/data/320193/000032019326000026/aapl-20260926.htm',
      });
    });

    it('returns exactly the five contract fields, no SEC field names', () => {
      for (const f of filings()) {
        expect(Object.keys(f).sort()).toEqual([
          'accessionNumber',
          'filingDate',
          'formType',
          'primaryDocumentUrl',
          'reportDate',
        ]);
      }
    });

    it('maps an empty reportDate to null, never ""', () => {
      const list = filings();
      expect(byAccession(list, '0001950047-26-011560')?.reportDate).toBeNull();
      expect(list.filter((f) => f.reportDate === null)).toHaveLength(3);
      expect(list.some((f) => f.reportDate === '')).toBe(false);
    });

    it('keeps sub-paths in the primary document', () => {
      expect(
        byAccession(filings(), '0001140361-26-046868')?.primaryDocumentUrl,
      ).toBe(
        'https://www.sec.gov/Archives/edgar/data/320193/000114036126046868/xslF345X06/form4.xml',
      );
    });

    it('maps an empty primaryDocument to a null link (older page)', () => {
      const list = toFilings(AAPL.cik, aaplPage());
      expect(byAccession(list, '0000912057-00-024086')).toEqual({
        accessionNumber: '0000912057-00-024086',
        formType: 'S-8',
        filingDate: '2000-05-15',
        reportDate: null,
        primaryDocumentUrl: null,
      });
    });

    it('keeps form types as SEC writes them (10-K/A and 10-K405 are distinct)', () => {
      const forms = toFilings(AAPL.cik, aaplPage()).map((f) => f.formType);
      expect(forms.filter((f) => f === '10-K')).toHaveLength(3);
      expect(forms.filter((f) => f === '10-K/A')).toHaveLength(2);
      expect(forms.filter((f) => f === '10-K405')).toHaveLength(1);
    });

    it('builds links from the company CIK, not from the accession prefix', () => {
      const paper = byAccession(
        toFilings(AAPL.cik, aaplPage()),
        '9999999997-15-013472',
      );
      expect(paper?.primaryDocumentUrl).toBe(
        'https://www.sec.gov/Archives/edgar/data/320193/999999999715013472/9999999997-15-013472.paper',
      );
    });

    it('rejects columns of different lengths as an upstream error', () => {
      const cols = aapl().filings.recent;
      cols.form.pop();
      expect(() => toFilings(AAPL.cik, cols)).toThrow(EdgarUpstreamError);
    });

    it('rejects a filing without a valid filingDate as an upstream error', () => {
      const cols = aapl().filings.recent;
      cols.filingDate[0] = '';
      expect(() => toFilings(AAPL.cik, cols)).toThrow(EdgarUpstreamError);
    });

    it('maps a reportDate that is not YYYY-MM-DD to null', () => {
      const cols = aapl().filings.recent;
      cols.reportDate[0] = '2026-13';
      expect(toFilings(AAPL.cik, cols)[0].reportDate).toBeNull();
    });
  });

  describe('mergeFilings (A11)', () => {
    it('combines recent and older pages', () => {
      const recent = toFilings(AAPL.cik, aapl().filings.recent);
      const older = toFilings(AAPL.cik, aaplPage());
      expect(mergeFilings(recent, older)).toHaveLength(25);
    });

    it('keeps one filing per accession number, the first one seen', () => {
      const recent = toFilings(AAPL.cik, aapl().filings.recent);
      const dup = { ...recent[0], formType: 'DUPLICATE' };
      const merged = mergeFilings(recent, [dup]);
      expect(merged).toHaveLength(15);
      expect(merged[0].formType).toBe('4');
    });
  });

  describe('primaryDocumentUrl', () => {
    it('uses the unpadded CIK and the accession number without dashes', () => {
      expect(
        primaryDocumentUrl('0000320193', '0000320193-26-000026', 'x.htm'),
      ).toBe(
        'https://www.sec.gov/Archives/edgar/data/320193/000032019326000026/x.htm',
      );
    });

    it('returns null for an empty document name', () => {
      expect(
        primaryDocumentUrl('320193', '0000320193-26-000026', ''),
      ).toBeNull();
    });
  });
});
