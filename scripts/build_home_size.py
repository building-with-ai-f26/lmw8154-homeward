"""Size of new single-family homes in Pacific Palisades, before vs. since the fire.

Reads:  private/raw-data/Building_and_Safety_-_Building_Permits_Issued*.csv (git-ignored)
Writes: docs/market-data/home-size.json (medians and counts only; no addresses or permit numbers)

Declared permit valuation is NOT used: owners declare it to set permit fees, and it runs far
below real construction cost, so it would mislead as a cost benchmark.
Run: python3 scripts/build_home_size.py
"""
import csv, glob, json, os, statistics, datetime

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
csv.field_size_limit(10**9)
src = sorted(glob.glob(os.path.join(ROOT, "private", "raw-data", "Building_and_Safety_-_Building_Permits_Issued*.csv")))
if not src: raise SystemExit("Missing raw permit file")

def day(s):
    s = (s or "").strip()[:10]
    try:
        if "/" in s: m, d, y = s.split()[0].split("/"); return datetime.date(int(y), int(m), int(d))
        return datetime.date.fromisoformat(s)
    except ValueError: return None

FIRE = datetime.date(2025, 1, 7)
before, since = [], []
with open(src[0], newline="") as f:
    for r in csv.DictReader(f):
        if not r["ZIP_CODE"].startswith("90272"): continue
        if not (r["PERMIT_TYPE"] == "Bldg-New" and r["USE_DESC"] == "Dwelling - Single Family"): continue
        d = day(r["ISSUE_DATE"])
        try: sf = float(r["SQUARE_FOOTAGE"] or 0)
        except ValueError: continue
        if not d or sf < 500 or sf > 30000: continue   # drop blanks and obvious entry errors
        (since if d >= FIRE else before).append(sf)

def summary(xs):
    xs = sorted(xs)
    return {"permits": len(xs), "median_sq_ft": round(statistics.median(xs)),
            "middle_half_sq_ft": [round(xs[len(xs) // 4]), round(xs[3 * len(xs) // 4])]}

out = {
    "title": "Pacific Palisades: size of new single-family homes, before vs. since the fire",
    "area": "ZIP 90272 (City of Los Angeles)",
    "before_fire": dict(summary(before), period="Jan 2020 – Jan 6, 2025"),
    "since_fire": dict(summary(since), period="Jan 7, 2025 – latest data"),
    "definition": "Square footage on 'Bldg-New' permits for 'Dwelling - Single Family'. Excludes blanks and sizes under 500 or over 30,000 sq ft.",
    "caveat": "Permits show what owners plan to build, not what gets finished. Before the fire only 156 new homes were permitted in five years, so that median rests on a small number of homes.",
    "source": "City of Los Angeles, Department of Building and Safety, 'Building Permits Issued from 2020 to Present' (data.lacity.org). Provided as is; may contain errors.",
    "built_on": datetime.date.today().isoformat(),
}
with open(os.path.join(ROOT, "docs", "market-data", "home-size.json"), "w") as f: json.dump(out, f, indent=1)
print(json.dumps({k: out[k] for k in ("before_fire", "since_fire")}))
