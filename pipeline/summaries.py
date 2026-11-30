"""County-wide summaries for site/data/meta.json (see docs/architecture.md)."""
import json
from collections import defaultdict

import config

ZONES = ("liq", "sl", "ap", "ne")
PRE1972_ERAS = (0, 1)  # built 1971 or earlier


class _Zones:
    __slots__ = ("n", "z", "pre1972")

    def __init__(self):
        self.n, self.z, self.pre1972 = 0, [0] * len(ZONES), 0

    def add(self, props):
        self.n += 1
        for i, k in enumerate(ZONES):
            if props.get(k):
                self.z[i] += 1
        if props.get("era") in PRE1972_ERAS:
            self.pre1972 += 1

    def as_dict(self):
        return {"n": self.n, **dict(zip(ZONES, self.z))}


class Meta:
    """Stream every building through add(); result() returns meta.json."""

    def __init__(self):
        self.all = _Zones()
        self.eras = [_Zones() for _ in config.ERAS]
        self.unknown = 0
        self.matched = 0
        self.pre1972 = self.pre1972_liq = 0
        self.cities = defaultdict(_Zones)
        self.retro = {"buildings": 0, "ss": 0, "ndc": 0}
        self.after_outline = 0

    def add(self, feat):
        p, x = feat["properties"], feat["x"]
        self.all.add(p)
        era = p.get("era")
        if era is None:
            self.unknown += 1
        else:
            self.eras[era].add(p)
        if "pid" in x:
            self.matched += 1
        if era in PRE1972_ERAS:
            self.pre1972 += 1
            self.pre1972_liq += bool(p.get("liq"))
        if (p.get("yb") or 0) > config.OUTLINE_YEAR:
            self.after_outline += 1
        if x.get("city"):
            self.cities[x["city"]].add(p)
        rt = p.get("rt", 0)
        if rt and x.get("pri"):  # counted once per parcel
            self.retro["buildings"] += 1
            self.retro["ss"] += bool(rt & 1)
            self.retro["ndc"] += bool(rt & 2)

    def result(self, join_summary, quakes_path):
        n = self.all.n
        meta = {"built": config.today(),
                "buildings": n, "matched": self.matched,
                "matchRate": round(self.matched / max(n, 1), 4),
                "yearAfterOutline": self.after_outline,
                "byEra": [e.n for e in self.eras], "eraUnknown": self.unknown,
                "zones": dict(zip(ZONES, self.all.z)),
                "eraZones": [{"era": i, **e.as_dict()} for i, e in enumerate(self.eras)],
                "headline": {"pre1972": self.pre1972, "pre1972Liq": self.pre1972_liq,
                             "share": round(self.pre1972_liq / max(self.pre1972, 1), 4)},
                "byCity": [{"city": c, **z.as_dict(), "pre1972": z.pre1972}
                           for c, z in sorted(self.cities.items(), key=lambda kv: (-kv[1].n, kv[0]))],
                "retro": {"permits": join_summary.get("retroPermits", 0), **self.retro}}
        quakes = quake_summary(quakes_path)
        if quakes:
            meta["quakes"] = quakes
        return meta


def quake_summary(path):
    """{"n", "minMag", "from", "to", "source"} from site/data/quakes.json, or None; years are
    Pacific."""
    if not path.exists():
        return None
    q = json.loads(path.read_text())
    t = q["t"]
    if not t:
        return None
    return {"n": len(t), "minMag": q["minMag"],
            "from": config.pacific_year(t[0]), "to": config.pacific_year(t[-1]),
            "source": q["source"]}
