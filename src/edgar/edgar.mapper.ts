import { CompanyRef } from '../companies/companies.config';
import { Company, Filing } from '../filings/domain/filing';
import { EdgarFilingColumns, EdgarSubmissions } from './edgar.types';
import { EdgarUpstreamError } from './edgar.errors';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const ARCHIVES_BASE = 'https://www.sec.gov/Archives/edgar/data';

export function toCompany(
  ref: CompanyRef,
  submissions: EdgarSubmissions,
): Company {
  return {
    ticker: ref.ticker,
    cik: unpadCik(ref.cik),
    name: submissions.name,
  };
}

export function toFilings(cik: string, columns: EdgarFilingColumns): Filing[] {
  const { accessionNumber, filingDate, reportDate, form, primaryDocument } =
    columns;
  const length = accessionNumber.length;
  if (
    [filingDate, reportDate, form, primaryDocument].some(
      (column) => column.length !== length,
    )
  ) {
    throw new EdgarUpstreamError('EDGAR filing columns differ in length');
  }

  const filings: Filing[] = [];
  for (let i = 0; i < length; i++) {
    const filed = filingDate[i];
    if (!ISO_DATE.test(filed)) {
      throw new EdgarUpstreamError('EDGAR filing has an invalid filingDate');
    }
    const reported = reportDate[i];
    filings.push({
      accessionNumber: accessionNumber[i],
      formType: form[i],
      filingDate: filed,
      reportDate: ISO_DATE.test(reported) ? reported : null,
      primaryDocumentUrl: primaryDocumentUrl(
        cik,
        accessionNumber[i],
        primaryDocument[i],
      ),
    });
  }
  return filings;
}

export function mergeFilings(...lists: Filing[][]): Filing[] {
  const seen = new Set<string>();
  const merged: Filing[] = [];
  for (const list of lists) {
    for (const filing of list) {
      if (seen.has(filing.accessionNumber)) continue;
      seen.add(filing.accessionNumber);
      merged.push(filing);
    }
  }
  return merged;
}

export function primaryDocumentUrl(
  cik: string,
  accessionNumber: string,
  primaryDocument: string,
): string | null {
  if (primaryDocument === '') return null;
  const folder = accessionNumber.replace(/-/g, '');
  return `${ARCHIVES_BASE}/${unpadCik(cik)}/${folder}/${primaryDocument}`;
}

function unpadCik(cik: string): string {
  const unpadded = cik.replace(/^0+/, '');
  return unpadded === '' ? '0' : unpadded;
}
