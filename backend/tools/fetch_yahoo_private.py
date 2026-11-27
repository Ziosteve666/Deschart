"""Manually acquire an authorized Yahoo IDX sample for the private B7 CSV importer."""
import argparse
import csv
import io
import json
import os
import re
from contextlib import contextmanager
from datetime import datetime, timedelta
from importlib.metadata import PackageNotFoundError, version
from pathlib import Path
from tempfile import NamedTemporaryFile, TemporaryDirectory
from time import monotonic, sleep
from urllib.parse import urlsplit

from app.b3.market import FIXTURE_SYMBOLS, MAX_RESPONSE
from app.b6.csv_source import CsvBundle, MAX_BUNDLE, PersonalCsvProvider
from app.engines.b2.common import SessionContext
from app.market_data.models import JAKARTA, normalize

PILOT = ("BBCA", "BBRI", "BMRI", "TLKM", "ASII")
SOURCE = "Yahoo Finance via yfinance"
YFINANCE_VERSION = "1.8.0"
MAX_TICKERS = 10
MIN_CANDLES = 80
HISTORY_SESSIONS = 120
REQUEST_LIMIT = 40
REQUEST_GAP = 2
BATCH_RETRY_DELAY = 5
PRICE_FIELDS = ("open", "high", "low", "close", "volume")
CHART_PATH = re.compile(r"/v8/finance/chart/[A-Z0-9]{2,6}\.JK")
REPO = Path(__file__).resolve().parents[2]


class AcquisitionError(Exception):
    def __init__(self, reason, *, halt=False, retry=False, retry_after=None):
        super().__init__(reason)
        self.halt = halt
        self.retry = retry
        self.retry_after = retry_after


def now_wib():
    return datetime.now(JAKARTA)


class RequestGuard:
    """Apply limits to all library requests, including its setup requests."""

    def __init__(self):
        self.requests = 0
        self.last_request = None
        self.stopped = None
        self.history = None

    def stop(self, reason, retry_after=None):
        self.stopped = AcquisitionError(reason, halt=True, retry_after=retry_after)
        raise self.stopped

    def request(self, send, method, url, **options):
        if self.stopped:
            raise self.stopped
        target = urlsplit(url)
        chart = target.hostname == "query2.finance.yahoo.com" and CHART_PATH.fullmatch(target.path)
        cookie = target.hostname == "fc.yahoo.com" and target.path in ("", "/")
        crumb = target.hostname == "query1.finance.yahoo.com" and target.path == "/v1/test/getcrumb"
        if (method != "GET" or target.scheme != "https" or target.username or target.password or target.port
                or not (chart or cookie or crumb)):
            self.stop("unapproved_request")
        if self.requests >= REQUEST_LIMIT:
            self.stop("request_budget_exhausted")
        if self.last_request is not None:
            sleep(max(0, REQUEST_GAP - (monotonic() - self.last_request)))
        self.requests += 1
        self.last_request = monotonic()
        options.update(allow_redirects=False, stream=True, timeout=(5, 10))
        response = send(method, url, **options)
        try:
            status = response.status_code
            retry_after = response.headers.get("Retry-After", "")
            retry_after = retry_after if re.fullmatch(r"[0-9]{1,9}", retry_after) else None
            if status == 429:
                self.stop("rate_limited", retry_after)
            if status in (401, 403, 407, 418, 451, 999):
                self.stop("provider_denied")
            if 300 <= status < 400:
                self.stop("provider_redirect")
            if status in (502, 503, 504):
                if response.headers.get("Retry-After"):
                    self.stop("provider_wait", retry_after)
                raise AcquisitionError("provider_unavailable", retry=True)
            # Yahoo's ordinary session endpoint can set a cookie on an empty 404.
            if status != 200 and not (cookie and status == 404):
                if chart and status == 404:
                    raise AcquisitionError("ticker_unavailable")
                self.stop("unexpected_provider_status")
            payload = bytearray()
            for chunk in response.iter_content(chunk_size=16_384):
                payload.extend(chunk)
                if len(payload) > MAX_RESPONSE:
                    self.stop("provider_response_too_large")
            if crumb and b"too many requests" in payload.lower():
                self.stop("rate_limited")
            if chart:
                chart_data = self.parse_chart(payload)
                if (options.get("params") or {}).get("period1") is not None:
                    self.history = chart_data, now_wib()
            # Preserve the bounded body for yfinance's normal Response.json().
            response._content = bytes(payload)
            response._content_consumed = True
            return response
        finally:
            response.close()

    def parse_chart(self, payload):
        try:
            chart = json.loads(payload)["chart"]
            error = chart.get("error")
            if error:
                code = str(error.get("code", "")).lower()
                if code in ("unauthorized", "forbidden"):
                    self.stop("provider_denied")
                if code in ("too many requests", "rate limited"):
                    self.stop("rate_limited")
                raise AcquisitionError("ticker_unavailable")
            result, = chart["result"]
            if isinstance(result, dict):
                return result
        except (ValueError, KeyError, TypeError, AttributeError):
            pass
        raise AcquisitionError("invalid_provider_response")


