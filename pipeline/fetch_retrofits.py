"""Find City of LA seismic retrofit permits (soft-story, non-ductile concrete) by parcel APN.

Source: LADBS building permits on data.lacity.org (Socrata), three datasets that split by
issue date: pi9x-tg5x (2020-), dyxf-7hc4 (2010-2019), e67z-kt2n (before 2010). Rows are
pre-filtered server-side with SoQL LIKE patterns, then classified here.

Ordinance: both mandatory programs come from one ordinance, No. 183893 (effective
2015-11-22), which rewrote LAMC Division 93 (wood-frame buildings with soft, weak or
open-front walls) and Division 95 (non-ductile concrete buildings). Ordinance 184081
(2016) amended the soft-story rules. 183894 is unrelated and appears in no permit.
Divisions 93 and 95 existed before 2015 as voluntary standards, so older permits citing
them are voluntary retrofits.

Inclusion rules (applied to work_desc, upper-cased):
  * permit_type is Bldg-Alter/Repair or Bldg-Addition (drops signs, grading, demolition,
    new buildings, non-building permits that merely mention a retrofit nearby);
  * an issue_date is present (permit actually issued);
  * soft-story ("ss") signal: SOFT STORY / SOFT-STORY / SOFT FIRST STORY / SOFT, WEAK /
    OPEN-FRONT, "Division/Div./Chapter 93", or Ordinance 184081;
    non-ductile ("ndc") signal: NON-DUCTILE / NONDUCTILE / NON DUCTILE, an NDC case tag,
    "Division/Div./Chapter 95". Ordinance 183893 alone counts as ndc when the text mentions
    concrete, otherwise ss;
  * plus a retrofit word (RETROFIT, STRENGTHEN, SEISMIC, UPGRADE, COMPLIANCE, ...), so a
    permit that only says the building is "non ductile" is dropped;
  * dropped: void/withdrawn permits, exemption checks ("outside the scope", "not subject",
    "is exempt"), "not a soft story", "not a seismic retrofit/upgrade", "still needs to
    comply", and Division 93 foundation work (cripple walls, sill bolting, Standard Plan)
    with no soft-story wording. Clauses about a retrofit on another permit ("... under
    separate permit", "... under 21016-...") and negated division references ("not to
    Div 95", "non-Div 95") are cut before matching;
  * kept: voluntary retrofits before the 2015 ordinance (Divisions 93/95 were voluntary
    standards then), and compliance-verification permits that issue a Certificate of
    Compliance for earlier retrofit work. Div 95 wording counts as ndc only when the text
    has no soft-story wording (permits sometimes typo "Ch 95" for soft-story work).
A permit can match both kinds; it is then listed once per kind. A supplemental permit
(a revision of another permit) is kept only when the APN has no other record of that kind.

APNs are normalized to 10 digits (the assessor AIN format, e.g. "2139009018"); masked
("2139009***") or malformed APNs are dropped and counted. Duplicate permit numbers across
datasets are merged.

A record means a permit was issued, not that work was finished or that a retrofit was
required; status_desc is kept so the site can tell them apart.

Writes data/raw/retrofits.json {apn: [{"y", "k", "p", "s"}]} and retrofits.meta.json.

Program lists: the City's own lists of buildings in each mandatory program are read for
counts only (no rows are stored), into retrofits.meta.json "program" (PROGRAMS):
  softStory  dqq4-799r "Building and Safety - Soft-Story Compliance (P)": rows listed, rows
             with a certificate-of-compliance date (cofc_issued) = "certified";
  concrete   ke3z-xgni "Building and Safety - NDC Building Level (P)": rows listed, rows
             with a work-completion date (work_completion) = "completed".
One row is one building; a large complex lists each building at the same address. Neither
dataset states a license (attribution "TSB"). The permit join does not use these lists.

Usage: python3 -I pipeline/fetch_retrofits.py [--review PATH.tsv] [--program-only]
  --program-only refreshes only the program counts in retrofits.meta.json.
"""
import json
import re
import sys
import time
import urllib.parse
import urllib.request
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import config  # noqa: E402

ROOT = config.ROOT
OUT = ROOT / "data/raw/retrofits.json"
META = ROOT / "data/raw/retrofits.meta.json"

