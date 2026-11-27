"""Read a complete licensed publication from local durable storage."""
import json
import sqlite3
from contextlib import closing, contextmanager
from datetime import date, datetime
from pathlib import Path

from pydantic import AwareDatetime

from app.b3.market import FIXTURE_SYMBOLS, FixtureProvider, MarketData, ProviderFailure, Universe
from app.b5.feed import CorporateActions
from app.market_data.models import Record, normalize

MAX_SYMBOLS = 2000
MAX_PAGE = 50
FORMAT = 1


class Coverage(Record):
    release: str
    session: date
    published_at: AwareDatetime
    validated: int
    suspended: int
    unavailable: int
    missing_turnover: int
    short_history: int


class Release(Record):
    universe: Universe
    coverage: Coverage
    settings: dict
    analysis_version: str
    data_revision: str

    def freshness(self, at: datetime) -> str:
        expected = self.universe.feed.calendar.expected(at)
        if expected is None:
            return "calendar_unavailable"
        return "current" if expected == self.coverage.session and self.coverage.published_at <= at else "stale"


def licensed_universe(universe: Universe, approval: str) -> bool:
    return bool(
        universe.feed and universe.feed.approval_ref == approval
        and universe.source != FixtureProvider.universe.source
        and not FIXTURE_SYMBOLS.intersection((*universe.symbols, *universe.unavailable))
        and len(universe.symbols) + len(universe.unavailable) <= MAX_SYMBOLS
    )


class PublishedEodProvider:
    def __init__(self, path: Path, approval: str):
        self.path = path
        self.approval = approval

    @contextmanager
    def _reader(self):
        # Writers never modify this SQLite inode. Replacement swaps the entire
        # publication, and an open reader keeps a consistent old generation.
        try:
            with closing(sqlite3.connect(self.path.absolute().as_uri() + "?mode=ro&immutable=1", uri=True)) as db:
                if db.execute("pragma user_version").fetchone()[0] != FORMAT:
                    raise ProviderFailure("universe_unavailable")
                row = db.execute("select metadata from release").fetchone()
                if not row:
                    raise ProviderFailure("universe_unavailable")
                release = Release.model_validate_json(row[0])
                if not licensed_universe(release.universe, self.approval):
                    raise ProviderFailure("universe_unavailable")
                yield db, release
        except (sqlite3.Error, OSError, ValueError) as exc:
            raise ProviderFailure("universe_unavailable") from exc

    def release(self) -> Release:
        with self._reader() as (_, release):
            return release

    @property
    def universe(self) -> Universe:
        return self.release().universe

    def history(self, ticker: str, *, session: date | None = None,
                expected_universe: Universe | None = None) -> MarketData:
        symbol = normalize(ticker)
        with self._reader() as (db, release):
            if expected_universe is not None and expected_universe != release.universe:
                raise ProviderFailure("release_changed")
            if session is not None and session != release.coverage.session:
                raise ProviderFailure("session_incomplete")
            if symbol in release.universe.unavailable:
                raise ProviderFailure("coverage_unavailable")
            if symbol not in release.universe.symbols:
                raise ProviderFailure("unsupported")
            row = db.execute("select envelope, reason from stocks where ticker=?", (symbol,)).fetchone()
            if not row:
                raise ProviderFailure("missing_snapshot")
            if row[0] is None:
                raise ProviderFailure(row[1])
            return MarketData.model_validate_json(row[0])

    def corporate_actions(self) -> CorporateActions:
        with self._reader() as (db, _):
            row = db.execute("select actions from release").fetchone()
            if row[0] is None:
                raise ProviderFailure("corporate_actions_unavailable")
            return CorporateActions.model_validate_json(row[0])

    def page(self, *, offset: int, limit: int, ticker: str, expected_release: str | None, at: datetime,
             indicator: str = "stochastic", group: str | None = None):
        if not 0 <= offset <= MAX_SYMBOLS or not 1 <= limit <= MAX_PAGE:
            raise ValueError("Invalid EOD page")
        with self._reader() as (db, release):
            if expected_release is not None and release.coverage.release != expected_release:
                raise ProviderFailure("release_changed")
            if release.freshness(at) != "current":
                return release, [], False
            rows = db.execute(
                """select screener from stocks where instr(ticker, ?) > 0
                   and (? is null or json_array_length(screener, ?) > 0)
                   order by ticker limit ? offset ?""",
                (ticker, group, f"$.{indicator}.{group}", limit + 1, offset),
            )
            items = rows.fetchall()
            return release, [json.loads(row[0]) for row in items[:limit]], len(items) > limit
