import { Controller, Get, Param, Query } from '@nestjs/common';
import { Company, Filing, FilingWithCompany, Paginated } from './domain/filing';
import { ListFilingsQuery } from './dto/list-filings.query';
import { FilingsService } from './filings.service';

@Controller()
export class FilingsController {
  constructor(private readonly service: FilingsService) {}

  @Get('companies/:ticker')
  getCompany(@Param('ticker') ticker: string): Promise<Company> {
    return this.service.getCompany(ticker);
  }

  @Get('companies/:ticker/filings')
  listFilings(
    @Param('ticker') ticker: string,
    @Query() query: ListFilingsQuery,
  ): Promise<Paginated<Filing>> {
    return this.service.listFilings(ticker, query);
  }

  @Get('filings/:accessionNumber')
  getFiling(
    @Param('accessionNumber') accessionNumber: string,
  ): Promise<FilingWithCompany> {
    return this.service.getFiling(accessionNumber);
  }
}
