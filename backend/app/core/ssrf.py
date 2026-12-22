"""SSRF protection utilities for validating outbound HTTP/HTTPS URLs."""

from __future__ import annotations

import ipaddress
import socket
from urllib.parse import urljoin, urlparse

import httpx


class SSRFBlockedError(ValueError):
    """Raised when a URL targets a disallowed scheme, host, or private IP."""


BLOCKED_HOSTS = {
    "localhost",
    "localhost.localdomain",
    "metadata.google.internal",
    "169.254.169.254",
}


def _is_disallowed_ip(ip_str: str) -> bool:
    ip = ipaddress.ip_address(ip_str)
    return (
        ip.is_private
        or ip.is_loopback
        or ip.is_link_local
        or ip.is_multicast
        or ip.is_reserved
        or ip.is_unspecified
    )


def validate_external_url(url: str, *, resolve_dns: bool = True) -> str:
    """Validate that a URL uses http(s) and does not target local/private/metadata IPs."""
    parsed = urlparse(url.strip())
    if parsed.scheme.lower() not in {"http", "https"}:
        raise SSRFBlockedError(f"Disallowed URL scheme: {parsed.scheme!r}")

    hostname = (parsed.hostname or "").strip().lower()
    if not hostname:
        raise SSRFBlockedError("URL missing hostname")
    if hostname in BLOCKED_HOSTS or hostname.endswith(".local") or hostname.endswith(".internal"):
        raise SSRFBlockedError(f"Disallowed hostname: {hostname}")

    # Direct IP literal check
    try:
        if _is_disallowed_ip(hostname):
            raise SSRFBlockedError(f"Disallowed IP address: {hostname}")
        return url
    except SSRFBlockedError:
        raise
    except ValueError:
        pass

    if resolve_dns:
        try:
            infos = socket.getaddrinfo(hostname, parsed.port or 443, proto=socket.IPPROTO_TCP)
        except socket.gaierror as exc:
            raise SSRFBlockedError(f"Unable to resolve hostname: {hostname}") from exc
        for info in infos:
            addr = info[4][0]
            if _is_disallowed_ip(addr):
                raise SSRFBlockedError(f"Hostname resolves to disallowed IP: {addr}")

    return url


def safe_fetch_url(
    url: str,
    *,
    max_redirects: int = 3,
    timeout_seconds: float = 5.0,
    client: httpx.Client | None = None,
) -> httpx.Response:
    """Fetch an external URL safely, re-validating every redirect target."""
    current = validate_external_url(url)
    owns_client = client is None
    http = client or httpx.Client(follow_redirects=False, timeout=timeout_seconds)
    try:
        for _ in range(max_redirects + 1):
            resp = http.get(current, follow_redirects=False)
            if resp.is_redirect and "location" in resp.headers:
                current = validate_external_url(
                    urljoin(current, resp.headers["location"])
                )
                continue
            return resp
        raise SSRFBlockedError("Too many redirects")
    finally:
        if owns_client:
            http.close()
