"""Shared pytest fixtures.

The environment must be configured before importing any app module so that
the isolated test database and custom-script directory are picked up.
"""

from __future__ import annotations

import os
import shutil
import tempfile
from pathlib import Path

_TMP_ROOT = Path(tempfile.mkdtemp(prefix="nmapforge-tests-"))
os.environ["NMAPFORGE_DATA_DIR"] = str(_TMP_ROOT / "data")
os.environ["NMAPFORGE_DB"] = str(_TMP_ROOT / "data" / "nmapforge-test.db")

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.main import app  # noqa: E402

from samples import SAMPLE_XML  # noqa: E402,F401



def pytest_sessionfinish(session, exitstatus):  # noqa: ANN001
    shutil.rmtree(_TMP_ROOT, ignore_errors=True)


@pytest.fixture(scope="session")
def client() -> TestClient:
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture()
def sample_xml() -> str:
    return SAMPLE_XML
