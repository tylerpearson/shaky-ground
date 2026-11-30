"""Address search entries, sharded by the first two characters of the street name.

Adapted from ~/projects/la-city-map/pipeline/search_index.py; shard_of is unchanged. The site
derives a shard from a typed query the same way: strip a leading house number, then an
optional single-letter direction, and take the next two characters.
"""
import re
from collections import defaultdict

from blocks import flags_of

DIRECTIONS = {"n", "s", "e", "w"}


def shard_of(addr):
    """'1234 1/2 N Figueroa St #5' -> 'fi'; '12 W 5th St' -> '5t'. None when no street is left."""
    words = addr.split("#", 1)[0].lower().split()
    while words and re.fullmatch(r"[0-9/]+", words[0]):  # house number and fraction
        words.pop(0)
    if len(words) > 1 and words[0] in DIRECTIONS:
        words.pop(0)
    chars = re.sub(r"[^a-z0-9]", "", "".join(words))
    return chars[:2] or None


def entry(feat):
    """[label, lon, lat, blockKey|null, id, yb|null, flags, rt]; trailing nulls and zeros
    dropped (a missing flags or rt reads as 0)."""
    p, x = feat["properties"], feat["x"]
    label = f"{p['addr']}, {x['city']}" if x.get("city") else p["addr"]
    lon, lat = x["c"]
    row = [label, lon, lat, p.get("blk"), feat["id"], p.get("yb"), flags_of(p), p.get("rt", 0)]
    while row[-1] is None or row[-1] == 0:
        row.pop()
    return row


class Shards:
    """One entry per addressed parcel (its primary building)."""

    def __init__(self):
        self.out = defaultdict(list)

    def add(self, feat):
        if not feat["x"].get("pri") or "addr" not in feat["properties"]:
            return
        key = shard_of(feat["properties"]["addr"])
        if key:
            self.out[key].append(entry(feat))

    def shards(self):
        for entries in self.out.values():
            entries.sort(key=lambda e: e[0])
        return dict(self.out)
