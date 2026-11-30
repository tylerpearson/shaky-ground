"""Assessor roll row helpers: year built, address, city, jurisdiction, ZIP, units and block key.

Adapted from ~/projects/la-city-map/pipeline/parcels.py. Address text is fixed here, once,
so the tiles, block files and search all print the same words:
  * casing (proper()): title case, except ordinal suffixes ("20th", "1st"), a leading "Mc"
    ("McDonald") and a possessive "'s"; single-letter directions stay upper case;
  * numbered streets: bare digits before a street suffix become ordinals ("001 ST" ->
    "1st St", "2 ST" -> "2nd St", "14 TH ST" -> "14th St"); the roll's own suffix
    abbreviations stay as they are ("Bl" is not expanded);
  * units: leading "#", "UNIT", "APT", "NO", "STE", "SUITE" are stripped and the rest is
    printed "#A"; nothing left means no unit;
  * places: trailing state words and punctuation go ("WHITTIER/CA" -> "Whittier"), then
    CITY_ALIASES maps a misspelling or truncation to the place it names. No fuzzy matching.
  * jurisdiction: TaxRateArea_CITY, the city whose tax-rate area holds the parcel, or
    "UNINCORPORATED" (county land); proper-cased and aliased through JURISDICTION_ALIASES.
    It is the incorporated city (or "Unincorporated"), not the mailing place SitusCity names.
STATS counts, per process, how many addresses each rule changed and which city names were
aliased; join.py collects it from its workers.
"""
import re
from collections import Counter

import config

STATS = Counter()

_ORDINAL = re.compile(r"(\d)(St|Nd|Rd|Th)\b")
_MC = re.compile(r"\bMc([a-z])")
_POSSESSIVE = re.compile(r"'S\b")

_SUFFIXES = ("ST", "AVE", "AV", "PL", "DR", "WAY", "CT", "BLVD", "BL", "RD", "LN", "WALK",
             "TER", "CIR", "STREET", "AVENUE", "PLACE", "DRIVE")
_NUMBERED = re.compile(r"^0*(\d+)(?: (?:ST|ND|RD|TH))? (?=(?:%s)\b)" % "|".join(_SUFFIXES))
_UNIT_PREFIX = re.compile(r"^(?:#|UNITS?|APT|(?:NO|STE|SUITE)\b\.?)\s*")
_STATE = re.compile(r"(?:[\s,/]+(?:CA|CALIF|CALIFORNIA)\.?)?[\s,./-]*$")


def _text(row, key):
    return (row.get(key) or "").strip()


def proper(text):
    """Title case for the roll's upper-case text: "20TH ST" -> "20th St", "MCDONALD AVE" ->
    "McDonald Ave", "N" stays "N"."""
    t = text.title()
    t = _ORDINAL.sub(lambda m: m[1] + m[2].lower(), t)
    t = _MC.sub(lambda m: "Mc" + m[1].upper(), t)
    return _POSSESSIVE.sub("'s", t)


def ordinal(n):
    n = int(n)
    suffix = "th" if 10 <= n % 100 <= 20 else {1: "st", 2: "nd", 3: "rd"}.get(n % 10, "th")
    return f"{n}{suffix}"


def street_name(row):
    """SitusStreet, upper case as the roll has it, with a bare-number name made an ordinal:
    "001 ST" -> "1ST ST"."""
    st = " ".join(_text(row, "SitusStreet").split())
    return _NUMBERED.sub(lambda m: ordinal(m[1]).upper() + " ", st, count=1)


def direction(row):
    """The roll's single-letter street direction (N, S, E, W), or ""."""
    d = _text(row, "SitusDirection").upper()
    return d if d in ("N", "S", "E", "W") else ""


def unit(row):
    """SitusUnit without its leading '#', 'UNIT', 'APT', 'NO', 'STE' or 'SUITE' ('UNIT' and
    'APT' also when glued on): "UNIT   A" -> "A", "##A" -> "A", "APT NO 1" -> "1",
    "UNITSA-H" -> "A-H". None when nothing is left."""
    u = " ".join(_text(row, "SitusUnit").upper().split())
    while True:
        rest = _UNIT_PREFIX.sub("", u, count=1)
        if rest == u:
            break
        u = rest
    return u or None


