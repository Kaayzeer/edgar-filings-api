import { Module } from '@nestjs/common';
import { EdgarClient } from '../edgar/edgar.client';
import { FilingsController } from './filings.controller';
import { FilingsService } from './filings.service';
import { FilingsStore } from './filings.store';

@Module({
  controllers: [FilingsController],
  providers: [FilingsService, FilingsStore, EdgarClient],
})
export class FilingsModule {}
