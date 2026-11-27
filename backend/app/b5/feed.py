"""Operator-approved contracts for normalized IDX data."""
from datetime import date, datetime, time, timedelta
from decimal import Decimal
from typing import Annotated, Literal, Self

from pydantic import AwareDatetime, Field, StringConstraints, field_validator, model_validator

from app.engines.calendar import CANDLE_FINAL_TIME, calendar_is_covered, is_trading_day
from app.market_data.models import JAKARTA, Record, normalize

Label = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=160)]


class FeedCalendar(Record):
    revision: Label
    source: Label
    starts: date
    ends: date
    closures: frozenset[date] = Field(default_factory=frozenset, max_length=366)
    final_not_before: time = CANDLE_FINAL_TIME

    @model_validator(mode="after")
    def verify_range(self) -> Self:
        if (self.ends < self.starts or (self.ends - self.starts).days > 730
                or not calendar_is_covered(self.starts) or not calendar_is_covered(self.ends)
                or self.final_not_before.tzinfo is not None or self.final_not_before < CANDLE_FINAL_TIME
                or any(not self.covers(day) for day in self.closures)):
            raise ValueError("Invalid IDX calendar coverage")
        return self

    def covers(self, day: date) -> bool:
        return self.starts <= day <= self.ends

    def is_session(self, day: date) -> bool:
        return self.covers(day) and is_trading_day(day) and day not in self.closures

    def previous(self, day: date, *, include_self: bool = False) -> date | None:
        if not include_self:
            day -= timedelta(days=1)
        while self.covers(day):
            if self.is_session(day):
                return day
            day -= timedelta(days=1)
        return None

    def next(self, day: date) -> date | None:
        day += timedelta(days=1)
        while self.covers(day):
            if self.is_session(day):
                return day
            day += timedelta(days=1)
        return None

    def expected(self, at: datetime) -> date | None:
        local = at.astimezone(JAKARTA)
        if not self.covers(local.date()):
            return None
        return self.previous(local.date(), include_self=local.time() >= self.final_not_before)


class FeedContract(Record):
    dataset: Label
    approval_ref: Label
    usage: frozenset[Literal["display", "storage", "derived"]]
    requests_per_minute: int = Field(ge=1, le=600, strict=True)
    requests_per_day: int = Field(ge=1, le=100_000, strict=True)
    calendar: FeedCalendar
    corporate_actions: bool = False
    scan_symbols: tuple[str, ...] | None = Field(default=None, min_length=1, max_length=2000)

    @field_validator("usage")
    @classmethod
    def redistribution(cls, rights):
        if rights != {"display", "storage", "derived"}:
            raise ValueError("Display, storage and derived data permission required")
        return rights


class FeedAudit(Record):
    dataset: Label
    universe_revision: Label
    calendar_revision: Label
    volume_unit: Literal["shares"]
    currency: Literal["IDR"] | None = None
    turnover_unit: Literal["IDR"]
    segment: Literal["regular"]
    adjustment_revision: Label
    adjustment_method: Label | None = None


class Suspension(Record):
    status: Literal["suspended"]
    ticker: str
    session: date
    dataset: Label
    universe_revision: Label
    calendar_revision: Label
    published_at: AwareDatetime


class CorporateAction(Record):
    id: Label
    ticker: str
    kind: Literal["split", "reverse_split", "dividend", "rights_issue", "symbol_change", "suspension", "other"]
    status: Literal["confirmed", "cancelled"]
    announced_at: AwareDatetime
    effective_date: date
    source_ref: Label
    cash_idr_per_share: Decimal | None = Field(default=None, gt=0)
    ratio_from: int | None = Field(default=None, gt=0, strict=True)
    ratio_to: int | None = Field(default=None, gt=0, strict=True)
    new_ticker: str | None = None

    @field_validator("ticker", "new_ticker")
    @classmethod
    def normalized(cls, value):
        if value is not None and normalize(value) != value:
            raise ValueError("Expected normalized IDX ticker")
        return value

    @model_validator(mode="after")
    def verify_terms(self) -> Self:
        if self.status == "confirmed":
            if self.kind in ("split", "reverse_split", "rights_issue") and not (self.ratio_from and self.ratio_to):
                raise ValueError("Corporate action ratio is required")
            if self.kind == "split" and self.ratio_from >= self.ratio_to:
                raise ValueError("Invalid split ratio")
            if self.kind == "reverse_split" and self.ratio_from <= self.ratio_to:
                raise ValueError("Invalid reverse split ratio")
            if self.kind == "symbol_change" and (not self.new_ticker or self.new_ticker == self.ticker):
                raise ValueError("New symbol is required")
        return self


class CorporateActions(Record):
    source: Label
    dataset: Label
    universe_revision: Label
    revision: Label
    published_at: AwareDatetime
    events: tuple[CorporateAction, ...] = Field(max_length=2000)

    @model_validator(mode="after")
    def verify_publication(self) -> Self:
        if (len({event.id for event in self.events}) != len(self.events)
                or any(event.announced_at > self.published_at for event in self.events)):
            raise ValueError("Invalid corporate action publication")
        return self
