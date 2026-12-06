/** Public contract types (v1). Only additive changes are allowed. */

export interface Company {
  ticker: string;
  /** Unpadded SEC CIK, e.g. "320193". */
  cik: string;
  /** As SEC writes it, e.g. "Apple Inc.". */
  name: string;
}

export interface Filing {
  accessionNumber: string;
  formType: string;
  /** YYYY-MM-DD */
  filingDate: string;
  /** YYYY-MM-DD, or null when SEC has no report date. */
  reportDate: string | null;
  /** Link to the primary document on sec.gov, or null when there is none. */
  primaryDocumentUrl: string | null;
}

export interface FilingWithCompany extends Filing {
  company: Company;
}

export interface Paginated<T> {
  data: T[];
  pagination: { limit: number; offset: number; total: number };
}

/** One company's data as loaded from upstream: the company and all of its filings. */
export interface CompanyFilings {
  company: Company;
  filings: Filing[];
}
