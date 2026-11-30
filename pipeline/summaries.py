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
        if (p.get("yb") or 0) > config.OUTLINE_YEAR:
            self.after_outline += 1
        if x.get("juris"):
            self.cities[x["juris"]].add(p)
        rt = p.get("rt", 0)
        if rt and x.get("pri"):  # counted once per parcel
            self.retro["buildings"] += 1
            self.retro["ss"] += bool(rt & 1)
            self.retro["ndc"] += bool(rt & 2)

    def headline(self):
        """Footprints with a year built, split by PRE1972_ERAS, and the share of each side in
        a liquefaction zone."""
        liq = ZONES.index("liq")
        dated, dated_liq = sum(e.n for e in self.eras), sum(e.z[liq] for e in self.eras)
        pre = [e for i, e in enumerate(self.eras) if i in PRE1972_ERAS]
        pre1972, pre_liq = sum(e.n for e in pre), sum(e.z[liq] for e in pre)
        post, post_liq = dated - pre1972, dated_liq - pre_liq
        return {"pre1972": pre1972, "pre1972Liq": pre_liq, "share": _share(pre_liq, pre1972),
                "dated": dated, "pre1972Share": _share(pre1972, dated),
                "post1972": post, "post1972Liq": post_liq, "postShare": _share(post_liq, post)}

    def result(self, join_summary, quakes_path, retrofits_meta_path):
        n = self.all.n
        meta = {"built": config.today(),
                "buildings": n, "matched": self.matched,
                "matchRate": round(self.matched / max(n, 1), 4),
                "yearAfterOutline": self.after_outline,
                "byEra": [e.n for e in self.eras], "eraUnknown": self.unknown,
                "zones": dict(zip(ZONES, self.all.z)),
                "eraZones": [{"era": i, **e.as_dict()} for i, e in enumerate(self.eras)],
                "headline": self.headline(),
                "byCity": [{"city": c, **z.as_dict(), "pre1972": z.pre1972}
                           for c, z in sorted(self.cities.items(), key=lambda kv: (-kv[1].n, kv[0]))],
                "retro": {"permits": join_summary.get("retroPermits", 0), **self.retro}}
        program = retro_program(retrofits_meta_path)
        if program:
            meta["retroProgram"] = program
        quakes = quake_summary(quakes_path)
        if quakes:
            meta["quakes"] = quakes
        return meta


def _share(part, whole):
    return round(part / max(whole, 1), 4)


def retro_program(path):
    """The City of Los Angeles program-list counts fetch_retrofits.py stored under "program"
    in data/raw/retrofits.meta.json, or None."""
    if not path.exists():
        return None
    return json.loads(path.read_text()).get("program")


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
