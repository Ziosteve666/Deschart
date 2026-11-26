"""Immutable daily bars. Dates refer to the IDX session in Asia/Jakarta."""
import hashlib
import re
from datetime import date, datetime, timedelta
from typing import Literal, Self
from zoneinfo import ZoneInfo

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, field_validator, model_validator

JAKARTA = ZoneInfo("Asia/Jakarta")


def normalize(ticker: str) -> str:
    symbol = ticker.strip().upper().removesuffix(".JK")
    if not re.fullmatch(r"[A-Z0-9]{2,6}", symbol):
        raise ValueError("Invalid IDX ticker")
    return symbol


class Record(BaseModel):
    model_config = ConfigDict(frozen=True, extra="forbid", allow_inf_nan=False)


class Candle(Record):
    date: date
    open: float = Field(gt=0)
    high: float = Field(gt=0)
    low: float = Field(gt=0)
    close: float = Field(gt=0)
    volume: int = Field(ge=0, strict=True)
    finality: Literal["final", "provisional", "unknown"] = "unknown"

    @model_validator(mode="after")
    def price_range(self) -> Self:
        if not self.low <= min(self.open, self.close) <= max(self.open, self.close) <= self.high:
            raise ValueError("Prices outside daily range")
        return self


class Snapshot(Record):
    market: Literal["IDX"] = "IDX"
    timezone: Literal["Asia/Jakarta"] = "Asia/Jakarta"
    ticker: str
    source: str = Field(min_length=1, max_length=100)
    as_of: AwareDatetime
    adjustment: Literal["unknown", "raw", "split", "total_return"] = "unknown"
    candles: tuple[Candle, ...] = Field(min_length=1, max_length=512)

    _symbol = field_validator("ticker")(normalize)

    @model_validator(mode="after")
    def chronological(self) -> Self:
        dates = [bar.date for bar in self.candles]
        if dates != sorted(set(dates)):
            raise ValueError("Duplicate or out-of-order session")
        if dates[-1] > self.as_of.astimezone(JAKARTA).date():
            raise ValueError("Session after acquisition")
        return self

    @property
    def snapshot_id(self) -> str:
        return hashlib.sha256(self.model_dump_json().encode()).hexdigest()

    def quality(self, now: datetime, min_bars: int, max_age: timedelta) -> list[str]:
        issues = []
        if self.as_of > now:
            issues.append("future_acquisition")
        if (now - self.as_of > max_age or
                now.astimezone(JAKARTA).date() - self.candles[-1].date > max_age):
            issues.append("stale")
        if len(self.candles) < min_bars:
            issues.append("insufficient_history")
        if any(bar.finality != "final" for bar in self.candles):
            issues.append("unconfirmed_bars")
        return issues
