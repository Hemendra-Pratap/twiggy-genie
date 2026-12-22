"""Pytest fixtures for Twiggy Genie backend tests."""

from collections.abc import Generator

import pytest
from fastapi.testclient import TestClient

from app.core.rate_limit import rate_limiter
from app.main import app


@pytest.fixture(autouse=True)
def _reset_rate_limiter() -> Generator[None, None, None]:
    """Reset in-memory rate limiter before each test."""
    rate_limiter.reset()
    yield
    rate_limiter.reset()


@pytest.fixture()
def client() -> Generator[TestClient, None, None]:
    """Return a FastAPI TestClient."""
    with TestClient(app) as test_client:
        yield test_client
