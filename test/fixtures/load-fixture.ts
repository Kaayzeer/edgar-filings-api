import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** Reads a recorded SEC fixture from test/fixtures. A fresh copy each call, so tests can mutate it. */
export function loadFixture<T>(fileName: string): T {
  return JSON.parse(readFileSync(join(__dirname, fileName), 'utf8')) as T;
}