def year_built(row):
    """YearBuilt as an int, or None when 0, blank or before config.MIN_YEAR."""
    yb = _text(row, "YearBuilt")
    if not yb.isdigit():
        return None
    yb = int(yb)
    return yb if yb >= config.MIN_YEAR else None


def house_no(row):
    n = row.get("SitusHouseNo")
    return n if isinstance(n, int) and n > 0 else None


def street(row):
    """Street with direction: "N Figueroa St", "E 1st St"."""
    parts = [_text(row, "SitusDirection"), street_name(row)]
    return proper(" ".join(p for p in parts if p))


def address(row, with_unit=True):
    """"4817 Lockhaven Ave", "1234 1/2 N Figueroa St #5"; None without a house number or street."""
    n, st = house_no(row), street_name(row)
    if not n or not st:
        return None
    raw = _text(row, "SitusStreet")
    parts = [str(n), _text(row, "SitusFraction"), _text(row, "SitusDirection"), st]
    plain = " ".join(p for p in parts if p).title()
    text = proper(" ".join(p for p in parts if p))
    STATS["ordinal"] += bool(_ORDINAL.search(plain))
    STATS["mc"] += bool(_MC.search(plain))
    STATS["possessive"] += bool(_POSSESSIVE.search(plain))
    STATS["numbered"] += st != " ".join(raw.split())
    if not with_unit:
        return text
    raw_unit, u = _text(row, "SitusUnit"), unit(row)
    STATS["unit"] += bool(raw_unit) and u != raw_unit
    return f"{text} #{u}" if u else text


