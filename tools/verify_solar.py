"""Independently check V4 against Astropy/Skyfield and the JPL DE440s ephemeris."""
import argparse
from collections import defaultdict
from datetime import datetime, timedelta, timezone
import json
from pathlib import Path
import subprocess

from astropy import units as u
from astropy.coordinates import AltAz, EarthLocation, SkyCoord, get_body, solar_system_ephemeris
from astropy.time import Time
from astropy.utils import iers
import numpy as np
from skyfield import almanac
from skyfield.api import load, load_file
from skyfield.magnitudelib import planetary_magnitude

ROOT = Path(__file__).resolve().parents[1]
JST = timezone(timedelta(hours=9))
SITES = {
    "naha": (26 + 12 / 60 + 44 / 3600, 127 + 40 / 60 + 44 / 3600),
    "tokyo": (35.68944, 139.69167),
    "sapporo": (43.06417, 141.34694),
    "osaka": (34.68639, 135.52000),
    "fukuoka": (33.60639, 130.41806),
    "tekapo": (-44.00641, 170.48033),
    "north_pole": (90, 0),
    "south_pole": (-90, 0),
}
SEASONS = ("2026-03-20", "2026-06-21", "2026-09-23", "2026-12-22")
EVENT_CASES = [(site, date) for site in ("naha", "sapporo") for date in SEASONS]
CASES = [
    ("naha", "1899-12-31T15:00:00Z"), ("tokyo", "2100-12-31T14:59:37Z"),
    ("sapporo", "1950-07-01T11:00:00Z"), ("osaka", "2000-01-01T08:35:10Z"),
    ("fukuoka", "2026-11-28T12:00:00Z"), ("naha", "2026-11-17T07:00:00Z"),
    ("naha", "2026-11-28T14:59:55Z"), ("naha", "2026-11-28T15:00:05Z"),
] + [(city, date + "T03:00:00Z") for city, date in EVENT_CASES] + [
    ("tekapo", "2026-12-10T10:59:59Z"), ("tekapo", "2026-12-10T11:00:00Z"),
] + [(pole, f"{season}T{hour:02d}:00:00Z")
     for pole in ("north_pole", "south_pole")
     for season in (SEASONS[1], SEASONS[3]) for hour in (0, 6, 12, 18, 21)]

BROWSER_CODE = r"""
const fs = require("node:fs");
const vm = require("node:vm");
const world = vm.createContext({ Date });
for (const file of ["astronomy-engine-2.1.19.min.js", "sky.js", "view.js",
  "locations.js", "observation.js", "sky-frames.js", "solar-system.js"]) {
  vm.runInContext(fs.readFileSync("docs/assets/" + file, "utf8"), world, { filename: file });
}
const { NightSky: sky, SolarSystem: solar, SkyView: view, Astronomy: engine } = world;
const [cases, events, phases] = JSON.parse(process.argv[1]);
const observerFor = (city) => {
  const { latitude, longitude } = world.Observation.locations[city];
  return sky.createObserver(latitude, longitude);
};
const display = solar.create();
const positions = cases.map(([city, date]) => {
  const bodies = display(Date.parse(date), observerFor(city));
  return bodies.map((body) => {
    const { altitude, azimuth } = sky.horizontalCoordinates(body.vector);
    const result = { key: body.key, altitude, azimuth, mag: body.visualMagnitude };
    if (body.key === "Moon") {
      result.illuminated = body.illuminated;
      result.elongation = body.elongation;
      result.angle = solar.lightAngle(body, view.camera({ azimuth, altitude }, 1000, 500));
    }
    return result;
  });
});
function bisect(lo, hi, signal) {
  const initialSign = Math.sign(signal(lo));
  if (initialSign === Math.sign(signal(hi))) throw Error("Invalid event interval");
  for (let i = 0; i < 23; i += 1) {
    const midpoint = (lo + hi) / 2;
    if (Math.sign(signal(midpoint)) === initialSign) lo = midpoint;
    else hi = midpoint;
  }
  return (lo + hi) / 2;
}
const solarEvents = events.map(([city, date]) => {
  const observer = observerFor(city);
  const midnight = Date.parse(date + "T00:00:00+09:00");
  const at = (time) => display(time, observer)[0];
  return [[4, 10, "altitude"], [10, 14, "meridian"], [15, 21, "altitude"]].map(([lo, hi, kind]) => {
    const time = bisect(midnight + 3600000 * lo, midnight + 3600000 * hi,
      (value) => kind === "altitude" ? at(value).altitude : at(value).vector.y);
    return { time, ...sky.horizontalCoordinates(at(time).vector) };
  });
});
const phaseTimes = phases.map(([date, index]) => {
  const start = new Date(Date.parse(date) - 0.6 * 86400000);
  return engine.SearchMoonPhase(90 * index, start, 1.2).date.valueOf();
});
console.log(JSON.stringify({ positions, solarEvents, phaseTimes }));
"""


