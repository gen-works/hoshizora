"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const context = vm.createContext({});
for (const file of [
  "astronomy-engine-2.1.19.min.js", "hyg-v4.1-stars.js", "guide-data.js",
  "sky.js", "locations.js", "observation.js", "view.js", "sky-frames.js", "guides.js",
]) {
  const filename = path.join(__dirname, "../docs/assets", file);
  vm.runInContext(fs.readFileSync(filename, "utf8"), context, { filename });
}
const sky = context.NightSky;
const view = context.SkyView;
const guides = context.SkyGuides;
const observation = context.Observation;
const radians = Math.PI / 180;
const initial = Date.parse("2026-11-28T12:00:00Z");
const site = observation.locations.naha;
const observer = sky.createObserver(site.latitude, site.longitude);
const reference = sky.observingFrame(initial, observer);
const data = context.SKY_GUIDE_DATA;
const stars = [...context.HYG_STARS, ...data.extraStars].map(sky.prepareStar);
const byId = new Map(stars.map((star) => [star.id, star]));
const byName = new Map(stars.filter((star) => star.name).map((star) => [star.name, star]));
const { constellations } = guides.compile(data, byId);
const width = 1000;
const height = 500;
const near = (actual, expected, epsilon = 1e-7) => assert(Math.abs(actual - expected) < epsilon,
  `expected ${expected}, got ${actual}`);

function horizontal(azimuth, altitude) {
  const a = azimuth * radians;
  const e = altitude * radians;
  return { x: Math.cos(e) * Math.cos(a), y: -Math.cos(e) * Math.sin(a), z: Math.sin(e) };
}

const hypot = ({ x, y, z }) => Math.hypot(x, y, z);
const direction = (star, frame) => sky.horizontalVector(star, frame);
const projected = (vector, camera) => view.point(vector.x, vector.y, vector.z, camera);
const oriented = (vector, camera) => ({ ...view.toCamera(vector.x, vector.y, vector.z, camera), up: vector.z });
const cartesianCrossLength = (a, b) => Math.hypot(
  a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x,
);
const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const separation = (a, b) => Math.atan2(cartesianCrossLength(a, b), dot(a, b)) / radians;

for (const [azimuth, name] of [[0, "Polaris"], [90, "Aldebaran"], [180, "Diphda"], [270, "Altair"]]) {
  const camera = view.camera({ azimuth, altitude: 24 }, width, height);
  const vector = direction(byName.get(name), reference);
  const { azimuth: bearing, altitude } = sky.horizontalCoordinates(vector);
  const delta = (bearing - azimuth) * radians;
  const starAltitude = altitude * radians;
  const tilt = 24 * radians;
  // Independently compute the perspective coordinates from the altitude and azimuth angles.
  const depth = Math.cos(starAltitude) * Math.cos(delta) * Math.cos(tilt) + Math.sin(starAltitude) * Math.sin(tilt);
  const x = width / 2 + camera.focal * Math.cos(starAltitude) * Math.sin(delta) / depth;
  const y = height / 2 - camera.focal * (
    Math.sin(starAltitude) * Math.cos(tilt) - Math.cos(starAltitude) * Math.cos(delta) * Math.sin(tilt)
  ) / depth;
  const actual = projected(vector, camera);
  assert(actual, `${name} should be visible at heading ${azimuth}°`);
  near(actual.x, x);
  near(actual.y, y);
  const center = projected(horizontal(azimuth, 24), camera);
  near(center.x, width / 2);
  near(center.y, height / 2);
  const horizon = projected(horizontal(azimuth, 0), camera);
  near(horizon.y, view.horizon(camera));
  assert.equal(projected(horizontal(azimuth, -1), camera), null);
  console.log(`${azimuth}°: ${name} az=${bearing.toFixed(3)}° alt=${altitude.toFixed(3)}° -> (${x.toFixed(1)}, ${y.toFixed(1)})`);
}

const north = view.camera({ azimuth: 0, altitude: 24 }, width, height);
const westOfNorth = horizontal(359, 24);
const eastOfNorth = horizontal(1, 24);
const crossing = view.clipLine(oriented(westOfNorth, north), oriented(eastOfNorth, north), north);
assert(crossing[0].x < width / 2 && crossing[1].x > width / 2);
assert(crossing[1].x - crossing[0].x < 20);
assert.equal(view.clipLine(oriented(westOfNorth, north), oriented(horizontal(180, 24), north), north)[0].x, crossing[0].x);
const south = view.camera(view.initial, width, height);
assert.equal(view.clipLine(oriented(westOfNorth, south), oriented(eastOfNorth, south), south), null);
const horizonCrossing = view.clipLine(oriented(horizontal(8, 10), north), oriented(horizontal(8, -12), north), north);
assert(horizonCrossing);
near(horizonCrossing[1].y, view.horizon(north));