DATASETS = ("pi9x-tg5x", "dyxf-7hc4", "e67z-kt2n")
BASE = "https://data.lacity.org/resource/{}.json"
FIELDS = "permit_nbr,apn,issue_date,status_desc,permit_type,permit_sub_type,work_desc"
PAGE = 5000
PREFILTER = ["%SOFT%STOR%", "%SOFT%WEAK%", "%OPEN%FRONT%", "%DUCTILE%", "%NDC%",
             "%DIV%93%", "%DIV%95%", "%CH%93%", "%CH%95%", "%183893%", "%184081%"]
PERMIT_TYPES = {"Bldg-Alter/Repair", "Bldg-Addition"}

CITATIONS = [
    {"name": "Ordinance 183893: mandatory earthquake hazard reduction in existing wood-frame "
             "buildings with soft, weak or open-front walls (LAMC Div. 93) and existing "
             "non-ductile concrete buildings (LAMC Div. 95); effective 2015-11-22",
     "number": "183893",
     "url": "https://dbs.lacity.gov/sites/default/files/efs/pdf/publications/misc/ordinance_183893.pdf"},
    {"name": "Ordinance 184081: amendments to the soft-story retrofit program",
     "number": "184081",
     "url": "https://dbs.lacity.gov/sites/default/files/styles/medium/public/14-1697-s2_ord_184081_2-19-16.pdf"},
]
LOOKUP = {
    "programs": "https://dbs.lacity.gov/services/specialized-services/mandatory-retrofit-programs",
    "softStory": "https://dbs.lacity.gov/services/specialized-services/mandatory-retrofit-programs/soft-story-retrofit-program",
    "nonDuctile": "https://dbs.lacity.gov/services/specialized-services/mandatory-retrofit-programs/non-ductile-concrete-retrofit-program",
    "propertyActivityReport": "https://www.ladbsservices2.lacity.org/OnlineServices/?service=plr",
    "softStoryComplianceReport":"https://dbs.lacity.gov/sites/default/files/styles/medium/public/soft-story-compliance-report.pdf",
}

_DIV = r"(?:DIVISION|DIVSION|DIV|CHAPTER|CHAPER|CH)\.?\s*"
NEGATED_DIV = re.compile(r"\bNOT\b.{0,40}?" + _DIV + r"9[35]\b|\bNON[\s-]*" + _DIV + r"9[35]\b")
# A retrofit done on another permit ("NDC retrofit under separate submittal", "soft story
# permit under 21016-...") is not this permit's work: the clause is cut before matching.
ELSEWHERE = re.compile(
    r"(?:RETRO\w*|SOFT[\s-]*STORY|DUCTILE|NDC)[^.;]{0,60}?\b(?:(?:UNDER|PER|ON|BY|WITH)\s+SEP[AE]RATE"
    r"|UNDER\s+(?:PERMIT|PCIS|#|\d))")
SS = re.compile(r"SOFTY?[\s,/-]*(?:FIRST[\s-]*)?STOR(?:Y|IES|EY)|SOFT[\s,/-]*(?:AND[\s/]*)?WEAK"
                r"|OPEN[\s-]*FRONT|\b" + _DIV + r"93\b|184081")
NDC_WORDS = re.compile(r"NON[\s-]*DUCTILE|\bNDC\b")
NDC_DIV = re.compile(r"\b" + _DIV + r"95\b")
ORD = re.compile(r"183,?\s?893")
CONCRETE = re.compile(r"CONCRETE|\bCONC\b")
SS_WORDING = re.compile(r"SOFT|WEAK|OPEN[\s-]*FRONT|184081")
FOUNDATION = re.compile(r"CRIPPLE|SILL\s*PLATE|FOUNDATION\s*BOLT|ANCHOR\s*BOLT|STANDARD\s*PLAN")
RETROFIT = re.compile(r"RETRO|STRENGTH|SEISMIC|UPGRADE|COMPLIAN|COMPLY|HAZARD\s*REDUCTION|REINFORC"
                      r"|MOMENT\s*FRAME|CANTILEVER|SHEAR\s*WALL|ORDINANCE|\bORD\b|" + _DIV + r"9[35]\b")
