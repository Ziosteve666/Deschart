"""Tests for private snapshot packaging and ephemeral workspaces."""

import hashlib

import pytest

from app.idx import store
from tools import idx_snapshot


def test_restore_checks_digest_and_recovers_a_pristine_wal_database(tmp_path):
    reference = tmp_path / "reference"
    reference.mkdir()
    snapshot = reference / idx_snapshot.DATABASE
    store.initialize(snapshot, "historical:pholenk")
    original = snapshot.read_bytes()
    (reference / idx_snapshot.CHECKSUM).write_text(hashlib.sha256(original).hexdigest() + "\n")

    first = tmp_path / "first"
    first.mkdir()
    working = idx_snapshot.restore(reference, first)
    with store.connect(working) as db:
        assert db.execute("pragma journal_mode").fetchone()[0] == "wal"
        db.execute("update dataset set identity='changed'")
    assert snapshot.read_bytes() == original

    second = tmp_path / "second"
    second.mkdir()
    with store.connect(idx_snapshot.restore(reference, second)) as db:
        assert db.execute("select identity from dataset").fetchone()[0] == "historical:pholenk"

    snapshot.write_bytes(original + b"changed")
    third = tmp_path / "third"
    third.mkdir()
    with pytest.raises(ValueError, match="SHA-256"):
        idx_snapshot.restore(reference, third)
    assert not list(third.iterdir())


def test_validate_rejects_unpublished_or_partial_dataset(tmp_path):
    snapshot = tmp_path / idx_snapshot.DATABASE
    store.initialize(snapshot, "historical:pholenk")
    with store.connect(snapshot) as db, pytest.raises(ValueError, match="published"):
        idx_snapshot.verify_archive(db)
