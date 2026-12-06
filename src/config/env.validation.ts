import 'reflect-metadata'; // type metadata for implicit conversion, also outside Nest
import { plainToInstance, Transform } from 'class-transformer';
import {
  IsInt,
  IsNotEmpty,
  IsString,
  Max,
  Min,
  validateSync,
} from 'class-validator';

/** Validated runtime configuration. Read it through ConfigService<Env, true>. */
export interface Env {
  SEC_USER_AGENT: string;
  PORT: number;
  SEC_TIMEOUT_MS: number;
  CACHE_TTL_MS: number;
  SEC_MIN_INTERVAL_MS: number;
}

class EnvironmentVariables implements Env {
  /** SEC requires a User-Agent that identifies the caller, e.g. "Name email@example.com". */
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty()
  SEC_USER_AGENT!: string;

  @IsInt()
  @Min(1)
  @Max(65535)
  PORT: number = 3000;

  @IsInt()
  @Min(1)
  SEC_TIMEOUT_MS: number = 10_000;

  @IsInt()
  @Min(0)
  CACHE_TTL_MS: number = 600_000;

  /** 100 ms is SEC's limit of 10 requests per second; anything faster is refused. */
  @IsInt()
  @Min(100)
  SEC_MIN_INTERVAL_MS: number = 125;
}

/**
 * Passed to ConfigModule.forRoot({ validate }). Throws at startup when the
 * environment is invalid, so the app never runs with a bad configuration.
 */
export function validateEnv(config: Record<string, unknown>): Env {
  const env = plainToInstance(EnvironmentVariables, config, {
    enableImplicitConversion: true,
  });
  const errors = validateSync(env, { skipMissingProperties: false });
  if (errors.length > 0) {
    const details = errors
      .map(
        (e) =>
          `${e.property}: ${Object.values(e.constraints ?? {}).join(', ')}`,
      )
      .join('; ');
    throw new Error(`Invalid environment configuration: ${details}`);
  }
  return {
    SEC_USER_AGENT: env.SEC_USER_AGENT,
    PORT: env.PORT,
    SEC_TIMEOUT_MS: env.SEC_TIMEOUT_MS,
    CACHE_TTL_MS: env.CACHE_TTL_MS,
    SEC_MIN_INTERVAL_MS: env.SEC_MIN_INTERVAL_MS,
  };
}
