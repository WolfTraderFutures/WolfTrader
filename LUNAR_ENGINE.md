# WolfTrader Lunar Calendar V1.0.0

The Lunar Calendar is the first consumer of the reusable server-side lunar engine. The stock/futures Lunar Cycle Analysis module is a separate future feature, not implemented in this release.

## Calculation conventions

- Uses the existing repository's Astronomy Engine (MIT-licensed). Geocentric tropical ecliptic-of-date Moon longitude from `EclipticGeoMoon` and Sun longitude from `SunPosition`. No observer-location/parallax adjustment or arbitrary clock correction.
- Normalize longitude to [0°, 360°). Sign index = floor(longitude/30), sign degree = longitude modulo 30. Phase angle = normalized Moon longitude minus Sun longitude. Major lunar phase boundaries: 0° New Moon, 90° First Quarter, 180° Full Moon, 270° Third Quarter.
- Six-hour bracketed search followed by millisecond bisection for zodiac ingresses and major phase crossings. Store UTC, then convert civil date/time by IANA zone. Calendar defaults to America/New_York; daylight saving automatically switches EST/EDT. Calendar daily position is **noon in the selected display time zone** (not a trading entry).
- Eclipse search uses Astronomy Engine's global solar and lunar eclipse searches. Maxima are separate events from exact phase crossings; subtype and actual lunar zodiac position are shown. Global eclipse does not imply local visibility.
- The original January prototype values were used as a regression reference: all 18 event times matched within nine seconds. Independent astronomical validation across wider historical and future ranges is still recommended. No adjustment or guarantee of accuracy to a specific second is made.
- Calendar date support 1900–2050; API requests limited to 366 days. Browser displays one month per page, exports all selected months in PDF, selected page as PNG, and daily/event CSV for full range. PDF is high-resolution raster letter-sized; landscape and portrait layouts derived from approved A/B/C designs.
- `tradingPositions(start,end)` uses the existing packaged NYSE session calendar (currently 2000–2032). The actual session close is used, normally 16:00 Eastern, including holiday-shortened sessions; no synthetic weekend/holiday observations. Keep exchange schedule updated before extending coverage.
- `position(utcInstant)` is also available independently. It returns exact numeric sign degree, longitude, Sun longitude, phase angle, and UTC timestamp. Future cycle research should aggregate actual close-to-close samples across multiple years by circular position, independently for zodiac and phase cycles. Do not infer profitable segments merely from the astronomical coordinates; use historical returns, probability, sample count, and out-of-sample validation.

## Integration
- `/lunar`, `/api/lunar`, `/lunar-ui.js`, and `/lunar.css` are server-side permission gated.
- Admin has access. Group permissions have a distinct Lunar Calendar checkbox (no automatic grant). Tester preview reflects grants.
- No subscription announcements, invitations, or permission migration for this module.
- Admin last login displays Eastern with EST/EDT. Database timestamps remain unchanged.
- Run `node --test lunar-engine.test.js` for date, eclipse, DST, trading-close, and January reference regression tests.
