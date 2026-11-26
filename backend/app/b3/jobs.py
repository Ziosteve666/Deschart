"""Coordinate a small batch on one web worker, with durable recovery."""
import logging
from collections import Counter
from datetime import date, datetime, timezone
from zoneinfo import ZoneInfo

from app.engines.calendar import calendar_is_covered, expected_last_candle_date, previous_trading_day
from .analysis import Analysis, reason_text
from .market import FixtureProvider, Provider, ProviderFailure
from .store import PostgresStore

JAKARTA = ZoneInfo("Asia/Jakarta")
RULES = "b3.1"
LOG = logging.getLogger(__name__)

JOB_LABELS = {
    "queued": "Dalam antrean", "running": "Sedang dipindai", "complete": "Selesai",
    "partial": "Selesai sebagian", "incomplete": "Data sesi belum lengkap", "failed": "Pemindaian gagal",
}
OUTCOME_LABELS = {
    "success": "Berhasil", "failed": "Gagal", "skipped": "Dilewati", "unavailable": "Data belum tersedia",
}


def recent_sessions(at: datetime, count: int = 3) -> list[date]:
    local = at.astimezone(JAKARTA)
    if not calendar_is_covered(local.date()):
        return []
    session = expected_last_candle_date(local)
    days = []
    for _ in range(count):
        if not calendar_is_covered(session):
            break
        days.append(session)
        session = previous_trading_day(session)
    return days


def job_view(job: dict, outcomes: tuple | list[dict] = ()) -> dict:
    visible = list(outcomes)
    if job["status"] in ("queued", "running"):
        visible = [row for row in outcomes if row["status"] in ("success", "skipped")
                   or row["attempt"] == job["attempt"]]
    settings = job.get("settings", {})
    rsi = settings.get("rsi", {})
    return {
        "rsi_period": rsi.get("period"), "rsi_owner_revision": settings.get("rsi_owner_revision"),
        "id": job["id"], "kind": job["kind"], "session": job["session"], "status": job["status"],
        "label": JOB_LABELS[job["status"]], "attempt": job["attempt"], "limit": len(job["symbols"]),
        "universe_count": len(job["universe"]["symbols"]) + len(job["universe"]["unavailable"]),
        "universe_revision": job["universe"]["revision"], "created_at": job["created_at"],
        "finished_at": job["finished_at"], "published_at": job["published_at"],
        "counts": {key: sum(row["status"] == key for row in visible) for key in OUTCOME_LABELS},
        "outcomes": [{"ticker": row["ticker"], "label": OUTCOME_LABELS[row["status"]],
                      "analysis_id": row["analysis_id"], "notice": reason_text(row["reason"]) if row["reason"] else None} for row in visible],
    }


class Coordinator:
    def __init__(self, provider: Provider, store: PostgresStore, limit: int, *, eod_enabled=False, owner_settings=False):
        self.provider = provider
        self.store = store
        self.limit = limit
        self.eod_enabled = eod_enabled
        self.owner_settings = owner_settings

    def now(self):
        return self.provider.clock if isinstance(self.provider, FixtureProvider) else datetime.now(timezone.utc)

    @property
    def scope(self):
        universe = self.provider.universe
        return f"{universe.mode}:{universe.source}"

    def analysis(self):
        if not self.owner_settings:
            return Analysis()
        current = self.store.current_rsi_settings()
        if current is None:
            raise RuntimeError("Initial RSI revision is required")
        return Analysis({"rsi": {"period": current["period"]}, "stochastic": {}, "planner": {},
                         "rsi_owner_revision": current["version"]})

    def enqueue(self, kind: str, session: date, retry=None, *, scope=None):
        universe = self.provider.universe
        return self.store.enqueue(scope or self.scope, kind, session, universe,
                                  (*universe.symbols, *universe.unavailable)[:self.limit],
                                  None if retry else self.analysis().config, RULES,
                                  retry=retry, eod_enabled=self.eod_enabled)

    def work(self, scope: str, *, startup=False):
        try:
            with self.store.worker() as worker:
                if worker is not None:
                    if startup:
                        self.store.retire_other_source(worker, scope, eod_enabled=self.eod_enabled)
                    self._run(worker, scope)
        except Exception as exc:
            # Job rows and completed outcomes survive. A future trigger can resume.
            # Avoid logging exception arguments from connection strings.
            LOG.error("DESCHART scan interrupted; durable progress retained (%s)", type(exc).__name__)

    def _run(self, worker, scope):
        job = self.store.pending(worker, scope, eod_enabled=self.eod_enabled)
        if not job:
            return
        if (job["rules"] != RULES or job["universe"]["revision"] != self.provider.universe.revision
                or job["session"] not in recent_sessions(self.now())):
            self.store.finish(worker, job["id"], "failed", False)
            return
        analysis = Analysis(job["settings"])
        outcomes = self.store.processed(worker, job["id"])
        for ticker in job["symbols"]:
            previous = outcomes.get(ticker)
            if previous and (previous["status"] in ("success", "skipped") or previous["attempt"] == job["attempt"]):
                continue
            data = view = None
            reason = None
            at = self.now()
            try:
                data = self.provider.history(ticker)
                at = self.now()
                if data.snapshot.ticker != ticker or data.snapshot.source != job["universe"]["source"]:
                    raise ProviderFailure("invalid_snapshot")
                bars = data.snapshot.candles
                tail = bars[-1]
                if tail.finality == "final":
                    finalized = tail.date
                elif job["kind"] == "manual" and tail.finality == "provisional" and len(bars) > 1:
                    finalized = bars[-2].date
                else:
                    finalized = None
                if finalized != job["session"]:
                    raise ProviderFailure("session_incomplete")
                view = analysis.run(data, at)
                status = view["status"]
                for contract in (view["contracts"]["stochastic"], view["contracts"]["rsi"]):
                    if contract["reasons"]:
                        reason = contract["reasons"][0]
                        break
            except ProviderFailure as exc:
                reason = str(exc)
                status = "failed" if reason == "invalid_snapshot" else "unavailable"
            except ValueError:
                status, reason = "failed", "invalid_snapshot"
            self.store.save(worker, job, ticker, status, reason, view, data)
            outcomes[ticker] = {"status": status, "attempt": job["attempt"]}
        counts = Counter(row["status"] for row in outcomes.values())
        if counts["failed"] or counts["unavailable"]:
            if counts["success"] or counts["skipped"]:
                status = "partial"
            else:
                status = "failed" if counts["failed"] else "incomplete"
        else:
            status = "complete"
        self.store.finish(worker, job["id"], status, status in ("complete", "partial"))
        LOG.info("DESCHART scan %s session=%s status=%s success=%d failed=%d skipped=%d unavailable=%d",
                 job["kind"], job["session"], status, counts["success"], counts["failed"],
                 counts["skipped"], counts["unavailable"])
