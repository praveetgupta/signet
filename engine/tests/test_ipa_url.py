import hashlib
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

from _helpers import make_ipa

from signet_engine import ipa


def serve_directory(directory):
    server = ThreadingHTTPServer(("127.0.0.1", 0), lambda *args, **kwargs: SimpleHTTPRequestHandler(*args, directory=str(directory), **kwargs))
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    return server


def test_url_ipa_downloads_to_a_content_addressed_cache(tmp_path):
    source_dir = tmp_path / "public"
    source_dir.mkdir()
    package = make_ipa(source_dir / "Example.ipa", bundle_id="com.example.url", name="URL Example")
    expected = hashlib.sha256(package.read_bytes()).hexdigest()
    server = serve_directory(source_dir)
    try:
        url = f"http://127.0.0.1:{server.server_port}/Example.ipa"
        resolved = ipa.resolve_source(url)
        assert resolved.endswith(f"{expected}.ipa")
        report = ipa.inspect(url)
        assert report["bundle_id"] == "com.example.url"
        assert report["display_name"] == "URL Example"
    finally:
        server.shutdown()
        server.server_close()


def test_url_cache_reuses_identical_bytes(tmp_path):
    source_dir = tmp_path / "public"
    source_dir.mkdir()
    package = make_ipa(source_dir / "Example.ipa")
    server = serve_directory(source_dir)
    try:
        url = f"http://127.0.0.1:{server.server_port}/Example.ipa"
        first = ipa.resolve_source(url)
        second = ipa.resolve_source(url + "?noise=ignored-by-server")
        repeated = ipa.resolve_source(url)
        assert first == second == repeated
        assert first.endswith(".ipa")
    finally:
        server.shutdown()
        server.server_close()


def test_non_loopback_http_is_refused():
    try:
        ipa.resolve_source("http://example.com/app.ipa")
    except ipa.IpaError as exc:
        assert "https://" in str(exc)
    else:
        raise AssertionError("non-loopback HTTP should be refused")