EXCLUDE = re.compile(
    r"\bVOID\b|WITHDRAWN|STILL\s+(?:NEEDS|REQUIRED|HAS)\s+TO\s+COMPLY|OUTSIDE\s+(?:OF\s+)?THE\s+SCOPE|NOT\s+SUBJECT|NOT\s+FALL|DOES\s+NOT\s+APPLY"
    r"|(?:IS|ARE|AS|BE|BEING)\s+EXEMPT\b|EXEMPTION\s+FROM|VERIFY[^.]{0,80}EXEMPT|SOFT[\s-]*STORY\s+VERIFICATION"
    r"|NOT\s+AN?\s+(?:SOFT[\s-]*STORY|(?:SEISMIC\s+)?(?:RETROFIT|UPGRADE))")
SUPPLEMENTAL = re.compile(r"^\W*(?:E-?PLAN\W*)?SU[PB]+L?E?ME?NTAL")


def soql_get(dataset, params):
    url = BASE.format(dataset) + "?" + urllib.parse.urlencode(params)
    req = urllib.request.Request(url, headers={"User-Agent": "shaky-ground-pipeline/1.0"})
    for attempt in range(6):
        try:
            with urllib.request.urlopen(req, timeout=120) as resp:
                return json.load(resp)
        except Exception:
            if attempt == 5:
                raise
            time.sleep(2 ** attempt)


PROGRAMS = {"softStory": ("dqq4-799r", "certified", "cofc_issued"),
            "concrete": ("ke3z-xgni", "completed", "work_completion")}


def program_counts():
    """{"asOf", "softStory": {"listed", "certified"}, "concrete": {"listed", "completed"}},
    or None (with a warning) when a list does not answer as described."""
    out = {"asOf": config.today()}
    for name, (dataset, label, column) in PROGRAMS.items():
        try:
            rows = soql_get(dataset, {"$select": f"count(*) as listed, count({column}) as {label}"})
            row = rows[0]
            counts = {k: int(row[k]) for k in ("listed", label)}
        except (OSError, ValueError, KeyError, IndexError, TypeError) as e:
            print(f"warning: program list {dataset} unreadable ({e}); program counts left out",
                  file=sys.stderr)
            return None
        if len(rows) != 1 or not 0 < counts[label] <= counts["listed"]:
            print(f"warning: program list {dataset} answered {rows!r}; program counts left out",
                  file=sys.stderr)
            return None
        out[name] = counts
    return out


def store_program(meta):
    """Put the program counts and their sources in meta (dropped when unreadable)."""
    meta.pop("program", None)
    program = program_counts()
    if program:
        meta["program"] = program
        meta["programSources"] = {name: BASE.format(ds) for name, (ds, *_) in PROGRAMS.items()}
    return meta


def fetch_candidates(dataset):
    """Every permit in a dataset whose work_desc matches a prefilter pattern."""
    where = " OR ".join(f"upper(work_desc) LIKE '{p}'" for p in PREFILTER)
    rows, offset = [], 0
    while True:
        page = soql_get(dataset, {"$select": FIELDS, "$where": where, "$order": ":id",
                                  "$limit": PAGE, "$offset": offset})
        rows.extend(page)
        if len(page) < PAGE:
            return rows
        offset += PAGE


def normalize_apn(raw):
    """10-digit AIN string, or None for masked/malformed APNs."""
    digits = re.sub(r"[\s-]", "", raw or "")
    return digits if re.fullmatch(r"\d{10}", digits) else None


def classify(row):
    """Return (kinds, reason): kinds is a sorted tuple of "ss"/"ndc", empty when excluded."""
    if row.get("permit_type") not in PERMIT_TYPES:
        return (), "permit_type"
    if not row.get("issue_date"):
        return (), "not issued"
    text = re.sub(r"\s+", " ", (row.get("work_desc") or "").upper())
    if EXCLUDE.search(text):
        return (), "excluded wording"
    text = ELSEWHERE.sub(" ", NEGATED_DIV.sub(" ", text))
    kinds = set()
    soft = SS_WORDING.search(text)
    if SS.search(text) and (soft or not FOUNDATION.search(text)):
        kinds.add("ss")
    if NDC_WORDS.search(text) or (NDC_DIV.search(text) and not soft):
        kinds.add("ndc")
    if not kinds and ORD.search(text):
        kinds.add("ndc" if CONCRETE.search(text) else "ss")
    if not kinds:
        return (), "no signal"
    if not RETROFIT.search(text):
        return (), "no retrofit wording"
    return tuple(sorted(kinds)), "ok"


