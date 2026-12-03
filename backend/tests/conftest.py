"""Pytest configuration ensuring isolated temporary SQLite database and upload directory."""

from __future__ import annotations

import os
import tempfile
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

_TMP_DIR = tempfile.TemporaryDirectory()
os.environ["DATABASE_URL"] = f"sqlite:///{Path(_TMP_DIR.name) / 'test_platform.db'}"
os.environ["UPLOAD_DIR"] = str(Path(_TMP_DIR.name) / "uploads")

from app.main import app  # noqa: E402


@pytest.fixture(scope="session")
def client():
    """Provide a FastAPI TestClient running full startup lifespan against a temp DB."""
    with TestClient(app) as test_client:
        yield test_client
