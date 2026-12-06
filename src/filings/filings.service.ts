import {
  BadGatewayException,
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { CompanyRef, findCompanyRef } from '../companies/companies.config';
import { EdgarUpstreamError } from '../edgar/edgar.errors';
import { Company, Filing, FilingWithCompany, Paginated } from './domain/filing';
import { ListFilingsQuery } from './dto/list-filings.query';
import { FilingsStore } from './filings.store';

const ACCESSION_NUMBER = /^\d{10}-\d{2}-\d{6}$/;

@Injectable()
export class FilingsService {
  private readonly logger = new Logger(FilingsService.name);

  constructor(private readonly store: FilingsStore) {}

  async getCompany(ticker: string): Promise<Company> {
    const ref = this.resolveCompany(ticker);
    return this.fromUpstream(() => this.store.getCompany(ref));
  }

  async listFilings(
    ticker: string,
    query: ListFilingsQuery,
  ): Promise<Paginated<Filing>> {
    const { form, from, to, limit, offset } = query;
    if (from && to && from > to) {
      throw new BadRequestException('from must be before to');
    }
    const ref = this.resolveCompany(ticker);
    const all = await this.fromUpstream(() => this.store.getForCompany(ref));
    const filtered = all.filter(
      (f) =>
        (!form || f.formType === form) &&
        (!from || (f.reportDate !== null && f.reportDate >= from)) &&
        (!to || (f.reportDate !== null && f.reportDate <= to)),
    );
    return {
      data: filtered.slice(offset, offset + limit),
      pagination: { limit, offset, total: filtered.length },
    };
  }

  /** Malformed and unknown accession numbers are both 404 (D4). */
  async getFiling(accessionNumber: string): Promise<FilingWithCompany> {
    if (!ACCESSION_NUMBER.test(accessionNumber)) {
      throw new NotFoundException('Filing not found');
    }
    const filing = await this.fromUpstream(() =>
      this.store.findByAccession(accessionNumber),
    );
    if (!filing) throw new NotFoundException('Filing not found');
    return filing;
  }

  /** Unknown ticker → 404 before any store or upstream call. */
  private resolveCompany(ticker: string): CompanyRef {
    const ref = findCompanyRef(ticker);
    if (!ref) throw new NotFoundException('Company not found');
    return ref;
  }

  /**
   * Runs a store call and turns an upstream failure into a generic 502.
   * The original message is logged server-side only; other errors pass through.
   */
  private async fromUpstream<T>(call: () => Promise<T>): Promise<T> {
    try {
      return await call();
    } catch (err: unknown) {
      if (err instanceof EdgarUpstreamError) {
        this.logger.error(`EDGAR upstream failure: ${err.message}`);
        throw new BadGatewayException('Upstream service unavailable');
      }
      throw err;
    }
  }
}
