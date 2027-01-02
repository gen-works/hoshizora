"""Compare the Stage A proof with JPL Horizons. Research-time access only."""
from argparse import ArgumentParser
from collections import Counter
import csv
from datetime import datetime, timedelta, timezone
import json
from math import atan, atan2, cos, degrees, hypot, radians, sin, tan
from pathlib import Path
import subprocess
from time import sleep
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import urlopen

PROBE = Path(__file__).with_name("solar-probe.cjs")
TOKYO = (139.69167, 35.68944, 0)
TEKAPO = (170.48033, -44.00641, 0)
PLANETS = {"Mercury": 199, "Venus": 299, "Mars": 499, "Jupiter": 599, "Saturn": 699,
           "Uranus": 799, "Neptune": 899, "Pluto": 999}
GALILEANS = {"io": 501, "europa": 502, "ganymede": 503, "callisto": 504}
OTHER = {"Phobos": (401, "Mars"), "Deimos": (402, "Mars"), "Titan": (606, "Saturn"),
         "Enceladus": (602, "Saturn"), "Rhea": (605, "Saturn"), "Iapetus": (608, "Saturn"),
         "Titania": (703, "Uranus"), "Oberon": (704, "Uranus"), "Triton": (801, "Neptune"),
         "Charon": (901, "Pluto")}
GRID = ["1899-12-31T15:00:00Z"] + [f"{year}-07-01T12:00:00Z" for year in range(1900, 2101, 5)]
GRID += ["2025-03-23T12:00:00Z", "2025-11-23T12:00:00Z", "2100-12-31T23:59:00Z"]
MODERN = [(datetime(2026, 12, 20, tzinfo=timezone.utc) + timedelta(hours=hour)).isoformat().replace("+00:00", "Z")
          for hour in range(49)]
TOKYO_DATES = sorted(set(GRID + MODERN))
TEKAPO_DATES = ["1900-07-01T12:00:00Z", "2000-07-01T12:00:00Z", "2026-12-20T12:00:00Z",
                 "2026-12-20T18:00:00Z", "2100-07-01T12:00:00Z"]
MARSGALLERY = {"1900-07-01T12:00:00Z", "2050-07-01T12:00:00Z", "2100-07-01T12:00:00Z",
               "2026-12-20T12:00:00Z", "2026-12-20T18:00:00Z"}

def number(value):
    try:
        return float(value)
    except (ValueError, TypeError):
        return None

def horizons(target, site, dates, cache):
    all_rows = {}
    for start in range(0, len(dates), 24):
        models, rows = horizons_batch(target, site, dates[start:start + 24], cache)
        all_rows.update(rows)
    return models, all_rows

def horizons_batch(target, site, dates, cache):
    signature = "-".join(str(x) for x in (target, site[0], len(dates), dates[0][:10], dates[-1][:10]))
    stored = cache / (signature + ".txt")
    if stored.exists():
        response = stored.read_text()
    else:
        times = " ".join(f"{datetime.fromisoformat(utc).timestamp() / 86400 + 2440587.5:.10f}" for utc in dates)
        params = dict(format="text", COMMAND=f"'{target}'", CENTER="'coord@399'", COORD_TYPE="'GEODETIC'",
                      SITE_COORD="'" + ",".join(map(str, site)) + "'", EPHEM_TYPE="'OBSERVER'",
                      TLIST=f"'{times}'", QUANTITIES="'1,4,9,10,12,13,14,17,20'", CSV_FORMAT="'YES'",
                      ANG_FORMAT="'DEG'", EXTRA_PREC="'YES'", APPARENT="'AIRLESS'")
        request = "https://ssd.jpl.nasa.gov/api/horizons.api?" + urlencode(params)
        for attempt in range(3):
            try:
                with urlopen(request, timeout=20) as source:
                    response = source.read().decode()
                break
            except HTTPError as error:
                if error.code not in (429, 502, 503, 504) or attempt == 2:
                    raise
                sleep(1 + attempt)
        stored.write_text(response)
    if "$$SOE" not in response:
        raise ValueError((target, response[-550:]))
    before, after = response.split("$$SOE")
    model = next(x.strip() for x in before.splitlines() if x.startswith("Target body name:"))
    solar_model = next(x.strip() for x in before.splitlines() if x.startswith("Center body name:"))
    columns = next(x for x in reversed(before.splitlines()) if "R.A.___(ICRF)" in x)
    fields = [value.strip() for value in next(csv.reader([columns]))]
    observations = list(csv.reader(after.split("$$EOE")[0].strip().splitlines()))
    assert len(observations) == len(dates), (target, len(observations), len(dates))
    parsed = {}
    for utc, values in zip(dates, observations, strict=True):
        stamp = datetime.strptime(values[0].strip(), "%Y-%b-%d %H:%M:%S.%f").replace(tzinfo=timezone.utc)
        assert abs((stamp - datetime.fromisoformat(utc)).total_seconds()) < .05, (utc, stamp)
        row = dict(zip(fields, map(str.strip, values)))
        parsed[utc] = {"ra": number(row["R.A.___(ICRF)"]), "dec": number(row["DEC____(ICRF)"]),
                       "azimuth": number(row["Azimuth_(a-app)"]), "altitude": number(row["Elevation_(a-app)"]),
                       "mag": number(row["APmag"]), "phase": number(row["Illu%"]), "diameter": number(row["Ang-diam"]),
                       "opening": number(row["ObsSub-LAT"]), "poleAngle": number(row["NP.ang"]),
                       "primarySeparation": number(row["ang-sep"]), "event": row["vis."], "au": number(row["delta"])}
    return (model, solar_model), parsed

