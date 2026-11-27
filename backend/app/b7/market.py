"""Durable, single-owner CSV import using the original B6 parser."""
from datetime import date, datetime
from time import monotonic

from fastapi import HTTPException

from app.b3.market import ProviderFailure
from app.b6.csv_source import PersonalCsvProvider
from .database import audit

CSV_IMPORT_LOCK = 23_870_433


class ImportedCsvProvider(PersonalCsvProvider):
    def __init__(self, path, operations):
        super().__init__(path)
        self.operations = operations
        self._checked_at = float("-inf")
        self._db_revision = None

    def _refresh(self):
        now = monotonic()
        try:
            if now - self._checked_at >= 2:
                with self.operations.connection() as conn:
                    row = conn.execute(
                        "select revision,bundle from csv_bundles where user_id=%s and revision is distinct from %s",
                        (self.operations.owner_id, self._db_revision),
                    ).fetchone()
                if row:
                    self.load(row["bundle"])
                    self._db_revision = row["revision"]
                self._checked_at = now
            if self._db_revision is None:
                super()._refresh()
        except (HTTPException, ValueError) as exc:
            raise ProviderFailure("universe_unavailable") from exc

    def invalidate(self):
        with self._lock:
            self._checked_at = float("-inf")


class UploadedBundle(PersonalCsvProvider):
    def __init__(self, raw):
        super().__init__(None)
        self.load(raw)

    def _refresh(self):
        pass


def import_bundle(provider, raw, actor, limit):
    ops = provider.operations
    if actor != ops.owner_id:
        raise HTTPException(403, "Impor CSV hanya tersedia untuk pemilik terverifikasi.")
    try:
        uploaded = UploadedBundle(raw)
        universe = uploaded.universe
    except ValueError:
        raise HTTPException(422, "Metadata CSV tidak valid. Periksa format, sumber, kode saham, dan sesi akhir.") from None
    if len(universe.symbols) > limit:
        raise HTTPException(422, f"Jumlah ticker melebihi batas pemindaian {limit}.")
    stats = uploaded.coverage()
    for ticker, row in stats["ticker_coverage"].items():
        if row.get("reason"):
            raise HTTPException(422, f"{ticker}: riwayat CSV tidak valid atau ada sesi BEI yang hilang.")
    if max(row["session"] for row in stats["ticker_coverage"].values()) != stats["final_through"]:
        raise HTTPException(422, "Belum ada ticker yang mencapai sesi akhir yang dinyatakan.")
    result = {"revision": universe.revision, "source": universe.source, "updated_at": universe.updated_at, **stats}
    with ops.connection() as conn:
        ops.require_admin(conn, actor)
        # Serialize even the first upload, before an owner row exists.
        conn.execute("select pg_advisory_xact_lock(%s)", (CSV_IMPORT_LOCK,))
        previous = conn.execute(
            """select revision, metadata->>'final_through' as final_through, metadata->>'acquired_at' as acquired_at
               from (select revision, convert_from(bundle, 'UTF8')::jsonb as metadata
                     from csv_bundles where user_id=%s) saved""", (actor,),
        ).fetchone()
        if previous and previous["revision"] == universe.revision:
            return result
        if previous and (stats["final_through"] < date.fromisoformat(previous["final_through"])
                         or universe.updated_at <= datetime.fromisoformat(previous["acquired_at"])):
            raise HTTPException(409, "CSV lebih lama atau tidak lebih baru dari data privat yang tersimpan.")
        conn.execute(
            """insert into csv_bundles (user_id,revision,bundle) values (%s,%s,%s)
               on conflict (user_id) do update set revision=excluded.revision,bundle=excluded.bundle,imported_at=now()""",
            (actor, universe.revision, raw),
        )
        audit(conn, actor, "data.csv_imported", universe.revision, after={
            "source": universe.source, "acquired_at": universe.updated_at, "count": len(universe.symbols),
        })
    provider.invalidate()
    return result
