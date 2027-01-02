"""Extract small CC BY-SA catalogue samples and ephemeris results for the browser proof."""
from argparse import ArgumentParser
import csv
import json
from math import cos, radians, sin
from pathlib import Path

from audit_ephemeris import offset

PLEIADES = {17447, 17457, 17489, 17532, 17537, 17566, 17661, 17805, 17809}

def main(catalog, ephemeris, hyg, destination):
    selected = json.loads(catalog.read_text())["representative"]
    solar = json.loads(ephemeris.read_text())["previewCase"]
    sampled = []
    with hyg.open() as stream:
        for star in csv.DictReader(stream):
            if star["id"] == "0" or not star["mag"] or float(star["mag"]) > 6.5:
                continue
            sampled.append(star)
    deep_sky = []
    for r in selected:
        item = {k: r[k] for k in ("Name", "Type", "label", "RAdeg", "Decdeg", "MajAx", "MinAx", "PosAng", "V-Mag", "B-Mag", "deep")}
        if r["Name"] in ("Mel022", "NGC2632"):
            ra, dec = radians(r["RAdeg"]), radians(r["Decdeg"])
            points = []
            for star in sampled:
                if r["Name"] == "Mel022" and int(star["id"]) not in PLEIADES:
                    continue
                ra_s, dec_s = float(star["rarad"]), float(star["decrad"])
                if sin(dec_s) * sin(dec) + cos(dec_s) * cos(dec) * cos(ra_s - ra) < cos(radians(2.4)):
                    continue
                e, n = offset({"ra": float(star["ra"]) * 15, "dec": float(star["dec"])},
                              {"ra": r["RAdeg"], "dec": r["Decdeg"]})
                points.append([round(e, 3), round(n, 3), float(star["mag"]), star["proper"] or None])
            item["stars"] = points
        deep_sky.append(item)
    # Titan must be plotted relative to the same JPL centre, not the AE Saturn
    # absolute position, whose independent model can differ by several arcseconds.
    titan = solar["titan"]["representative"]
    titan["east"], titan["north"] = offset(titan, solar["saturnReference"])
    sample_ids = {s["proper"]: s for s in sampled if s["proper"] in ("Alcyone", "Aldebaran")}
    missing = next(s for s in sampled if not s["ci"] and not s["spect"])
    spectra = [sample_ids["Alcyone"], sample_ids["Aldebaran"], missing]
    stars = [{"name": s["proper"] or f"HYG {s['id']}", "spect": s["spect"] or None, "bv": float(s["ci"]) if s["ci"] else None,
              "mag": float(s["mag"]), "pc": float(s["dist"]) if float(s["dist"]) < 100000 else None}
             for s in spectra]
    data = {"deep": deep_sky, "solar": solar, "stars": stars}
    destination.write_text(
        "// Stage A only. Derived OpenNGC and HYG samples, CC BY-SA 4.0. See README.md.\n"
        "// JPL Horizons comparisons and Astronomy Engine output are numerical samples.\n"
        "globalThis.StageAData = " + json.dumps(data, ensure_ascii=False, separators=(",", ":")) + ";\n")

if __name__ == "__main__":
    parser = ArgumentParser(description=__doc__)
    for name in ("catalog", "ephemeris", "hyg", "destination"):
        parser.add_argument(name, type=Path)
    args = parser.parse_args()
    main(args.catalog, args.ephemeris, args.hyg, args.destination)
