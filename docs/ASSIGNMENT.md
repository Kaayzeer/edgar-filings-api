# Public API Coding Task: Filings API on EDGAR

Transcribed from the original assignment (screenshot, 2026-12-05).

## Public API
An important part of life as an engineer in the Public API team is designing and maintaining the APIs that our customers, such as quant funds, fintechs and research teams, integrate against programmatically. The data behind those APIs usually comes from upstream providers with their own quirks, and our job is to hide those quirks behind a contract we can support for years.

A good example of this would be the famous SEC (U.S. Securities and Exchange Commission) and their EDGAR API. In this assignment you will build a small read-only REST API that exposes SEC filings for some of the world's leading companies:

- Apple
- Meta
- Alphabet
- Amazon
- Netflix
- Goldman Sachs

This logic would be the basis for a service that exposes filings to Quartr's API customers.

Your API should let a customer:

- Look up a company by ticker
- List a company's filings, newest first, filtered by form type (for example `10-K` or `8-K`) and date range, with pagination. Each filing should include the form type, filing date, report date, accession number and a link to the primary document on sec.gov
- Fetch a single filing by its accession number

The implementation must be in TypeScript using NestJS. You don't need a database, keeping data in memory is fine. Feel free to use AI tools.

The submission should contain the following:

- Source code with instructions on how to run the code
- A short note on what you built, what you skipped and what you would do next

We expect this to take 1 to 2 hours. The code you submit, you must stand behind. It should run from a clean checkout and be something you would be comfortable handing to a teammate in a pull request.
