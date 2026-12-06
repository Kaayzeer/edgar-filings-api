import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { COMPANIES, CompanyRef } from '../companies/companies.config';
import { Env } from '../config/env.validation';
import { EdgarClient } from '../edgar/edgar.client';
import {
  Company,
  CompanyFilings,
  Filing,
  FilingWithCompany,
} from './domain/filing';

interface CacheEntry {
  loadedAt: number;
  data: Promise<CompanyFilings>;
}

/** Newest first: filingDate descending, then accessionNumber descending. */
function newestFirst(a: Filing, b: Filing): number {
  if (a.filingDate !== b.filingDate) {
    return a.filingDate < b.filingDate ? 1 : -1;
  }
  if (a.accessionNumber === b.accessionNumber) return 0;
  return a.accessionNumber < b.accessionNumber ? 1 : -1;
}

/**
 * In-memory persistence boundary. One cached load per ticker gives both the
 * company and its filings; the promise is cached so concurrent calls share it.
 */
@Injectable()
export class FilingsStore {
  private readonly cache = new Map<string, CacheEntry>();
  private readonly byAccession = new Map<string, FilingWithCompany>();

  constructor(
    private readonly client: EdgarClient,
    private readonly config: ConfigService<Env, true>,
  ) {}

  async getForCompany(ref: CompanyRef): Promise<Filing[]> {
    return (await this.load(ref)).filings;
  }

  async getCompany(ref: CompanyRef): Promise<Company> {
    return (await this.load(ref)).company;
  }

  async findByAccession(
    accessionNumber: string,
  ): Promise<FilingWithCompany | undefined> {
    const hit = this.byAccession.get(accessionNumber);
    if (hit) return hit;

    // Sequential on purpose: never fan out; the client's limiter spaces requests.
    // A fresh entry (finished or still loading) is reused without an upstream
    // call; awaiting it means a load in progress is not reported as not found.
    // The company is never derived from the accession prefix (that is the filer agent).
    for (const ref of COMPANIES) {
      await this.getForCompany(ref);
      const found = this.byAccession.get(accessionNumber);
      if (found) return found;
    }
    return undefined;
  }

  private load(ref: CompanyRef): Promise<CompanyFilings> {
    const cached = this.cache.get(ref.ticker);
    if (cached && this.isFresh(cached)) return cached.data;

    const entry: CacheEntry = {
      loadedAt: Date.now(),
      data: this.client.loadCompany(ref).then(
        (loaded) => this.index(loaded),
        (err: unknown) => {
          // Never cache failures; only remove the entry if it is still ours.
          if (this.cache.get(ref.ticker) === entry) {
            this.cache.delete(ref.ticker);
          }
          throw err;
        },
      ),
    };
    this.cache.set(ref.ticker, entry);
    return entry.data;
  }

  private index({ company, filings }: CompanyFilings): CompanyFilings {
    const sorted = [...filings].sort(newestFirst);
    for (const filing of sorted) {
      this.byAccession.set(filing.accessionNumber, { ...filing, company });
    }
    return { company, filings: sorted };
  }

  private isFresh(entry: CacheEntry): boolean {
    const ttl = this.config.get('CACHE_TTL_MS', { infer: true });
    return Date.now() - entry.loadedAt < ttl;
  }
}