@contextmanager
def yfinance_fetcher():
    try:
        if version("yfinance") != YFINANCE_VERSION:
            raise AcquisitionError("unsupported_yfinance_version")
        import requests
        import yfinance
        from yfinance.config import YfConfig
    except (ImportError, PackageNotFoundError) as exc:
        raise AcquisitionError("yfinance_not_installed") from exc

    guard = RequestGuard()

    class PrivateSession(requests.Session):
        def request(self, method, url, **options):
            try:
                return guard.request(super().request, method, url, **options)
            except (requests.exceptions.ProxyError, requests.exceptions.SSLError):
                guard.stop("network_policy_or_tls_failure")
            except (requests.exceptions.Timeout, requests.exceptions.ConnectionError) as exc:
                raise AcquisitionError("temporary_network_failure", retry=True) from exc

    def fetch(ticker, start, end):
        guard.history = None
        try:
            yfinance.Ticker(ticker + ".JK", session=session).history(
                start=str(start), end=str(end), interval="1d", auto_adjust=False,
                repair=False, actions=False, keepna=True, timeout=10,
            )
        except AcquisitionError:
            raise
        except Exception as exc:
            # A rejected transport may have been handled internally by the library.
            if guard.stopped:
                raise guard.stopped from exc
            if guard.history is None:
                raise AcquisitionError("yfinance_error") from exc
        if guard.stopped:
            raise guard.stopped
        if guard.history is None:
            raise AcquisitionError("missing_daily_response")
        return guard.history

    with TemporaryDirectory(prefix="deschart-yf-") as cache, PrivateSession() as session:
        yfinance.set_tz_cache_location(cache)
        YfConfig.network.retries = 0
        YfConfig.debug.hide_exceptions = False
        session.headers["User-Agent"] = "DESCHART-Private-UAT/1.0"
        yield fetch


def to_csv(data, ticker, first, final):
    meta = data.get("meta")
    if not isinstance(meta, dict) or any(meta.get(field) != expected for field, expected in {
        "symbol": ticker + ".JK", "currency": "IDR", "exchangeTimezoneName": "Asia/Jakarta",
        "exchangeName": "JKT", "instrumentType": "EQUITY", "dataGranularity": "1d",
    }.items()):
        raise AcquisitionError("market_metadata_invalid")
    try:
        stamps = data["timestamp"]
        if not stamps:
            raise AcquisitionError("empty_history")
        quotes, = data["indicators"]["quote"]
        fields = [quotes[key] for key in PRICE_FIELDS]
        if (not isinstance(stamps, list) or len(stamps) > 512
                or any(type(stamp) is not int for stamp in stamps)
                or any(not isinstance(col, list) or len(col) != len(stamps) for col in fields)):
            raise ValueError
        dates = [datetime.fromtimestamp(stamp, JAKARTA).date() for stamp in stamps]
        if (any(not first <= day <= final for day in dates)
                or any(type(price) not in (int, float) for column in fields[:-1] for price in column)
                or any(type(volume) is not int for volume in fields[-1])):
            raise ValueError
    except (KeyError, TypeError, ValueError, OverflowError, OSError) as exc:
        raise AcquisitionError("invalid_snapshot") from exc

    csv_data = io.StringIO(newline="")
    writer = csv.writer(csv_data, lineterminator="\n")
    writer.writerow(("Date", "Open", "High", "Low", "Close", "Volume"))
    # Read the raw quote above. yfinance itself may turn missing volume into zero.
    writer.writerows(zip(dates, *fields, strict=True))
    return csv_data.getvalue()


def save_bundle(output, raw):
    temp = None
    try:
        with NamedTemporaryFile(dir=output.parent, prefix=".deschart-yf-", delete=False) as file:
            temp = Path(file.name)
            file.write(raw)
            file.flush()
            os.fsync(file.fileno())
        # Publish without replacing any existing private or licensed snapshot.
        os.link(temp, output)
    finally:
        if temp is not None:
            temp.unlink(missing_ok=True)


def status_report(tickers, at):
    return {
        "source": SOURCE, "started_at": at.isoformat(), "requested": list(tickers), "validated": 0, "current": 0,
        "tickers": {ticker: {"status": "not_attempted", "attempts": 0} for ticker in tickers},
    }


