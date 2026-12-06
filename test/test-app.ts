import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { EdgarClient } from '../src/edgar/edgar.client';
import { FakeEdgarClient } from './fake-edgar-client';

/**
 * The real app (same prefix and ValidationPipe as main.ts) with EdgarClient
 * replaced by fixtures. SEC_USER_AGENT is set to a placeholder so the env
 * validation passes on a clean checkout without a .env file.
 */
export async function createTestApp(
  client: FakeEdgarClient = new FakeEdgarClient(),
): Promise<{ app: INestApplication; client: FakeEdgarClient }> {
  process.env.SEC_USER_AGENT = 'Filings API e2e tests test@example.com';
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(EdgarClient)
    .useValue(client)
    .compile();
  const app = configureApp(moduleRef.createNestApplication());
  await app.init();
  return { app, client };
}
