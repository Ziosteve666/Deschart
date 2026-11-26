"""One immutable JSON snapshot per ticker. Files are supplied by the operator."""
import os
from dataclasses import dataclass
from pathlib import Path
from typing import Protocol

from pydantic import ValidationError
from .models import Snapshot, normalize

DATA = Path(__file__).with_name("data")
UNIVERSE_REVISION = "9d7ae84c94d1b47e5251eb0beefdd44c1e17b542"


class ProviderError(Exception):
    pass


class Unavailable(ProviderError):
    pass


class InvalidSnapshot(ProviderError):
    pass


class HistoryProvider(Protocol):
    def history(self, ticker: str) -> Snapshot: ...


@dataclass(frozen=True)
class FileProvider:
    directory: Path

    def history(self, ticker: str) -> Snapshot:
        symbol = normalize(ticker)
        try:
            with (self.directory / f"{symbol}.json").open("rb") as stream:
                raw = stream.read(512_001)
        except OSError as exc:
            raise Unavailable("Snapshot unavailable") from exc
        if len(raw) > 512_000:
            raise InvalidSnapshot("Snapshot exceeds size limit")
        try:
            result = Snapshot.model_validate_json(raw)
        except ValidationError as exc:
            raise InvalidSnapshot("Invalid snapshot") from exc
        if result.ticker != symbol:
            raise InvalidSnapshot("Ticker mismatch")
        return result


def configured_provider() -> FileProvider | None:
    name = os.getenv("DESCHART_PROVIDER", "disabled")
    if name == "disabled":
        return None
    if name == "file" and os.getenv("DESCHART_HISTORY_DIR"):
        return FileProvider(Path(os.environ["DESCHART_HISTORY_DIR"]))
    raise ValueError("Invalid DESCHART_PROVIDER or missing DESCHART_HISTORY_DIR")


def universe() -> tuple[str, ...]:
    header, *lines = (DATA / "idx.txt").read_text().splitlines()
    if header.strip() != "Kode":
        raise ValueError("Unexpected ticker file header")
    symbols = tuple(normalize(line) for line in lines if line.strip())
    if not symbols or len(set(symbols)) != len(symbols):
        raise ValueError("Empty or duplicate universe")
    return symbols
