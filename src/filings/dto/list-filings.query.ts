import { Transform, Type } from 'class-transformer';
import {
  IsInt,
  IsISO8601,
  IsOptional,
  Matches,
  Max,
  Min,
} from 'class-validator';

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/** Query for GET /v1/companies/:ticker/filings. */
export class ListFilingsQuery {
  /** One form type, matched exactly after upper-casing (e.g. "10-K"). */
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => String(value).toUpperCase())
  @Matches(/^[A-Z0-9\-/]+$/)
  form?: string;

  /** Inclusive lower bound on reportDate, YYYY-MM-DD. */
  @IsOptional()
  @Matches(DATE_ONLY)
  @IsISO8601({ strict: true })
  from?: string;

  /** Inclusive upper bound on reportDate, YYYY-MM-DD. */
  @IsOptional()
  @Matches(DATE_ONLY)
  @IsISO8601({ strict: true })
  to?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit: number = 20;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  offset: number = 0;
}
