"""Compare the browser's horizon coordinates against Astropy using the original HYG CSV."""
import argparse
import csv
import json
from pathlib import Path
import subprocess

import astropy
from astropy import units as u
from astropy.coordinates import AltAz, EarthLocation, SkyCoord
from astropy.time import Time
from astropy.utils import iers
import numpy as np

# Independent reference coordinates for the five supported observation sites.
LOCATIONS = {
    "naha": (26 + 12 / 60 + 44 / 3600, 127 + 40 / 60 + 44 / 3600),
    "tokyo": (35.68944, 139.69167),
    "sapporo": (43.06417, 141.34694),
    "osaka": (34.68639, 135.52000),
    "fukuoka": (33.60639, 130.41806),
}
CASES = [
    ("naha", "2026-11-28T12:00:00Z"), ("naha", "2026-11-28T14:00:00Z"),
    ("naha", "2026-11-28T18:00:00Z"), ("naha", "2026-11-29T12:00:00Z"),
    ("tokyo", "2026-02-07T12:00:00Z"), ("sapporo", "2026-08-16T12:00:00Z"),
    ("osaka", "1899-12-31T15:00:00Z"), ("fukuoka", "1950-07-01T11:00:00Z"),
    ("tokyo", "2100-12-31T14:59:59Z"), ("naha", "2026-11-28T16:00:00Z"),
]
ROOT = Path(__file__).resolve().parents[1]
MAX_ERROR_DEG = 0.01

BROWSER_COORDS = """
const fs = require("node:fs");
const vm = require("node:vm");
const context = vm.createContext({});
for (const file of ["astronomy-engine-2.1.19.min.js", "hyg-v4.1-stars.js", "sky.js", "observation.js"]) {
  const filename = "docs/assets/" + file;
  vm.runInContext(fs.readFileSync(filename, "utf8"), context, { filename });
}
const sky = context.NightSky;
const stars = context.HYG_STARS.map(sky.prepareStar);
const results = JSON.parse(process.argv[1]).map(([key, date]) => {
  const { latitude, longitude } = context.Observation.cities[key];
  const observer = sky.createObserver(latitude, longitude);
  const frame = sky.observingFrame(Date.parse(date), observer);
  return stars.map((star) => {
    const { azimuth, altitude } = sky.horizontalCoordinates(sky.horizontalVector(star, frame));
    return [star.id, azimuth, altitude];
  });
});
console.log(JSON.stringify(results));
"""


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("catalog", type=Path)
    args = parser.parse_args()

    iers.conf.auto_download = False
    iers.conf.iers_degraded_accuracy = "warn"
    with args.catalog.open(newline="", encoding="utf-8") as file:
        stars = [row for row in csv.DictReader(file)
                 if row["id"] != "0" and row["mag"] and float(row["mag"]) <= 6.5]

    def column(name):
        return np.array([float(row[name]) for row in stars])

    coordinates = SkyCoord(
        ra=column("rarad") * u.rad, dec=column("decrad") * u.rad,
        pm_ra_cosdec=column("pmra") * u.mas/u.yr, pm_dec=column("pmdec") * u.mas/u.yr,
        distance=np.where(column("dist") < 100000, column("dist"), 10000) * u.pc,
        radial_velocity=column("rv") * u.km/u.s, obstime=Time("J2000"), frame="icrs",
    )
    raw = subprocess.check_output(["node", "-e", BROWSER_COORDS, json.dumps(CASES)], cwd=ROOT, text=True)
    ids = column("id")
    names = {row["proper"]: index for index, row in enumerate(stars) if row["proper"]}
    print(f"Astropy {astropy.__version__} | {len(stars):,} stars | limit {MAX_ERROR_DEG}°")
    for (city, date), positions in zip(CASES, json.loads(raw), strict=True):
        latitude, longitude = LOCATIONS[city]
        location = EarthLocation.from_geodetic(longitude * u.deg, latitude * u.deg, 0 * u.m)
        instant = Time(date.removesuffix("Z"), scale="utc")
        frame = AltAz(obstime=instant, location=location, pressure=0 * u.hPa)
        expected = coordinates.apply_space_motion(new_obstime=instant).transform_to(frame)
        actual_ids, azimuth, altitude = np.array(positions).T
        np.testing.assert_array_equal(actual_ids, ids)
        actual = SkyCoord(az=azimuth * u.deg, alt=altitude * u.deg, frame=frame)
        # Spherical separation stays meaningful close to the zenith.
        error = actual.separation(expected).deg
        print(f"{city} {date}: max={error.max():.6f}°, mean={error.mean():.6f}°")
        if (city, date) == CASES[0]:
            for name in ("Achernar", "Diphda", "Fomalhaut", "Sirius", "Polaris"):
                i = names[name]
                print(f"  {name}: az {azimuth[i]:.3f}° vs {expected.az.deg[i]:.3f}°, "
                      f"alt {altitude[i]:.3f}° vs {expected.alt.deg[i]:.3f}°")
        if error.max() >= MAX_ERROR_DEG:
            raise SystemExit(f"FAIL: {error.max():.6f}° >= {MAX_ERROR_DEG}°")
    print("PASS")


if __name__ == "__main__":
    main()