def earth_location(city):
    latitude, longitude = SITES[city]
    return EarthLocation.from_geodetic(longitude * u.deg, latitude * u.deg, 0 * u.m)


def altaz(body, time, location):
    frame = AltAz(obstime=time, location=location, pressure=0 * u.hPa)
    return get_body(body, time, location=location).transform_to(frame)


def local_events(city, date):
    location = earth_location(city)
    midnight = datetime.fromisoformat(date).replace(tzinfo=JST).timestamp()
    results = []
    for lo, hi, kind in [(4, 10, "altitude"), (10, 14, "meridian"), (15, 21, "altitude")]:
        lower, upper = midnight + 3600 * lo, midnight + 3600 * hi

        def measure(seconds):
            position = altaz("sun", Time(seconds, format="unix"), location)
            return position.alt.deg if kind == "altitude" else np.sin(position.az.rad)

        initial = np.sign(measure(lower))
        assert initial != np.sign(measure(upper)), (city, date, kind)
        for _ in range(19):
            midpoint = (upper + lower) / 2
            if np.sign(measure(midpoint)) == initial:
                lower = midpoint
            else:
                upper = midpoint
        results.append((lower + upper) / 2)
    return results


def difference_in_degrees(a, b):
    return abs((a - b + 180) % 360 - 180)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("kernel", type=Path, help="Official JPL de440s.bsp")
    args = parser.parse_args()
    kernel = str(args.kernel.resolve())
    iers.conf.auto_download = False
    iers.conf.iers_degraded_accuracy = "warn"

    planets = ["Mercury", "Venus", "Mars", "Jupiter", "Saturn"]
    timescale = load.timescale(builtin=True)
    ephemeris = load_file(kernel)
    try:
        phase_times, phase_numbers = almanac.find_discrete(
            timescale.utc(2026, 11, 1), timescale.utc(2026, 12, 1), almanac.moon_phases(ephemeris))
        phase_cases = [(time.utc_iso(places=3), int(number))
                       for time, number in zip(phase_times, phase_numbers, strict=True)]
        assert sorted(number for _, number in phase_cases) == [0, 1, 2, 3]
        phase_dates = {date for date, _ in phase_cases}
        cases = CASES + [("naha", date) for date, _ in phase_cases]
        raw = subprocess.check_output(
            ["node", "-e", BROWSER_CODE, json.dumps([cases, EVENT_CASES, phase_cases])],
            cwd=ROOT, text=True)
        data = json.loads(raw)
        position_errors = defaultdict(float)
        magnitude_errors = defaultdict(float)
        fraction_error = 0
        angle_error = 0
        event_error = 0
        with solar_system_ephemeris.set(kernel):
            for (city, date), results in zip(cases, data["positions"], strict=True):
                instant = Time(date.removesuffix("Z"), scale="utc")
                location = earth_location(city)
                reference = {row["key"]: altaz(row["key"].lower(), instant, location) for row in results}
                for row in results:
                    name = row["key"]
                    truth = reference[name]
                    actual = SkyCoord(alt=row["altitude"] * u.deg, az=row["azimuth"] * u.deg,
                                      frame=truth.frame.replicate_without_data())
                    position_errors[name] = max(position_errors[name], actual.separation(truth).deg)
                    if name in planets:
                        target = ephemeris[name.lower() + " barycenter"]
                        astrometric = ephemeris["earth"].at(timescale.from_astropy(instant)).observe(target)
                        expected_mag = planetary_magnitude(astrometric)
                        if np.isfinite(expected_mag):
                            magnitude_errors[name] = max(magnitude_errors[name], abs(row["mag"] - expected_mag))
                moon, sun = reference["Moon"], reference["Sun"]
                if city.endswith("_pole"):
                    summer = date.startswith(SEASONS[1]) == (city == "north_pole")
                    predicted = results[0]["altitude"]
                    assert (predicted > 20 if summer else predicted < -20), (city, date, predicted)
                    assert abs(predicted - sun.alt.deg) < 0.01, (city, date, predicted, sun.alt.deg)
                surface = moon.cartesian.xyz.to_value(u.au)
                ray = (sun.cartesian - moon.cartesian).xyz.to_value(u.au)
                illuminated = (1 - np.dot(surface, ray) / np.linalg.norm(surface) / np.linalg.norm(ray)) / 2
                rendered = results[1]
                fraction_error = max(fraction_error, abs(rendered["illuminated"] - illuminated))
                if 12 < rendered["elongation"] < 168:
                    delta = sun.az.rad - moon.az.rad
                    east = np.cos(sun.alt.rad) * np.sin(delta)
                    up = np.cos(moon.alt.rad) * np.sin(sun.alt.rad) - np.sin(moon.alt.rad) * np.cos(sun.alt.rad) * np.cos(delta)
                    true_angle = np.degrees(np.arctan2(-up, east))
                    angle_error = max(angle_error, difference_in_degrees(np.degrees(rendered["angle"]), true_angle))
                if date in phase_dates:
                    print(f"Lunar principal phase {date}: observer lit fraction {rendered['illuminated']:.5f}")

            seasonal = defaultdict(dict)
            for (city, date), actual in zip(EVENT_CASES, data["solarEvents"], strict=True):
                ref_times = local_events(city, date)
                timing = max(abs(event["time"] / 1000 - t) for event, t in zip(actual, ref_times, strict=True))
                event_error = max(event_error, timing)
                seasonal[city][date] = tuple(event["altitude"] if i == 1 else event["azimuth"] for i, event in enumerate(actual))
                rising, transit, setting = seasonal[city][date]
                print(f"{city} {date}: rise az {rising:.2f}°, transit alt {transit:.2f}°, "
                      f"set az {setting:.2f}°, max time difference {timing:.2f} s")
                assert 45 < rising < 135 and 225 < setting < 315
            for days in seasonal.values():
                spring, summer, autumn, winter = (days[date] for date in SEASONS)
                assert summer[0] < spring[0] < winter[0] and summer[0] < autumn[0] < winter[0]
                assert winter[1] < spring[1] < summer[1] and winter[1] < autumn[1] < summer[1]
                assert winter[2] < spring[2] < summer[2] and winter[2] < autumn[2] < summer[2]
            assert seasonal["naha"][SEASONS[1]][1] > seasonal["sapporo"][SEASONS[1]][1]

        print("PASS: independent polar Sun positions and opposite seasons in both hemispheres.")
        phase_error = max(abs(actual - Time(date.removesuffix("Z"), scale="utc").unix * 1000) / 1000
                          for (date, _), actual in zip(phase_cases, data["phaseTimes"], strict=True))
        print("Maximum apparent position difference (deg):", {name: round(error, 6) for name, error in position_errors.items()})
        print("Maximum planet magnitude difference (mag):", {name: round(error, 3) for name, error in magnitude_errors.items()})
        print(f"Moon max illumination difference: {fraction_error * 100:.4f} percentage points; "
              f"bright-side angle: {angle_error:.6f}°; principal phase times: {phase_error:.2f} s")
        print(f"Solar geometric rise/transit/set time max difference: {event_error:.2f} s")
        assert len(position_errors) == 7 and max(position_errors.values()) < 0.06
        assert len(magnitude_errors) == 5 and max(magnitude_errors.values()) < 1
        assert fraction_error < 0.001 and angle_error < 0.3
        assert phase_error < 180 and event_error < 40
        print("PASS")
    finally:
        ephemeris.close()


if __name__ == "__main__":
    main()
