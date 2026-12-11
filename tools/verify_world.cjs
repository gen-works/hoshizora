"use strict";

const assert = require("node:assert/strict");

require("../docs/assets/locations.js");
require("../docs/assets/ja.js");
require("../docs/assets/observation.js");
require("../docs/assets/view.js");

const { locations, regions, parseLocal, clockParts } = globalThis.Observation;
const { latitudes, longitudes } = {
  latitudes: [35.68944, 26 + 12 / 60 + 44 / 3600, 43.06417, 34.68639, 33.60639],
  longitudes: [139.69167, 127 + 40 / 60 + 44 / 3600, 141.34694, 135.52, 130.41806],
};
assert.equal(regions.length, 8);
assert.equal(Object.keys(locations).length, 23);
assert.equal(new Set(regions).size, regions.length);
const list = Object.values(locations);
assert.equal(new Set(list.map(({ id }) => id)).size, 23);
assert.deepEqual(regions.map((key) => list.filter(({ region }) => key === region).length),
  [5, 4, 2, 3, 3, 2, 2, 2]);
assert.equal(list.filter(({ elevation }) => elevation === null).length, 13);
for (const [index, id] of ["tokyo", "naha", "sapporo", "osaka", "fukuoka"].entries()) {
  assert.equal(locations[id].latitude, latitudes[index]);
  assert.equal(locations[id].longitude, longitudes[index]);
  assert.equal(locations[id].timeZone, "Asia/Tokyo");
  assert(Number.isFinite(locations[id].elevation));
}
assert.equal(locations.tekapo.source, "https://www.geonames.org/2188526");
assert.equal(locations.tekapo.kind, "city");
assert.equal(locations.north_pole.timeZone, "UTC");
assert.equal(locations.south_pole.timeZone, "UTC");
assert.equal(locations.london.elevation, null);
assert.equal(locations.new_york.elevation, 10);
for (const site of list) {
  assert(regions.includes(site.region));
  assert(Object.hasOwn(globalThis.HoshizoraJapanese.places, site.nameKey));
  assert(site.id.match(/^[a-z_]+$/) && locations[site.id] === site);
  assert(Math.abs(site.latitude) <= 90 && Math.abs(site.longitude) <= 180);
  assert(site.elevation === null || Number.isFinite(site.elevation));
  assert(site.source.startsWith("https://") || site.source === "service:sea-level");
  const zone = site.timeZone;
  const first = parseLocal("1900-01-01", "00:00:00", zone).instant;
  const last = parseLocal("2100-12-31", "23:59:59", zone).instant;
  assert(first < last, zone);
  assert.deepEqual(globalThis.Observation.fieldValues(first, zone), { date: "1900-01-01", time: "00:00:00" });
  assert.deepEqual(globalThis.Observation.fieldValues(last, zone), { date: "2100-12-31", time: "23:59:59" });
  assert(parseLocal("1899-12-31", "23:59:59", zone).error);
  assert(parseLocal("2101-01-01", "00:00:00", zone).error);
}
for (const [zone, date, time] of [
  ["America/New_York", "2026-03-08", "02:30:00"],
  ["Pacific/Auckland", "2026-09-27", "02:30:00"],
  ["Asia/Tokyo", "1948-05-02", "00:30:00"],
]) assert.equal(parseLocal(date, time, zone).error, "missingWallTime");
for (const [zone, date, time, earlier] of [
  ["America/New_York", "2026-11-01", "01:30:00", "2026-11-01T05:30:00Z"],
  ["Pacific/Auckland", "2026-04-05", "02:30:00", "2026-04-04T13:30:00Z"],
  ["Europe/Paris", "1900-01-01", "12:00:00", "1900-01-01T11:50:39Z"],
]) assert.equal(parseLocal(date, time, zone).instant, Date.parse(earlier));
assert.equal(clockParts(Date.parse("1900-01-01T11:50:39.999Z"), "Europe/Paris").offset, "UTC+00:09");
assert.equal(clockParts(Date.parse("2026-12-10T12:00:00Z"), "America/New_York").offset, "UTC−05:00");
assert.equal(clockParts(Date.parse("2026-12-10T12:00:00Z"), "Pacific/Auckland").offset, "UTC+13:00");
assert.equal(clockParts(Date.parse("2026-12-10T12:00:00Z"), "UTC").offset, "UTC");

// Independent tangent vectors at longitude 0. The axis of local east is +Y;
// local north is obtained from the surface normal crossed with local east.
const view = globalThis.SkyView;
const rad = Math.PI / 180;
for (const latitude of [-90, 90]) {
  for (const meridian of [0, 30, 90, 180, 270, 330]) {
    const ray = [Math.cos(meridian * rad), Math.sin(meridian * rad), 0];
    const surfaceNormal = [0, 0, Math.sign(latitude)];
    const east = ray[1];
    const north = -surfaceNormal[2] * ray[0];
    const expected = (360 + Math.atan2(east, north) / rad) % 360;
    const actual = view.polarBearing(meridian, latitude);
    assert(Math.abs(view.wrap(actual - expected + 180) - 180) < 1e-10);
    assert.equal(view.polarBearing(actual, latitude), meridian);
    for (const altitude of [0, 24, 90]) {
      const camera = view.camera(view.orientation(actual, altitude), 700, 480);
      const a = actual * rad;
      const h = altitude * rad;
      const point = view.point(Math.cos(a) * Math.cos(h), -Math.sin(a) * Math.cos(h), Math.sin(h), camera);
      assert(Math.hypot(point.x - 350, point.y - 240) < 1e-9);
    }
  }
}
console.log("PASS: 23 locations, 8 regions, domestic coordinates, all IANA limits, historical/DST offsets and independent polar bearings.");