def acquire(tickers, output, fetch, *, now=now_wib, pause=sleep):
    tickers = tuple(normalize(ticker) for ticker in tickers)
    if (not 1 <= len(tickers) <= MAX_TICKERS or len(set(tickers)) != len(tickers)
            or FIXTURE_SYMBOLS.intersection(tickers)):
        raise ValueError("Select up to ten distinct non-fixture IDX tickers")
    started = now().astimezone(JAKARTA)
    report = status_report(tickers, started)
    calendar = SessionContext()
    expected = calendar.expected(started)
    if not calendar.covers(started.date()) or not calendar.covers(expected):
        return {**report, "status": "blocked", "reason": "calendar_unavailable"}
    first = expected
    for _ in range(HISTORY_SESSIONS - 1):
        earlier = calendar.previous(first)
        if not calendar.covers(earlier):
            break
        first = earlier
    report.update(expected_session=expected.isoformat(), requested_from=first.isoformat())
    bundle = {"source": "yahoo_csv", "currency": "IDR", "volume_unit": "shares", "timezone": "Asia/Jakarta",
              "adjustment": "split", "final_through": expected}
    symbols = {}
    fetched = []
    for ticker in tickers:
        row = report["tickers"][ticker]
        for attempt in (1, 2):
            row["attempts"] = attempt
            try:
                data, at = fetch(ticker, first, expected + timedelta(days=1))
                row["fetched_at"] = at.isoformat()
                candidate = {**bundle, "acquired_at": at, "symbols": {ticker: to_csv(data, ticker, first, expected)}}
                provider = PersonalCsvProvider(None)
                try:
                    provider.load(CsvBundle.model_validate(candidate).model_dump_json().encode())
                except ValueError as exc:
                    raise AcquisitionError("invalid_snapshot") from exc
                coverage = provider.loaded_coverage()["ticker_coverage"][ticker]
                if coverage.get("reason"):
                    raise AcquisitionError(coverage["reason"])
                last = coverage["session"]
                row.update(last_candle=last.isoformat(), candles=coverage["candles"])
                if last != expected:
                    raise AcquisitionError("stale")
                if coverage["candles"] < MIN_CANDLES:
                    raise AcquisitionError("short_history")
            except AcquisitionError as exc:
                row["status"] = str(exc)
                if exc.retry_after is not None:
                    row["retry_after"] = exc.retry_after
                if exc.halt:
                    return {**report, "status": "incomplete", "reason": str(exc)}
                if exc.retry and attempt == 1:
                    pause(BATCH_RETRY_DELAY)
                    continue
            else:
                row["status"] = "current"
                report["current"] += 1
                symbols[ticker] = candidate["symbols"][ticker]
                fetched.append(at)
            if "last_candle" in row:
                report["validated"] += 1
            break
    if len(symbols) != len(tickers):
        return {**report, "status": "incomplete"}
    raw = CsvBundle.model_validate({**bundle, "acquired_at": max(fetched), "symbols": symbols}).model_dump_json().encode()
    if len(raw) > MAX_BUNDLE:
        return {**report, "status": "incomplete", "reason": "bundle_too_large"}
    try:
        save_bundle(output, raw)
    except OSError:
        return {**report, "status": "incomplete", "reason": "private_output_unavailable"}
    return {**report, "status": "complete", "bundle_bytes": len(raw)}


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, required=True, help="New private bundle path outside the repository")
    parser.add_argument("tickers", nargs="*", help="One to ten IDX tickers. Defaults to BBCA BBRI BMRI TLKM ASII.")
    args = parser.parse_args(argv)
    try:
        tickers = tuple(normalize(ticker) for ticker in (args.tickers or PILOT))
    except ValueError as exc:
        parser.error(str(exc))
    output = args.output.resolve()
    report = status_report(tickers, now_wib())
    if not os.getenv("DESCHART_YAHOO_ACCESS_APPROVAL", "").strip():
        report.update(status="blocked", reason="provider_permission_missing")
    elif os.getenv("RENDER") == "true":
        report.update(status="blocked", reason="local_operator_only")
    elif output.is_relative_to(REPO) or output.exists() or not output.parent.is_dir():
        report.update(status="blocked", reason="private_output_required")
    else:
        try:
            with yfinance_fetcher() as fetch:
                report = acquire(tickers, output, fetch)
        except AcquisitionError as exc:
            report.update(status="blocked", reason=str(exc))
        except ValueError as exc:
            parser.error(str(exc))
    print(json.dumps(report, ensure_ascii=False, indent=2))
    return {"complete": 0, "incomplete": 1, "blocked": 2}[report["status"]]


if __name__ == "__main__":
    raise SystemExit(main())
