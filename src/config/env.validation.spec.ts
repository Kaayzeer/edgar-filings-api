import { validateEnv } from './env.validation';

describe('validateEnv (A18)', () => {
  const valid = { SEC_USER_AGENT: 'Example Org dev@example.com' };

  it('applies defaults when only SEC_USER_AGENT is set', () => {
    expect(validateEnv(valid)).toEqual({
      SEC_USER_AGENT: 'Example Org dev@example.com',
      PORT: 3000,
      SEC_TIMEOUT_MS: 10_000,
      CACHE_TTL_MS: 600_000,
      SEC_MIN_INTERVAL_MS: 125,
    });
  });

  it('converts numeric strings from the environment', () => {
    const env = validateEnv({
      ...valid,
      PORT: '8080',
      SEC_TIMEOUT_MS: '5000',
      CACHE_TTL_MS: '0',
      SEC_MIN_INTERVAL_MS: '200',
    });
    expect(env).toMatchObject({
      PORT: 8080,
      SEC_TIMEOUT_MS: 5000,
      CACHE_TTL_MS: 0,
      SEC_MIN_INTERVAL_MS: 200,
    });
  });

  it('fails without SEC_USER_AGENT', () => {
    expect(() => validateEnv({})).toThrow(/SEC_USER_AGENT/);
  });

  it('fails with a blank SEC_USER_AGENT', () => {
    expect(() => validateEnv({ SEC_USER_AGENT: '   ' })).toThrow(
      /SEC_USER_AGENT/,
    );
  });

  it('refuses a request interval faster than SEC allows (10 req/s)', () => {
    expect(() => validateEnv({ ...valid, SEC_MIN_INTERVAL_MS: '50' })).toThrow(
      /SEC_MIN_INTERVAL_MS/,
    );
  });

  it('refuses a non-numeric timeout', () => {
    expect(() => validateEnv({ ...valid, SEC_TIMEOUT_MS: 'soon' })).toThrow(
      /SEC_TIMEOUT_MS/,
    );
  });

  it('ignores unrelated environment variables', () => {
    expect(validateEnv({ ...valid, HOME: '/Users/x' })).not.toHaveProperty(
      'HOME',
    );
  });
});
