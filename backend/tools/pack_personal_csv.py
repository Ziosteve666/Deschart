"""Validate source metadata and write one private, atomic CSV bundle."""
import argparse
import os
from pathlib import Path
from tempfile import NamedTemporaryFile

from app.b3.market import MAX_RESPONSE, ProviderFailure
from app.b6.csv_source import CsvBundle, MAX_BUNDLE, MAX_SYMBOLS, PersonalCsvProvider
from app.market_data.models import normalize


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", choices=("yahoo_csv", "authorized_csv"), required=True)
    parser.add_argument("--adjustment", choices=("split", "raw"), required=True)
    parser.add_argument("--acquired-at", required=True, help="Time of download with its UTC offset")
    parser.add_argument("--final-through", required=True, help="Last independently checked final IDX session")
    parser.add_argument("--currency", choices=("IDR",), required=True)
    parser.add_argument("--volume-unit", choices=("shares",), required=True)
    parser.add_argument("--timezone", choices=("Asia/Jakarta",), required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("files", metavar="TICKER=CSV", nargs="+")
    args = parser.parse_args()
    temp = None
    try:
        if len(args.files) > MAX_SYMBOLS:
            raise ValueError
        symbols = {}
        for entry in args.files:
            ticker, path = entry.split("=", 1)
            ticker = normalize(ticker)
            if ticker in symbols:
                raise ValueError
            with Path(path).open("rb") as file:
                raw = file.read(MAX_RESPONSE + 1)
            if len(raw) > MAX_RESPONSE:
                raise ValueError
            symbols[ticker] = raw.decode("utf-8-sig")
        bundle = CsvBundle.model_validate({
            "source": args.source, "adjustment": args.adjustment, "acquired_at": args.acquired_at,
            "final_through": args.final_through, "currency": args.currency,
            "volume_unit": args.volume_unit, "timezone": args.timezone, "symbols": symbols,
        })
        packed = bundle.model_dump_json().encode()
        if len(packed) > MAX_BUNDLE:
            raise ValueError
        with NamedTemporaryFile(dir=args.output.parent, delete=False) as file:
            temp = Path(file.name)
            file.write(packed)
        provider = PersonalCsvProvider(temp)
        for ticker in symbols:
            try:
                provider.history(ticker)
            except ProviderFailure as exc:
                parser.error(f"Invalid history for {ticker} ({exc})")
        os.replace(temp, args.output)
        print(f"Validated private bundle for {len(symbols)} tickers through {bundle.final_through}")
    except (ValueError, OSError):
        parser.error("Invalid source metadata, duplicate ticker, unreadable file, or bundle exceeds the size limit")
    finally:
        if temp is not None:
            temp.unlink(missing_ok=True)


if __name__ == "__main__":
    main()
