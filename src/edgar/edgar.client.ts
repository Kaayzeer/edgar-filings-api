import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CompanyRef } from '../companies/companies.config';
import { Env } from '../config/env.validation';
import { CompanyFilings } from '../filings/domain/filing';
import { mergeFilings, toCompany, toFilings } from './edgar.mapper';
import {
  EdgarFileRef,
  EdgarFilingColumns,
  EdgarSubmissions,
} from './edgar.types';
import { EdgarUpstreamError } from './edgar.errors';

const SUBMISSIONS_BASE = 'https://data.sec.gov/submissions';
const PAGE_NAME = /^CIK\d{10}-submissions-\d{3}\.json$/;
const COLUMN_KEYS = [
  'accessionNumber',
  'filingDate',
  'reportDate',
  'form',
  'primaryDocument',
] as const;

@Injectable()
export class EdgarClient {
  /** Earliest time the next request may start. Shared by all calls on this (singleton) instance. */
  private nextStartAt = 0;

  constructor(private readonly config: ConfigService<Env, true>) {}

  async loadCompany(ref: CompanyRef): Promise<CompanyFilings> {
    const paddedCik = ref.cik.padStart(10, '0');
    const submissions = await this.getJson(
      `${SUBMISSIONS_BASE}/CIK${paddedCik}.json`,
      isSubmissions,
    );

    const pages: EdgarFilingColumns[] = [];
    for (const file of submissions.filings.files) {
      if (!PAGE_NAME.test(file.name)) {
        throw new EdgarUpstreamError('EDGAR returned an invalid page name');
      }
      // Sequential on purpose: never fan out; the limiter spaces the starts.
      pages.push(
        await this.getJson(`${SUBMISSIONS_BASE}/${file.name}`, isColumns),
      );
    }

    return {
      company: toCompany(ref, submissions),
      filings: mergeFilings(
        toFilings(ref.cik, submissions.filings.recent),
        ...pages.map((page) => toFilings(ref.cik, page)),
      ),
    };
  }

  private async getJson<T>(
    url: string,
    guard: (value: unknown) => value is T,
  ): Promise<T> {
    await this.waitForSlot();

    let response: Response;
    try {
      response = await fetch(url, {
        headers: {
          'User-Agent': this.config.get('SEC_USER_AGENT', { infer: true }),
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(
          this.config.get('SEC_TIMEOUT_MS', { infer: true }),
        ),
      });
    } catch (err) {
      throw new EdgarUpstreamError('EDGAR request failed', { cause: err });
    }

    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      throw new EdgarUpstreamError(
        `EDGAR responded with status ${response.status}`,
      );
    }

    let body: unknown;
    try {
      body = await response.json();
    } catch (err) {
      throw new EdgarUpstreamError('EDGAR response could not be read as JSON', {
        cause: err,
      });
    }

    if (!guard(body)) {
      throw new EdgarUpstreamError('EDGAR response has an unexpected shape');
    }
    return body;
  }

  /**
   * Reserves the next start slot synchronously, so concurrent callers queue up
   * in order, then waits until that slot. The only timer is the wait itself.
   */
  private async waitForSlot(): Promise<void> {
    const interval = this.config.get('SEC_MIN_INTERVAL_MS', { infer: true });
    const now = Date.now();
    const startAt = Math.max(now, this.nextStartAt);
    this.nextStartAt = startAt + interval;
    const delay = startAt - now;
    if (delay > 0) {
      await new Promise<void>((resolve) => setTimeout(resolve, delay));
    }
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isStringArray(value: unknown): value is string[] {
  return (
    Array.isArray(value) && value.every((item) => typeof item === 'string')
  );
}

function isColumns(value: unknown): value is EdgarFilingColumns {
  return (
    isObject(value) && COLUMN_KEYS.every((key) => isStringArray(value[key]))
  );
}

function isFileRef(value: unknown): value is EdgarFileRef {
  return isObject(value) && typeof value.name === 'string';
}

/** Checks every field declared in EdgarSubmissions. */
function isSubmissions(value: unknown): value is EdgarSubmissions {
  if (!isObject(value)) return false;
  if (typeof value.cik !== 'string' || typeof value.name !== 'string') {
    return false;
  }
  const filings = value.filings;
  return (
    isObject(filings) &&
    isColumns(filings.recent) &&
    Array.isArray(filings.files) &&
    filings.files.every(isFileRef)
  );
}
