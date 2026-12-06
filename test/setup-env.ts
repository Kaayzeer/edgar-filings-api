/**
 * Runs before any test file is imported. ConfigModule validates the environment
 * as soon as AppModule is imported, so the e2e tests set it here: they never
 * depend on a local .env (a clean checkout has none) and never use a real
 * User-Agent. Values set in process.env take precedence over a .env file.
 */
process.env.SEC_USER_AGENT = 'Filings API e2e tests test@example.com';