def fetch_all():
    """Candidate rows from every dataset, keyed by permit number (first dataset wins)."""
    seen = {}
    for ds in DATASETS:
        rows = fetch_candidates(ds)
        print(f"{ds}: {len(rows)} candidates", file=sys.stderr)
        for r in rows:
            seen.setdefault(r.get("permit_nbr"), (ds, r))
    return seen


def accept(seen, review=None):
    """Classify candidates. Returns (records, decision counts); appends TSV rows to review."""
    records, reasons = [], Counter()
    for pnbr, (ds, r) in sorted(seen.items(), key=lambda kv: kv[0] or ""):
        kinds, reason = classify(r)
        apn = normalize_apn(r.get("apn"))
        if kinds and not apn:
            reason = "bad apn"
        reasons[reason] += 1
        if review is not None:
            review.append((reason, ",".join(kinds), ds, pnbr or "", r.get("apn", ""), r.get("issue_date", "")[:10],
                           r.get("permit_type", ""), r.get("status_desc", ""),
                           re.sub(r"\s+", " ", r.get("work_desc", ""))))
        if reason != "ok":
            continue
        sup = bool(SUPPLEMENTAL.match((r.get("work_desc") or "").upper()))
        for k in kinds:
            records.append({"apn": apn, "y": int(r["issue_date"][:4]), "k": k, "p": pnbr,
                            "s": r.get("status_desc", ""), "sub": r.get("permit_sub_type", ""), "sup": sup})
    return records, reasons


def drop_redundant_supplementals(records):
    """A supplemental permit only revises another one; keep it only when it is the sole
    record of its kind on that APN (the original may be masked or on another APN)."""
    has_main = {(r["apn"], r["k"]) for r in records if not r["sup"]}
    return [r for r in records if not r["sup"] or (r["apn"], r["k"]) not in has_main]


def build_meta(candidates, reasons, records, dropped_sup):
    by_year = Counter((r["y"], r["k"]) for r in records)
    permits = {r["p"]: r for r in records}
    apn_kinds = {}
    for r in records:
        apn_kinds.setdefault(r["apn"], set()).add(r["k"])
    return {
        "built": config.today(),
        "source": {ds: BASE.format(ds) for ds in DATASETS},
        "rules": __doc__.split("Inclusion rules")[1].split("Writes data/raw")[0].strip(),
        "candidates": candidates,
        "decisions": dict(reasons.most_common()),
        "droppedSupplementals": dropped_sup,
        "permits": len(permits),
        "apns": len(apn_kinds),
        "apnsByKind": {k: sum(k in ks for ks in apn_kinds.values()) for k in ("ss", "ndc")},
        "apnsBoth": sum(len(ks) == 2 for ks in apn_kinds.values()),
        "recordsByKind": dict(Counter(r["k"] for r in records)),
        "byYear": {str(y): {k: by_year[(y, k)] for k in ("ss", "ndc")}
                   for y in sorted({r["y"] for r in records})},
        "byStatus": dict(Counter(r["s"] for r in permits.values()).most_common()),
        "bySubType": dict(Counter(r["sub"] for r in permits.values()).most_common()),
        "ordinances": CITATIONS,
        "lookup": LOOKUP,
    }


def main(argv):
    if "--program-only" in argv:
        meta = store_program(json.loads(META.read_text()))
        META.write_text(json.dumps(meta, indent=1))
        print(f"program: {meta.get('program')}", file=sys.stderr)
        return
    review_path = argv[argv.index("--review") + 1] if "--review" in argv else None
    review = [] if review_path else None
    seen = fetch_all()
    records, reasons = accept(seen, review)
    kept = drop_redundant_supplementals(records)

    out = {}
    for r in sorted(kept, key=lambda r: (r["apn"], r["y"], r["k"], r["p"])):
        out.setdefault(r["apn"], []).append({"y": r["y"], "k": r["k"], "p": r["p"], "s": r["s"]})
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(out, separators=(",", ":")))
    meta = store_program(build_meta(len(seen), reasons, kept, len(records) - len(kept)))
    META.write_text(json.dumps(meta, indent=1))
    if review_path:
        Path(review_path).write_text("".join("\t".join(row) + "\n" for row in review))
    print(f"{meta['permits']} permits on {meta['apns']} APNs; by kind {meta['apnsByKind']}", file=sys.stderr)


if __name__ == "__main__":
    main(sys.argv[1:])
