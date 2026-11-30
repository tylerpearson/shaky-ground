"""Cached file downloads shared by the pipeline steps that keep a raw copy on disk.

Every request sends the same generic User-Agent and nothing else about who is asking.
"""
import sys
import time
import urllib.request

USER_AGENT = "shaky-ground-pipeline/1.0"


def download(url, dest, refresh=False, offline=False):
    """Fetch url to dest (atomic rename); reuse an existing file unless refresh. Offline, a
    missing file is None."""
    if dest.exists() and not refresh:
        return dest
    if offline:
        return None
    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp = dest.with_suffix(dest.suffix + ".part")
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    for attempt in range(4):
        try:
            with urllib.request.urlopen(req, timeout=300) as resp, open(tmp, "wb") as f:
                while chunk := resp.read(1 << 20):
                    f.write(chunk)
            tmp.replace(dest)
            return dest
        except OSError as e:
            if attempt == 3:
                raise
            print(f"  retry {url}: {e}", file=sys.stderr)
            time.sleep(5 * (attempt + 1))
