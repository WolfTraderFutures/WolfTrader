# WolfTrader Earnings Report — beta
This update adds a separate permissioned earnings-event research module. Existing
Bradley, Charts, Historical, member login/reset, and account permissions are retained.
Historical and Earnings share the price loader, CSV parsing, theme, and export
components. The server-side calculation is ported from Stock Analyzer 10.55.

## Deployment
Deploy the full atomic commit. Existing group permissions are unchanged. Admin
can access Earnings immediately; grant the Earnings Report group permission to
selected testers only after checking source coverage. No database schema change
is required. No new Node production dependencies are required. The optional Python yfinance adapter installs on npm postinstall; installation failure leaves the portal and XOOMAR fallback available.

Administrator personal research uses the desktop v10.55 automatic Yahoo Finance
(yfinance) lookup and the XOOMAR fallback when history or upcoming dates are
incomplete. No SEC contact email is required for that path. Personal research
feeds are not enabled for subscriber groups without separate data permission.
Without an authorized subscriber calendar source, users can import verified
earnings-date CSVs; the site does not invent dates.

### Calendar-source settings (Render environment)
- `WOLFTRADER_SEC_CONTACT`: a valid business contact email authorized for the SEC
  EDGAR request User-Agent. Public 8-K Item 2.02 report dates are **proxies**, not
  public release timestamps; no future dates from this adapter.
- `EARNINGS_XOOMAR_ENABLED=true`, optional `XOOMAR_API_KEY`: enable only if
  appropriate usage permission exists. XOOMAR is credited in the report.
  Historical filing dates and future estimates are explicitly labeled.
- `EARNINGS_FINNHUB_ENABLED=true`, `FINNHUB_API_KEY`: only when the account
  permits this use and historical coverage. Data coverage depends on the plan.
- `EARNINGS_YAHOO_URL`, `EARNINGS_YAHOO_TOKEN` (optional);
  `EARNINGS_NASDAQ_URL`, `EARNINGS_NASDAQ_TOKEN` (optional);
  `EARNINGS_IR_URL`, `EARNINGS_IR_TOKEN` (optional): administrator-controlled,
  licensed HTTPS adapter endpoints. Each receives query fields `symbol`, `from`,
  `to` and returns the normalized JSON below. The IR endpoint must provide
  independently verified company announcements. No unofficial Yahoo or Nasdaq
  earnings endpoint or subscription is presumed available.
  Example response:
  `{"symbol":"TEST","events":[{"date":"2026-10-01","timing":"after","status":"reported","timestamp":"2026-10-01T16:15:00-04:00","eps":1.23}]}`
- Data provider terms must permit intended use. Public availability of an
  earnings calendar does not itself grant subscriber redistribution rights.

Daily CSV: existing Date/Close columns plus optional Open and Symbol.
Earnings CSV: Date, optional Symbol, Timing (before/after/during/unknown or
bmo/amc/dmh), Status (reported/scheduled/proxy/estimated).
Manual CSV overrides and verified company announcements win over lower-confidence
sources; disputed release timing or nearby competing dates are excluded pending
review. Strict results are preferred; any approximate fallback is labeled.

A packaged NYSE schedule was generated using pandas-market-calendars 5.7.3
for 2000–2032, including known holidays/early closes. Refresh the calendar when
future schedules are revised. Future exchange closures can change unexpectedly.

## Local verification before deploy
- Desktop parity: 7,082 field/value checks on synthetic daily bars/events.
- Multi-source merge: date deduplication, timing and date conflicts, precedence,
  proxy suppression, partial provider failures.
- Permissions: independent Earnings/Historical authorization, admin, unauthenticated
  denial, existing daily-data scopes; mocked DB regression.
- Headless Chromium: both reports rendered through shared code, light/dark
  switching, PDF preview, PNG and RTF downloads, no page exceptions.
- No actual paid provider contract, live source connection, real Render database,
  or production deploy has been verified in these local tests.
