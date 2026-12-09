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



def test_credentials_in_urls_are_refused():
    try:
        ipa.resolve_source("https://user:secret@example.com/app.ipa")
    except ipa.IpaError as exc:
        assert "credentials" in str(exc)
    else:
        raise AssertionError("credential-bearing URLs should be refused")


def test_ipa_cache_status_and_clean():
    cache = ipa._ipa_cache_dir()
    package = cache / ("a" * 64 + ".ipa")
    package.write_bytes(b"ipa-bytes")
    partial = cache / "interrupted.partial"
    partial.write_bytes(b"partial")

    status = ipa.cache_status()
    assert status["count"] == 1
    assert status["bytes"] == len(b"ipa-bytes")

    cleaned = ipa.clean_cache()
    assert cleaned["removed"] == 1
    assert cleaned["bytes_freed"] == len(b"ipa-bytes")
    assert cleaned["partials_removed"] == 1
    assert not package.exists()
    assert not partial.exists()


def test_html_download_urls_are_explained(tmp_path):
    source_dir = tmp_path / "public"
    source_dir.mkdir()
    (source_dir / "download.html").write_text("<html>release page</html>", encoding="utf-8")
    server = serve_directory(source_dir)
    try:
        try:
            ipa.resolve_source(f"http://127.0.0.1:{server.server_port}/download.html")
        except ipa.IpaError as exc:
            assert "web page" in str(exc)
        else:
            raise AssertionError("HTML downloads should be refused before inspection")
    finally:
        server.shutdown()
        server.server_close()
