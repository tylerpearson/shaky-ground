"""Address search entries, sharded by the first two characters of the street name.

Adapted from ~/projects/la-city-map/pipeline/search_index.py; shard_of is unchanged.
Exact duplicates (same label, same block or no block and within DEDUPE_M) are dropped. The site
derives a shard from a typed query the same way: strip a leading house number, then an
optional single-letter direction, and take the next two characters.
"""
import math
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


DEDUPE_M = 100  # unblocked entries with the same label this close are one place


def entry(feat):
    """[label, lon, lat, blockKey|null, id, yb|null, flags, rt, ry]; trailing nulls and zeros
    dropped (a missing flags, rt or ry reads as 0)."""
    p, x = feat["properties"], feat["x"]
    label = f"{p['addr']}, {x['city']}" if x.get("city") else p["addr"]
    lon, lat = x["c"]
    row = [label, lon, lat, p.get("blk"), feat["id"], p.get("yb"), flags_of(p), p.get("rt", 0),
           p.get("ry", 0)]
    while row[-1] is None or row[-1] == 0:
        row.pop()
    return row


def _field(e, i):
    return e[i] if len(e) > i else None


def _near(a, b):
    kx = 111320.0 * math.cos(math.radians(a[2]))
    return math.hypot((a[1] - b[1]) * kx, (a[2] - b[2]) * 110540.0) <= DEDUPE_M


def dedupe(entries):
    """Drop exact duplicates: the same label on the same block, or, with no block on either,
    within DEDUPE_M of each other. The one with a year built is kept (then the lowest id)."""
    groups = defaultdict(list)
    for sort_key, e in entries:
        groups[(e[0], _field(e, 3))].append((sort_key, e))
    out = []
    for (_, blk), group in groups.items():
        group.sort(key=lambda se: (_field(se[1], 5) is None, _field(se[1], 4)))
        if blk is not None:
            out.append(group[0])
            continue
        kept = []
        for se in group:
            if not any(_near(se[1], k[1]) for k in kept):
                kept.append(se)
        out += kept
    return out


class Shards:
    """One entry per addressed parcel (its primary building), exact duplicates dropped, each
    shard in street order: street text, then house number, then label."""

    def __init__(self):
        self.out = defaultdict(list)

    def add(self, feat):
        p, x = feat["properties"], feat["x"]
        if not x.get("pri") or "addr" not in p:
            return
        key = shard_of(p["addr"])
        if key:
            e = entry(feat)
            self.out[key].append(((x.get("st", "").lower(), x.get("hn") or 0, e[0]), e))

    def shards(self):
        out = {}
        for key, entries in self.out.items():
            out[key] = [e for _, e in sorted(dedupe(entries), key=lambda se: se[0])]
        return out
