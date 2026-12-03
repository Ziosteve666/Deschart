"""Package a private, pinned IDX archive for the Render Free build and runtime."""

import argparse
import hashlib
import os
import shutil
import signal
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory

from app.idx.store import ARCHIVE, connect, verify_schema
from app.market_data.provider import universe
from tools.idx_market import ARCHIVE_REV, Archive, ingest

SOURCE = "https://github.com/Pholenk/IDX-Dataset.git"
REFERENCE = Path(__file__).resolve().parents[1] / ".render-idx"
DATABASE = "market.sqlite"
CHECKSUM = "market.sqlite.sha256"


def digest(path):
    with path.open("rb") as file:
        return hashlib.file_digest(file, "sha256").hexdigest()


def fetch_archive(checkout):
    def git(*args):
        subprocess.run(["git", "-C", checkout, *args], check=True, timeout=180)

    git("init", "--quiet")
    git("remote", "add", "origin", SOURCE)
    git("fetch", "--no-tags", "--depth=1", "--filter=blob:none", "origin", ARCHIVE_REV)
    git("sparse-checkout", "set", "--cone", "dataset/stocks/csv")
    git("checkout", "--quiet", "--detach", "FETCH_HEAD")


def verify_archive(db):
    verify_schema(db)
    release = db.execute(
        """select d.identity,i.id,i.source,i.revision,i.state from dataset d
           join imports i on i.id=d.active where d.id=1"""
    ).fetchone()
    if not release or (release[0], *release[2:]) != (
        "historical:pholenk", ARCHIVE, ARCHIVE_REV, "published",
    ):
        raise ValueError("A published, pinned Pholenk IDX archive is required")
    rows = db.execute(
        "select ticker,bars,last_session from coverage where import_id=? order by ticker", (release[1],),
    ).fetchall()
    if [row[0] for row in rows] != sorted(universe()) or (
        len(rows),
        sum(row[1] > 0 for row in rows),
        sum(row[1] for row in rows),
        max((row[2] for row in rows if row[2]), default=None),
    ) != (921, 770, 59071, "2026-05-29"):
        raise ValueError("Historical IDX coverage does not match the validated release")
    if (
        db.execute("select 1 from scans limit 1").fetchone()
        or db.execute("pragma integrity_check").fetchone()[0] != "ok"
        or db.execute("pragma foreign_key_check").fetchone()
    ):
        raise ValueError("The reference snapshot must be pristine and pass SQLite integrity checks")


def build(reference, checkout=None):
    reference.mkdir(mode=0o700, parents=True, exist_ok=True)
    with TemporaryDirectory(dir=reference) as directory:
        work = Path(directory)
        snapshot = work / DATABASE
        if checkout is None:
            with TemporaryDirectory(prefix="deschart-idx-source-") as source:
                fetch_archive(source)
                ingest(snapshot, Archive(source))
        else:
            ingest(snapshot, Archive(checkout))
        with connect(snapshot) as db:
            verify_archive(db)
            # Seal a self-contained file. The writable copy opens in WAL mode.
            if db.execute("pragma journal_mode=delete").fetchone()[0] != "delete":
                raise ValueError("Could not seal the IDX snapshot")
        checksum = work / CHECKSUM
        sha = digest(snapshot)
        checksum.write_text(sha + "\n", encoding="ascii")
        for artifact in (snapshot, checksum):
            artifact.chmod(0o400)
            artifact.replace(reference / artifact.name)
        print(f"IDX historical snapshot: 921 tickers / 770 valid / 59071 candles / 2026-05-29; SHA-256 {sha}")


def restore(reference, work):
    expected = (reference / CHECKSUM).read_text(encoding="ascii").strip()
    working = work / DATABASE
    shutil.copyfile(reference / DATABASE, working)
    if digest(working) != expected:
        working.unlink()
        raise ValueError("Historical IDX snapshot SHA-256 mismatch")
    with connect(working) as db:
        verify_schema(db)
        if db.execute("pragma journal_mode=wal").fetchone()[0] != "wal":
            raise ValueError("Could not enable WAL for the IDX working database")
    return working


def serve():
    if os.environ.get("DESCHART_B4_ENABLED") != "1" or os.environ.get("DESCHART_IDX_DATABASE"):
        raise ValueError("Snapshot mode requires B4 and its own temporary IDX database")
    import uvicorn

    # Let the temporary directory unwind when Uvicorn replays SIGTERM after shutdown.
    signal.signal(signal.SIGTERM, signal.default_int_handler)
    with TemporaryDirectory(prefix="deschart-idx-") as directory:
        os.environ["DESCHART_IDX_DATABASE"] = str(restore(REFERENCE, Path(directory)))
        print("Restored private historical IDX snapshot into a temporary WAL database", flush=True)
        uvicorn.run("app.main:create_app", factory=True, host="0.0.0.0", port=int(os.getenv("PORT", "3000")), workers=1)


def main():
    os.umask(0o077)
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="action", required=True)
    commands.add_parser("build").add_argument("--checkout", type=Path)
    commands.add_parser("serve")
    args = parser.parse_args()
    if args.action == "build":
        build(REFERENCE, args.checkout)
    else:
        serve()


if __name__ == "__main__":
    main()