# Misspellings and truncations of a place the roll also spells in full, keyed by the name
# city() would print without them. Chosen by hand from meta.json byCity (names under 200
# footprints, plus the roll's abbreviations of a place it also spells out); a name that could
# mean two places is left alone.
CITY_ALIASES = {
    **dict.fromkeys(("Los Angele", "Los Angles", "Los Anges", "Losangeles", "Los Anegeles",
                     "Los Ageles", "Los Anageles", "Los Ange", "Los Angelres", "Los Angels",
                     "Los Anggeles", "Los Anglels", "Lso Angeles", "Qos Angeles", "Los Angeles Caa",
                     "Los Angeles C A"), "Los Angeles"),
    **dict.fromkeys(("East Los Angele", "E Los Angeles"), "East Los Angeles"),
    **dict.fromkeys(("Sana Clarita", "Sanat Clarita", "Santa Larita"), "Santa Clarita"),
    **dict.fromkeys(("Whitier", "Whittie", "Whitter"), "Whittier"),
    **dict.fromkeys(("La Canada Flt", "La Canad-Flntrdg", "La Canada", "La Canad-Flt",
                     "La Canada-Flintridge", "La Canada Flint", "La Cananda Flt",
                     "La Canada Flintrige", "La Canada Flintrudge", "La Canada Flntrdg",
                     "La Canada Flt Ca A", "La Canada Flt Ca T", "La Canada Fl Ca A"),
                    "La Canada Flintridge"),
    **dict.fromkeys(("Rolling Hills Es", "Rolling Hills Estat", "Rllng Hls Est",
                     "Rolling Hills Est", "Rolling Hills Ests", "Roll Hills Estates"),
                    "Rolling Hills Estates"),
    **dict.fromkeys(("Rolling Hils", "Rollings Hills", "Rolling Hls"), "Rolling Hills"),
    **dict.fromkeys(("Rncho Palos Vrds", "Rncho Pls Vrd", "Rch Palos Vrd", "Rancho Palos Verde",
                     "Rancho Palos Vrds", "Rch Palos Verdes", "Rch Palos Vrds", "Rancho Pls Verdes"),
                    "Rancho Palos Verdes"),
    **dict.fromkeys(("Palos Verdes Est", "Pls Vrds Est", "Palos Verdes Estate"), "Palos Verdes Estates"),
    **dict.fromkeys(("Hawaiian Gardns", "Hawaiian Gdns", "Hawaiian Gradens"), "Hawaiian Gardens"),
    "W Hollywood": "West Hollywood",
    "Manhattan Bch": "Manhattan Beach",
    **dict.fromkeys(("Rowland Hts", "Rowland Hghts", "Rowland Hgts", "Rowland Height",
                     "Rowland Heigths", "Rorland Heights", "Rowlan Heights", "Rowland Heghts",
                     "Rowland Heughts", "Rowland Heights Cca"), "Rowland Heights"),
    **dict.fromkeys(("Hacienda Hts", "Hacienda Hgts", "Hacienda Height", "Hacienda Hghts",
                     "Hacinda Heights", "Hacienda Heights C", "Hacienda Hieghts", "Haciena Heights",
                     "Hacienda Heigths", "Haciendaheights", "Hcienda Heights"), "Hacienda Heights"),
    **dict.fromkeys(("Santa Fe Sprngs", "Santa Fe Spgs"), "Santa Fe Springs"),
    **dict.fromkeys(("Westlake Villg", "Westlake Vlg", "West Lake Village", "Westlake Villge"),
                    "Westlake Village"),
    "City Industry": "City Of Industry",
    **dict.fromkeys(("Elizabeth Lk", "Elizabetj Lk"), "Elizabeth Lake"),
    **dict.fromkeys(("Lake L A", "Lake Los Angele", "Lake La"), "Lake Los Angeles"),
    "Toponga": "Topanga",
    **dict.fromkeys(("N Hollywood", "N. Hollywood", "No Hollywood"), "North Hollywood"),
    **dict.fromkeys(("So San Gabriel", "S San Gabriel", "So. San Gabriel", "S.San Gabriel",
                     "South San Gabrie", "South San Grabriel"), "South San Gabriel"),
    **dict.fromkeys(("W Covina", "West Covia", "West Covin"), "West Covina"),
    **dict.fromkeys(("S El Monte", "So El Monte", "S. El Monte", "So. El Monte"), "South El Monte"),
    **dict.fromkeys(("So Pasadena", "S Pasadena", "So.Pasadena"), "South Pasadena"),
    **dict.fromkeys(("Southgate", "So Gate"), "South Gate"),
    **dict.fromkeys(("La Habra Hts", "La Habra Hgts", "La Habra Hghts"), "La Habra Heights"),
    **dict.fromkeys(("Laverne", "La Vern"), "La Verne"),
    **dict.fromkeys(("Canyon Cntry", "Canyon Countr"), "Canyon Country"),
    "Baldwin Pk": "Baldwin Park",
    "Woodland Hls": "Woodland Hills",
    "Hermosa Bch": "Hermosa Beach",
    **dict.fromkeys(("La Cresenta", "La Crecenta", "Lacrescenta", "La Crescent", "La Cescent"),
                    "La Crescenta"),
    **dict.fromkeys(("Harbor Ctiy", "Harbor Cit"), "Harbor City"),
    **dict.fromkeys(("Aqua Dulce", "Afua Dulce", "Agua Duice", "Agua Dulca", "Agua Dule", "Aguadulce"),
                    "Agua Dulce"),
    "Liano": "Llano",
    **dict.fromkeys(("Litterock", "Little Rock"), "Littlerock"),
    **dict.fromkeys(("Palmdle", "Paldmale", "Palmdael"), "Palmdale"),
    "Redondo Bch": "Redondo Beach",
    **dict.fromkeys(("Alta Dena", "Altaden"), "Altadena"),
    "Casticc": "Castaic",
    "Elmonte": "El Monte",
    "Leona Valle": "Leona Valley",
    **dict.fromkeys(("Pacific Plsds", "Pacific Palasades", "Pacific Palisaades"), "Pacific Palisades"),
    **dict.fromkeys(("Pearlblossom", "Pearblassom"), "Pearblossom"),
    "Monterey Pk": "Monterey Park",
    "Huntington Pk": "Huntington Park",
    "Lamirada": "La Mirada",
    "Lake Huges": "Lake Hughes",
    **dict.fromkeys(("Quartz Hills", "Quarte Hill"), "Quartz Hill"),
    "Saugu": "Saugus",
    **dict.fromkeys(("Stevenson Rnh", "Stenson Ranch"), "Stevenson Ranch"),
    "Valyerno": "Valyermo",
    **dict.fromkeys(("Willowbrooks", "Willow Brook"), "Willowbrook"),
    "Temple Cit": "Temple City",
    **dict.fromkeys(("San Gabrie", "San Babriel", "San Grabriel"), "San Gabriel"),
    **dict.fromkeys(("Chatswoth", "Chatworth"), "Chatsworth"),
    "Sun Vally": "Sun Valley",
    "Sun Vilage": "Sun Village",
    "Winetka": "Winnetka",
    "Torranc": "Torrance",
    **dict.fromkeys(("Mt Waterman", "Mont Waterman"), "Mount Waterman"),
    "Mt Gleason": "Mount Gleason",
    "Mt Baldy": "Mount Baldy",
    "Mt Wilson": "Mount Wilson",
    **dict.fromkeys(("Sawmill Mt", "Sawhill Mt"), "Sawmill Mountain"),
    "Black Butt": "Black Butte",
    "Basset": "Bassett",
    **dict.fromkeys(("Domiguez", "Domingues", "Domniguez", "Domninguez"), "Dominguez"),
    **dict.fromkeys(("Rncho Domingz", "Rancho Domiguez", "Ranch Dominguez"), "Rancho Dominguez"),
    "Calabassas": "Calabasas",
    "Mailbu": "Malibu",
    **dict.fromkeys(("Glandale", "Glenoale", "Glenda"), "Glendale"),
    **dict.fromkeys(("Comton", "Copmpton"), "Compton"),
    "Cudahay": "Cudahy",
    "Norwal": "Norwalk",
    "Walnu": "Walnut",
    "Lancasterc": "Lancaster",
    **dict.fromkeys(("La Puenta", "Lapuente"), "La Puente"),
    "Aretesia": "Artesia",
    "Wilminton": "Wilmington",
    "Velencia": "Valencia",
    "San Diams": "San Dimas",
    "Westhills": "West Hills",
    "Valverde": "Val Verde",
}


