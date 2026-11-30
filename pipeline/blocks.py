"""Block faces: the addressed parcels on one side of one hundred-block, in address order.

Adapted from ~/projects/la-city-map/pipeline/blocks.py. One row per parcel (its primary
building, the largest footprint), so a garage never shows as its own bar.
"""
from collections import defaultdict

import config

MIN_ADDRESSED = 3  # a face needs at least this many addressed parcels

FLAG_BITS = (("liq", config.LIQ), ("sl", config.SLIDE), ("ap", config.AP), ("ne", config.NOEVAL))


def flags_of(props):
    return sum(bit for name, bit in FLAG_BITS if props.get(name))


def row(feat):
    """[id, addr, yb|null, era|null, h|null, flags, rt|0, lon, lat, ry|0]"""
    p, x = feat["properties"], feat["x"]
    lon, lat = x["c"]
    return [feat["id"], p["addr"], p.get("yb"), p.get("era"), p.get("h"), flags_of(p),
            p.get("rt", 0), lon, lat, p.get("ry", 0)]


class Faces:
    """Collects primary buildings by block key; faces() returns the finished records."""

    def __init__(self):
        self.groups = defaultdict(list)

    def add(self, feat):
        if feat["x"].get("pri") and "blk" in feat["properties"]:
            self.groups[feat["properties"]["blk"]].append(feat)

    def faces(self):
        out = {}
        for key, feats in self.groups.items():
            if len(feats) < MIN_ADDRESSED:
                continue
            feats.sort(key=lambda f: (f["x"].get("hn") or 0, f["properties"]["addr"]))
            first = feats[0]
            hundred, side = key.rsplit("-", 3)[-3:-1]
            out[key] = {"street": first["x"].get("st"), "city": first["x"].get("city"),
                        "hundred": int(hundred), "side": side, "b": [row(f) for f in feats]}
        return out


def by_zip(faces):
    """Split faces into {zip5: {blockKey: face}}; the ZIP is the key's last part."""
    out = defaultdict(dict)
    for key, face in faces.items():
        out[key.rsplit("-", 1)[1]][key] = face
    return out
