"""Stock Analyzer v10.55 Yahoo earnings adapter (personal admin research only)."""
import json
import sys
import re
from datetime import date, datetime
from zoneinfo import ZoneInfo
import pandas as pd
ET = ZoneInfo("America/New_York")
YAHOO = "Yahoo Finance (via yfinance)"

def event(day, timing="unknown", source="", status="reported", stamp="", eps=None):
    day = date.fromisoformat(str(day)[:10])
    if timing not in {"before", "after", "during", "unknown"}:
        raise ValueError("Timing must be before, after, during or unknown.")
    if status not in {"reported", "scheduled", "proxy", "estimated"}:
        raise ValueError("Status must be reported, scheduled, estimated or proxy.")
    return dict(date=day.isoformat(), timing=timing, source=source, status=status,
                timestamp=stamp, eps=eps)


def _valid_number(x):
    try:
        return float(x) if pd.notna(x) and abs(float(x)) != float("inf") else None
    except (TypeError, ValueError):
        return None


def yahoo_events_from_frame(frame, today=None):
    """Exclude earnings calls/meetings; reported EPS identifies completed releases."""
    today = today or datetime.now(ET).date()
    result = []
    if frame is None or frame.empty:
        return result
    for idx, row in frame.iterrows():
        kind = str(row.get("Event Type", "Earnings")).strip().lower()
        if kind not in ("earnings", "2", "2.0", "earnings report", "nan"):
            continue
        stamp = pd.Timestamp(idx)
        if pd.isna(stamp):
            continue
        timed = stamp.tzinfo is not None
        if timed:
            stamp = stamp.tz_convert(ET)
        day = stamp.date()
        eps = _valid_number(row.get("Reported EPS"))
        # Midnight is commonly a date-only placeholder, not a confirmed BMO.
        if timed and (stamp.hour or stamp.minute or stamp.second):
            timing = "before" if (stamp.hour, stamp.minute) < (9, 30) else ("after" if stamp.hour >= 16 else "during")
            timestamp = stamp.isoformat()
        else:
            timing, timestamp = "unknown", ""
        # Avoid treating date-only estimates or past scheduled events as actual releases.
        status = "reported" if day <= today and eps is not None else "scheduled"
        if day < today and status == "scheduled":
            continue
        result.append(event(day, timing, YAHOO, status, timestamp, eps))
    return result


def fetch_yahoo_events(symbol):
    import yfinance as yf
    ticker = yf.Ticker(symbol)
    today = datetime.now(ET).date()
    rows, errors = [], []
    # Some provider versions reject large requests. Retry with a smaller size,
    # but do not hammer a rate-limited source.
    for limit in (100, 40, 12):
        try:
            rows = yahoo_events_from_frame(ticker.get_earnings_dates(limit=limit), today)
            if rows:
                break
        except Exception as exc:
            errors.append(type(exc).__name__)
            if "ratelimit" in type(exc).__name__.lower():
                break
    # The next-date endpoint is independent of the historical report endpoint.
    # A multi-day range is NOT a confirmed single date.
    try:
        dates = (ticker.calendar or {}).get("Earnings Date", [])
        days = sorted({pd.Timestamp(d).date() for d in dates if pd.notna(d)})
        if len(days) == 1 and days[0] >= today and not any(
            r["date"] == days[0].isoformat() for r in rows):
            rows.append(event(days[0], source=YAHOO, status="estimated"))
    except Exception as exc:
        errors.append(type(exc).__name__)
    if not rows:
        raise ValueError("No Yahoo earnings entries (" + ", ".join(errors or ["empty response"]) + ").")
    return rows


if __name__ == "__main__":
    if len(sys.argv) != 2 or not re.fullmatch(r"[A-Z0-9][A-Z0-9.\-^=]{0,24}", sys.argv[1]):
        sys.exit("Invalid ticker.")
    try:
        print(json.dumps(fetch_yahoo_events(sys.argv[1]), allow_nan=False))
    except Exception as exc:
        sys.exit(type(exc).__name__)