def city(row):
    """SitusCity in title case, without trailing state words or punctuation, aliased:
    "LOS ANGELES CA" -> "Los Angeles", "WHITIER" -> "Whittier"."""
    raw = " ".join(_text(row, "SitusCity").upper().split())
    name = proper(_STATE.sub("", raw)) or None
    alias = CITY_ALIASES.get(name)
    if alias:
        STATS["city:" + name] += 1
        return alias
    return name


# The roll's TaxRateArea_CITY spellings that differ from the city's own name, keyed by the
# name proper() prints. The roll lists all 88 incorporated cities plus "UNINCORPORATED".
JURISDICTION_ALIASES = {
    "Industry": "City of Industry",
    "La Canada-Flintridge": "La Canada Flintridge",
    "West Lake Village": "Westlake Village",
}
_JURISDICTION = re.compile(r"[A-Z][A-Z .'-]*")


def jurisdiction(row):
    """TaxRateArea_CITY as a city name: "WEST LAKE VILLAGE  " -> "Westlake Village",
    "UNINCORPORATED" -> "Unincorporated". None when blank or not a name."""
    raw = " ".join(_text(row, "TaxRateArea_CITY").upper().split())
    if not _JURISDICTION.fullmatch(raw):
        return None
    name = proper(raw)
    return JURISDICTION_ALIASES.get(name, name)


def zip5(row):
    z = _text(row, "SitusZIP5")
    return z if len(z) == 5 and z.isdigit() else None


def units(row):
    u = row.get("Units")
    return u if isinstance(u, int) and u > 1 else None


def block_key(row):
    """[{dir}-]{street-slug}-{hundred}-{even|odd}-{zip5}: "n-spring-st-200-even-90012". The
    slug is the normalised street name (street_name), so the N and S halves of a street are
    different blocks; the ZIP is always the last part, hundred and side the two before it."""
    n, st, z = house_no(row), street_name(row), zip5(row)
    if not n or not st or not z:
        return None
    side = "even" if n % 2 == 0 else "odd"
    d = direction(row).lower()
    slug = st.lower().replace(" ", "-")
    return f"{d + '-' if d else ''}{slug}-{(n // 100) * 100}-{side}-{z}"
