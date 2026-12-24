# LedgerLens

**Paste two or more years of accounts. Get the questions an analyst would ask, with every answer traced to its line.**

Profit can grow while cash disappears. LedgerLens looks for that kind of gap, says it in plain words, and lights up the exact lines it came from.

[**Open the tool**](https://abhigyanchaturvedi02.github.io/ledgerlens/)

![A finding on the right lights up the matching lines in the accounts](docs/screenshot.png)

## What it does

- **Findings in plain language**, most serious first: receivables outgrowing sales, profit without cash, stock building up, thin interest cover.
- **DuPont split** of the change in return on equity into five causes that add up exactly.
- **Three published scores**: Piotroski F, Altman Z″ and Beneish M, each with what drove it.
- **Twelve ratios** with trends and formulas.
- **Tracing.** Point at any figure to see its source lines. Change a number in the accounts and everything recalculates.
- **Flexible import.** Understands names such as "Sundry debtors", "PAT" and "Net block", bracketed losses and Indian commas. It warns you when the books don't balance.
- **Optional AI memo**, using your own Claude API key.

The example company is invented. Its books balance and its problems are deliberate.

## The AI part, and why it is boxed in

Everything on the page is worked out by fixed rules. The memo is an optional last step, with three limits:

1. The model gets a fact sheet of figures already calculated here, and is told not to work out new ones.
2. Every number in the reply is compared with that sheet. Any that don't match are listed under the memo.
3. The key is kept in memory for the request. It is never saved.

The memo request is covered by tests that use a stand-in API. It has not been run against the live API from this repository.

## Architecture

```
src/
  accounts.ts     line definitions, aliases, CSV import, balance checks
  analysis.ts     ratios, DuPont, Piotroski, Altman, Beneish, findings
  memo.ts         fact sheet, API request, number check
  ledger.test.ts  16 tests
  App.tsx         accounts on the left, reading on the right
```

Each metric and finding carries a `uses` list of source lines. That one field drives all the tracing.

React, TypeScript (strict) and Vite. No backend.

## Run it

```bash
npm install
npm run dev
npm run check    # lint, tests, type check and production build
```

## Limits

The scores were built on specific samples of companies and are screens, not verdicts. They don't suit banks or insurers.

## Licence

MIT. Not investment advice.
