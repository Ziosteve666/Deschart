"""Validate a previously authorized Zio-format archive for private B7 use."""
import argparse
import csv
import gzip
import io
import json
from datetime import date, datetime
from pathlib import Path
from zlib import error as CompressionError

from app.b3.market import FIXTURE_SYMBOLS
from app.b6.csv_source import CsvBundle, PersonalCsvProvider
from app.engines.b2.common import SessionContext
from app.market_data.models import JAKARTA, normalize
from tools.fetch_yahoo_private import HISTORY_SESSIONS, MAX_TICKERS, PILOT, REPO, save_bundle

COLUMNS = ("Date", "Open", "High", "Low", "Close", "Volume")
MAX_ARCHIVE_BYTES = 64 * 1024 * 1024
MAX_LINE_BYTES = 1024


class ArchiveError(ValueError):
    pass


def archive_lines(file):
    total = 0
    while line := file.readline(MAX_LINE_BYTES + 1):
        total += len(line)
        if total > MAX_ARCHIVE_BYTES or len(line) > MAX_LINE_BYTES:
            raise ArchiveError("archive_too_large")
        yield line.decode("utf-8")


def read_history(archive, tickers, first, declared, source):
    histories = {ticker: [] for ticker in tickers}
    last = None
    try:
        if archive.stat().st_size > MAX_ARCHIVE_BYTES:
            raise ArchiveError("archive_too_large")
        with gzip.open(archive, "rb") as file:
            rows = csv.DictReader(archive_lines(file), strict=True)
            if tuple(rows.fieldnames or ()) != ("Ticker", *COLUMNS):
                raise ArchiveError("archive_columns_invalid")
            for row in rows:
                if None in row or None in row.values():
                    raise ArchiveError("archive_row_invalid")
                day = date.fromisoformat(row["Date"])
                if day > declared:
                    raise ArchiveError("archive_session_mismatch")
                last = max(last, day) if last else day
                ticker = normalize(row["Ticker"])
                if ticker not in histories or day < first:
                    continue
                if source == "yahoo_csv" and int(row["Volume"]) == 0:
                    raise ArchiveError(f"{ticker}: ambiguous_volume")
                if len(histories[ticker]) >= HISTORY_SESSIONS:
                    raise ArchiveError(f"{ticker}: archive_row_limit")
                histories[ticker].append((day.isoformat(), *(row[column] for column in COLUMNS[1:])))
    except ArchiveError:
        raise
    except (csv.Error, OSError, EOFError, ValueError, CompressionError) as exc:
        raise ArchiveError("archive_unreadable_or_invalid") from exc
    if last != declared:
        raise ArchiveError("archive_session_mismatch")
    return histories


def import_archive(archive, metadata, output, tickers, *, at, source="yahoo_csv"):
    tickers = tuple(normalize(ticker) for ticker in tickers)
    if (not 1 <= len(tickers) <= MAX_TICKERS or len(set(tickers)) != len(tickers)
            or FIXTURE_SYMBOLS.intersection(tickers)):
        raise ArchiveError("invalid_tickers")
    output = output.resolve()
    if output.is_relative_to(REPO) or output.exists() or not output.parent.is_dir():
        raise ArchiveError("private_output_required")
    try:
        with metadata.open("rb") as file:
            raw = file.read(16_385)
        if len(raw) > 16_384:
            raise ValueError
        meta = json.loads(raw)
        if meta["version"] != 2 or source not in ("yahoo_csv", "authorized_csv"):
            raise ValueError
        updated = datetime.fromisoformat(meta["updated_at_wib"])
        updated_wib = updated.replace(tzinfo=JAKARTA) if updated.tzinfo is None else updated.astimezone(JAKARTA)
        declared = date.fromisoformat(meta["last_candle_date"])
    except (KeyError, OSError, TypeError, ValueError) as exc:
        raise ArchiveError("archive_metadata_invalid") from exc

    sessions = SessionContext()
    if at.utcoffset() is None or updated_wib > at:
        raise ArchiveError("archive_metadata_invalid")
    local = at.astimezone(JAKARTA)
    expected = sessions.expected(local)
    if not all(sessions.covers(day) for day in (local.date(), expected, updated_wib.date(), declared)):
        raise ArchiveError("calendar_unavailable")
    if not sessions.is_session(declared) or declared > sessions.expected(updated_wib):
        raise ArchiveError("archive_finality_invalid")
    first = declared
    for _ in range(HISTORY_SESSIONS - 1):
        previous = sessions.previous(first)
        if not sessions.covers(previous):
            break
        first = previous
    histories = read_history(archive, tickers, first, declared, source)
    symbols = {}
    for ticker, rows in histories.items():
        if not rows:
            raise ArchiveError(f"{ticker}: archive_ticker_unavailable")
        output_csv = io.StringIO(newline="")
        writer = csv.writer(output_csv, lineterminator="\n")
        writer.writerow(COLUMNS)
        writer.writerows(rows)
        symbols[ticker] = output_csv.getvalue()

    provider = PersonalCsvProvider(None)
    try:
        raw = CsvBundle.model_validate({
            "source": source, "adjustment": "split" if source == "yahoo_csv" else "raw", "acquired_at": updated_wib,
            "final_through": max(row[0] for rows in histories.values() for row in rows),
            "currency": "IDR", "volume_unit": "shares", "timezone": "Asia/Jakarta", "symbols": symbols,
        }).model_dump_json().encode()
        provider.load(raw)
    except ValueError as exc:
        raise ArchiveError("archive_bundle_invalid") from exc
    coverage = provider.loaded_coverage()
    results = {}
    for ticker, result in coverage["ticker_coverage"].items():
        if result.get("reason"):
            raise ArchiveError(f"{ticker}: {result['reason']}")
        session = result["session"]
        results[ticker] = {"last_candle": session.isoformat(), "candles": result["candles"],
                           "status": "current" if session == expected else "historical"}
    try:
        save_bundle(output, raw)
    except OSError as exc:
        raise ArchiveError("private_output_unavailable") from exc
    return {
        "source": source, "archive_updated_at": updated_wib.isoformat(), "evaluated_at": local.isoformat(),
        "archive_last_candle": declared.isoformat(), "last_candle": coverage["final_through"].isoformat(),
        "expected_session": expected.isoformat(), "validated": len(results), "tickers": results,
        "status": "current" if all(row["status"] == "current" for row in results.values()) else "historical",
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--archive", type=Path, required=True)
    parser.add_argument("--metadata", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True, help="New file outside the repository")
    parser.add_argument("--source", choices=("yahoo_csv", "authorized_csv"), default="yahoo_csv")
    parser.add_argument("--confirm-private-use", action="store_true", required=True,
                        help="Confirm rights to obtain and use this archive for private research")
    parser.add_argument("tickers", nargs="*", default=PILOT)
    args = parser.parse_args()
    try:
        receipt = import_archive(args.archive, args.metadata, args.output, args.tickers, source=args.source,
                                 at=datetime.now(JAKARTA))
    except ValueError as exc:
        parser.error(str(exc))
    print(json.dumps(receipt, indent=2))


if __name__ == "__main__":
    main()
