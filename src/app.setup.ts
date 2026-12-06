import { INestApplication, ValidationPipe } from '@nestjs/common';

/**
 * Global HTTP setup shared by main.ts and the e2e tests, so tests exercise
 * exactly the prefix and validation that production uses.
 */
export function configureApp(app: INestApplication): INestApplication {
  app.setGlobalPrefix('v1');
  app.useGlobalPipes(
    new ValidationPipe({
      transform: true,
      whitelist: true,
      forbidNonWhitelisted: true,
    }),
  );
  return app;
}
