"""Address search entries, sharded by a 2- to 4-character prefix of the street string.

Adapted from ~/projects/la-city-map/pipeline/search_index.py; the normalization is unchanged.
The street string (street_key) is the address with its leading house number, then an
optional single-letter direction, removed, lower-cased, letters and digits only. A shard
starts as the first two characters of it. A shard whose encoded file is over
SHARD_MAX_BYTES splits by the next character, all or nothing, down to MAX_KEY characters;
an address whose street string is no longer than the shard key stays in that shard. The
site picks the longest listed key that is a prefix of the typed street string.
Exact duplicates (same label, same block or no block and within DEDUPE_M) are dropped.
"""
import json
import math
import re
from collections import defaultdict

from blocks import flags_of

DIRECTIONS = {"n", "s", "e", "w"}


SHARD_MAX_BYTES = 400_000
MIN_KEY, MAX_KEY = 2, 4


def street_key(addr):
    """'1234 1/2 N Figueroa St #5' -> 'figueroast'; '12 W 5th St' -> '5thst'. None when no
    street is left."""
    words = addr.split("#", 1)[0].lower().split()
    while words and re.fullmatch(r"[0-9/]+", words[0]):  # house number and fraction
        words.pop(0)
    if len(words) > 1 and words[0] in DIRECTIONS:
        words.pop(0)
    return re.sub(r"[^a-z0-9]", "", "".join(words)) or None


def encode(rows):
    """A shard file's text, as build.write_json_dir writes it."""
    return json.dumps(rows, ensure_ascii=False, separators=(",", ":"))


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
    within DEDUPE_M of each other. The one with a year built is kept (then the lowest id).
    entries are tuples whose second member is the row; the survivors are returned whole."""
    groups = defaultdict(list)
    for item in entries:
        e = item[1]
        groups[(e[0], _field(e, 3))].append(item)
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
        street = street_key(p["addr"])
        if street:
            e = entry(feat)
            self.out[street[:MIN_KEY]].append(
                ((x.get("st", "").lower(), x.get("hn") or 0, e[0]), e, street))

    def shards(self):
        """{key: rows} for every shard, split as the module docstring says."""
        out = {}
        for key, items in self.out.items():
            split(key, sorted(dedupe(items), key=lambda it: it[0]), out)
        return out


def split(key, items, out):
    """Add key's shard to out, or, when it is too big and key is shorter than MAX_KEY, the
    shards one character deeper (items: sorted (sort_key, row, street) triples)."""
    rows = [it[1] for it in items]
    if len(key) >= MAX_KEY or len(encode(rows).encode()) <= SHARD_MAX_BYTES:
        out[key] = rows
        return
    stay, deeper = [], defaultdict(list)
    for it in items:
        if len(it[2]) <= len(key):  # the street string is the key itself
            stay.append(it[1])
        else:
            deeper[it[2][:len(key) + 1]].append(it)
    if stay:
        out[key] = stay
    for k, group in deeper.items():
        split(k, group, out)