def offset(target, center):
    ra, dec = radians(target["ra"]), radians(target["dec"])
    center_ra, center_dec = radians(center["ra"]), radians(center["dec"])
    d = ra - center_ra
    depth = sin(center_dec) * sin(dec) + cos(center_dec) * cos(dec) * cos(d)
    e = cos(dec) * sin(d)
    n = cos(center_dec) * sin(dec) - sin(center_dec) * cos(dec) * cos(d)
    return degrees(atan(e / depth)) * 3600, degrees(atan(n / depth)) * 3600

def separation(a, b, ra="ra", dec="dec"):
    r1, r2, d1, d2 = map(radians, (a[ra], b[ra], a[dec], b[dec]))
    return degrees(atan2(hypot(cos(d2) * sin(r2 - r1), cos(d1) * sin(d2) -
                              sin(d1) * cos(d2) * cos(r2 - r1)),
                         sin(d1) * sin(d2) + cos(d1) * cos(d2) * cos(r2 - r1)))

def statistics(values):
    values = sorted(values)
    if not values:
        return None
    return {"n": len(values), "min": round(values[0], 5), "max": round(values[-1], 5),
            "p95": round(values[int(.95 * (len(values)-1))], 5)}

def compare(cache, output):
    cases = [{"utc": utc, "site": site} for site, dates in [(TOKYO, TOKYO_DATES), (TEKAPO, TEKAPO_DATES)] for utc in dates]
    facts = json.loads(subprocess.check_output(["node", str(PROBE)], input=json.dumps(cases), text=True))
    report = {"counts": [len(TOKYO_DATES), len(TEKAPO_DATES)], "msPerSample": facts["msPerSample"],
              "functions": facts["satellitesAvailable"], "targets": {}, "satellites": {}, "additional": {},
              "midpoint30SecondsArcsec": facts["interpolationError"],
              "sharedEpochErrorArcsec": statistics(sample["sharedEpochError"] for sample in facts["samples"])}
    independent = {}
    for label, target in (PLANETS | GALILEANS).items():
        model, tokyo = horizons(target, TOKYO, TOKYO_DATES, cache)
        _, tekapo = horizons(target, TEKAPO, TEKAPO_DATES, cache)
        independent[label] = (model, {TOKYO: tokyo, TEKAPO: tekapo})
    for name in PLANETS:
        model, columns = independent[name]
        data = [(sample["planets"][name], columns[tuple(sample["site"])][sample["utc"]]) for sample in facts["samples"]]
        part = {"models": model, "icrfArcsec": statistics(separation(a, b) * 3600 for a, b in data),
                "altazDeg": statistics(separation(a, b, "azimuth", "altitude") for a, b in data),
                "engineMagnitude": statistics(a["mag"] for a, b in data),
                "magnitudeDifference": statistics(abs(a["mag"] - b["mag"]) for a, b in data if b["mag"] is not None),
                "diameterArcsec": statistics(a["diameter"] for a, b in data),
                "diameterErrorArcsec": statistics(abs(a["diameter"] - b["diameter"]) for a, b in data if b["diameter"] is not None),
                "phaseErrorPctPt": statistics(abs(a["fraction"] * 100 - b["phase"]) for a, b in data if b["phase"] is not None)}
        if name == "Saturn":
            def planetocentric(geodetic):
                return degrees(atan((54364 / 60268) ** 2 * tan(radians(geodetic))))
            part.update(openingErrorsDeg=statistics(abs(a["opening"] - planetocentric(b["opening"])) for a, b in data),
                        tiltAbsErrorsDeg=statistics(abs(abs(a["ringTilt"]) - abs(planetocentric(b["opening"]))) for a, b in data),
                        # Major ring axis is not directed. Compare the pole axis modulo 180°.
                        polePAErrorsDeg=statistics(abs((a["poleAngle"] - b["poleAngle"] + 90) % 180 - 90) for a, b in data),
                        modern=[{"date": case["utc"], "engine": a, "horizons": b} for (a, b), case in zip(data, cases, strict=True)
                                if case["site"] == TOKYO and case["utc"] in ["2025-03-23T12:00:00Z", "2026-12-20T12:00:00Z"]])
        report["targets"][name] = part
    for name in GALILEANS:
        model, data = independent[name]
        errors = []
        vis = Counter()
        mismatches = []
        lighttime = []
        for sample in facts["samples"]:
            site, utc = tuple(sample["site"]), sample["utc"]
            current = next(row for row in sample["jupiter"]["moons"] if row["name"] == name)
            ref = data[site][utc]
            center = independent["Jupiter"][1][site][utc]
            e, n = offset(ref, center)
            errors.append(hypot(current["east"] - e, current["north"] - n))
            lighttime.append(current["lightDifferenceSeconds"])
            vis[(current["event"], ref["event"])] += 1
            if current["event"] != "clear" or ref["event"] not in ("*", "n/a"):
                mismatches.append([utc, current["event"], ref["event"], round(current["limbMarginArcsec"], 3)])
        report["satellites"][name] = {"models": model, "relativeErrorsArcsec": statistics(errors),
                                      "deltaLightSeconds": statistics(lighttime),
                                      "visibility": [[*key, count] for key, count in vis.items()],
                                      "eventRows": mismatches,
                                      "mag": statistics(x["mag"] for x in data[TOKYO].values() if x["mag"] is not None)}
    for name, (target, parent) in OTHER.items():
        dates = sorted(MARSGALLERY | set(MODERN[::4]))
        try:
            model, data = horizons(target, TOKYO, dates, cache)
            separations = [separation(row, independent[parent][1][TOKYO][utc]) * 3600 for utc, row in data.items()]
            report["additional"][name] = {"models": model, "parent": parent, "separationArcsec": statistics(separations),
                                          "mag": statistics(x["mag"] for x in data.values() if x["mag"] is not None),
                                          "representative": data["2026-12-20T12:00:00Z"],
                                          "boundaryDates": [dates[0], dates[-1]]}
        except (OSError, ValueError) as error:
            report["additional"][name] = {"error": str(error)}
    sample = next(row for row in facts["samples"] if row["utc"] == "2026-12-20T18:00:00Z" and tuple(row["site"]) == TOKYO)
    report["previewCase"] = {
        "jupiter": sample["jupiter"], "planet": sample["planets"]["Jupiter"],
        "saturn": next(row["planets"]["Saturn"] for row in facts["samples"] if row["utc"] == "2026-12-20T12:00:00Z" and tuple(row["site"]) == TOKYO),
        "saturnReference": independent["Saturn"][1][TOKYO]["2026-12-20T12:00:00Z"],
        "saturnEdge": next(row["planets"]["Saturn"] for row in facts["samples"] if row["utc"] == "2025-03-23T12:00:00Z" and tuple(row["site"]) == TOKYO),
        "titan": report["additional"]["Titan"],
    }
    output.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n")
    print(f"{len(cases)} site-time samples. Saved {output}.")

if __name__ == "__main__":
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("cache", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    args.cache.mkdir(parents=True, exist_ok=True)
    compare(args.cache, args.output)
