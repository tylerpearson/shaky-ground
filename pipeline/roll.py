"""Assessor roll row helpers: year built, address, city, ZIP, units and block key.

Adapted from ~/projects/la-city-map/pipeline/parcels.py.
"""
import config


def _text(row, key):
    return (row.get(key) or "").strip()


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
    """Street with direction, title case: "N Figueroa St"."""
    parts = [_text(row, "SitusDirection"), _text(row, "SitusStreet")]
    return " ".join(p for p in parts if p).title()


def address(row, unit=True):
    """"4817 Lockhaven Ave", "1234 1/2 N Figueroa St #5"; None without a house number or street."""
    n, st = house_no(row), _text(row, "SitusStreet")
    if not n or not st:
        return None
    parts = [str(n), _text(row, "SitusFraction"), _text(row, "SitusDirection"), st]
    text = " ".join(p for p in parts if p).title()
    u = _text(row, "SitusUnit")
    return f"{text} #{u}" if unit and u else text


def city(row):
    """SitusCity in title case, without the trailing state ("LOS ANGELES CA" -> "Los Angeles")."""
    words = _text(row, "SitusCity").split()
    if words and words[-1] == "CA":
        words.pop()
    return " ".join(words).title() or None


def zip5(row):
    z = _text(row, "SitusZIP5")
    return z if len(z) == 5 and z.isdigit() else None


def units(row):
    u = row.get("Units")
    return u if isinstance(u, int) and u > 1 else None


def block_key(row):
    """{street-slug}-{hundred}-{even|odd}-{zip5}; the ZIP is always the last part. The slug is
    the SitusStreet only (as la-city-map), so N and S halves of a street share a slug."""
    n, st, z = house_no(row), _text(row, "SitusStreet"), zip5(row)
    if not n or not st or not z:
        return None
    side = "even" if n % 2 == 0 else "odd"
    return f"{st.lower().replace(' ', '-')}-{(n // 100) * 100}-{side}-{z}"
