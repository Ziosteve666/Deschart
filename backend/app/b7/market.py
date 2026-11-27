"""Durable, single-owner CSV import using the original B6 parser."""
from time import monotonic

from fastapi import HTTPException

from app.b3.market import ProviderFailure
from app.b6.csv_source import PersonalCsvProvider
from .database import audit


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
    with ops.connection() as conn:
        ops.require_admin(conn, actor)
        conn.execute(
            """insert into csv_bundles (user_id,revision,bundle) values (%s,%s,%s)
               on conflict (user_id) do update set revision=excluded.revision,bundle=excluded.bundle,imported_at=now()
               where csv_bundles.revision is distinct from excluded.revision""",
            (actor, universe.revision, raw),
        )
        audit(conn, actor, "data.csv_imported", universe.revision, after={
            "source": universe.source, "acquired_at": universe.updated_at, "count": len(universe.symbols),
        })
    provider.invalidate()
    return {"revision": universe.revision, "source": universe.source, "updated_at": universe.updated_at, **stats}