const bearing = (vec) => sky.horizontalCoordinates(vec).azimuth;
const realEdges = constellations.flatMap(({ code, edges }) => edges.map((edge) => ({ code, ...edge })));
const northSeams = realEdges.filter(({ from, to }) => {
  const a = direction(byId.get(from), reference);
  const b = direction(byId.get(to), reference);
  return Math.abs(bearing(a) - bearing(b)) > 300 && projected(a, north) && projected(b, north);
});
assert(northSeams.length > 0);
for (const { from, to } of northSeams) {
  const a = direction(byId.get(from), reference);
  const b = direction(byId.get(to), reference);
  const ray = view.clipLine(oriented(a, north), oriented(b, north), north);
  assert(Math.min(ray[0].x, ray[1].x) < width / 2 && Math.max(ray[0].x, ray[1].x) > width / 2);
  near(ray[0].x, projected(a, north).x);
  near(ray[1].y, projected(b, north).y);
}
console.log(`North seam: ${northSeams.map(({ code, from, to }) => `${code} ${from}–${to}`).join(", ")}.`);

const zenith = view.camera({ azimuth: 27, altitude: 90 }, 390, 844);
const top = projected(horizontal(180, 90), zenith);
near(top.x, 195);
near(top.y, 422);
assert(view.horizon(zenith) > 844);
const zenithA = horizontal(27, 89.5);
const zenithB = horizontal(207, 89.5);
const overhead = view.clipLine(oriented(zenithA, zenith), oriented(zenithB, zenith), zenith);
near(overhead[0].x, top.x);
near(overhead[1].x, top.x);
near((overhead[0].y + overhead[1].y) / 2, top.y);
assert(overhead.every(({ x, y }) => Number.isFinite(x) && Number.isFinite(y)));
assert.equal(view.interpolate({ azimuth: 350, altitude: 70 }, { azimuth: 10, altitude: 24 }, 0.5).azimuth, 0);

const pole = horizontal(0, site.latitude);
const later = sky.observingFrame(initial + 3 * 60 * 60 * 1000, observer);
for (const [name, minMove, maxMove] of [["Polaris", 0, 1], ["Kochab", 6, 15]]) {
  const a = direction(byName.get(name), reference);
  const b = direction(byName.get(name), later);
  near(separation(a, pole), separation(b, pole), 0.015);
  assert(separation(a, b) >= minMove && separation(a, b) < maxMove);
  const subtractPole = (vec) => {
    const distance = dot(vec, pole);
    return { x: vec.x - distance * pole.x, y: vec.y - distance * pole.y, z: vec.z - distance * pole.z };
  };
  near(separation(subtractPole(a), subtractPole(b)), 45.12, 0.1);
  console.log(`${name}: ${separation(a, b).toFixed(4)}° shift in 3 h, ${separation(a, pole).toFixed(4)}° from polar axis.`);
}

const positionsAt = context.SkyFrames.create(stars);
let maxError = 0;
for (const [city, date] of [
  ["naha", "2026-11-28T12:00:00Z"], ["tokyo", "2100-12-31T14:58:00Z"],
  ["sapporo", "2026-08-16T12:00:00Z"], ["osaka", "1899-12-31T15:00:00Z"],
  ["fukuoka", "1950-07-01T11:00:00Z"],
]) {
  const { latitude, longitude } = observation.locations[city];
  const localObserver = sky.createObserver(latitude, longitude);
  for (const seconds of [7, 15, 23, 30, 37]) {
    const instant = Date.parse(date) + seconds * 1000;
    const { before, after, fraction } = positionsAt(instant, localObserver);
    const exactFrame = sky.observingFrame(instant, localObserver);
    for (let index = 0; index < stars.length; index += 1) {
      const blend = (offset) => before[offset] + (after[offset] - before[offset]) * fraction;
      const offset = index * 3;
      const intermediate = { x: blend(offset), y: blend(offset + 1), z: blend(offset + 2) };
      assert(hypot(intermediate) > 0.99999);
      maxError = Math.max(maxError, separation(intermediate, direction(stars[index], exactFrame)));
    }
  }
}
assert(maxError < 0.0001);
console.log(`PASS: perspective, real north seam, horizon clipping, zenith, polar rotation, and 30-second interpolation (max ${maxError.toFixed(8)}°).`);

for (const latitude of [-90, -44, -0.001, 0, 0.001, 26, 90]) {
  for (const sign of [1, -1]) {
    const camera = view.camera(view.orientation(sign > 0 ? 0 : 180, Math.abs(latitude)), 820, 470);
    const marks = view.celestialPoles(latitude, camera).filter(p => p.key === (sign > 0 ? "north" : "south"));
    assert.equal(marks.length, sign * latitude >= 0 ? 1 : 0);
    if (!marks.length) continue;
    const { x, y } = marks[0].point;
    assert(Math.hypot(x - 410, y - 235) < 1e-6);
    const A = context.Astronomy;
    for (const year of [1900, 2000, 2100]) {
      const t = sky.observingFrame(Date.UTC(year, 5, 21), observer).time;
      const rot = A.Rotation_EQD_HOR(t, sky.createObserver(latitude, 132));
      const v = A.RotateVector(rot, new A.Vector(0, 0, sign, t));
      const point = view.point(v.x, v.y, v.z, camera);
      assert(Math.hypot(x - point.x, y - point.y) < 0.5);
    }
  }
}
console.log("PASS: true poles at equator, both hemispheres and zenith, 1900/2000/2100.");
