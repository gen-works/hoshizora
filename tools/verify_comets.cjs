"use strict";

const assert = require("node:assert/strict");
globalThis.Astronomy = require("../docs/assets/astronomy-engine-2.1.19.min.js");
for (const name of ["view", "sky", "sky-frames", "solar-system", "locations", "observation", "atmosphere",
  "comet-catalog", "comet-photometry-cobs", "comets"]) require("../docs/assets/" + name + ".js");
const ref = require("./data/comet-reference.json");
const catalog = globalThis.HoshizoraCometCatalog;
const C = globalThis.SkyComets;
const rad = Math.PI / 180;
const vector = (a, d) => ({ x: Math.cos(a * rad) * Math.cos(d * rad),
  y: Math.sin(a * rad) * Math.cos(d * rad), z: Math.sin(d * rad) });
function angle(a, b) {
  const [x, y, z] = [a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x];
  return Math.atan2(Math.hypot(x, y, z), a.x * b.x + a.y * b.y + a.z * b.z) / rad;
}

assert.equal(catalog.length, 9);
const at = C.create();
const bodies = SolarSystem.create();
for (const record of catalog) {
  const { site, local, interpolation } = ref[record.apparitionId];
  const place = Observation.locations[site];
  const observer = NightSky.createObserver(place.latitude, place.longitude);
  const max = Math.max(...interpolation.map(([time, ra, dec]) =>
    angle(C.interpolate(record, Date.parse(time)).position, vector(ra, dec))));
  const instant = Date.parse(local[0]);
  const actual = C.horizontal(C.interpolate(record, instant).position, instant, observer).vector;
  const directional = angle(actual, vector(-local[1], local[2]));
  assert(max <= 0.01 && directional <= 0.05, record.apparitionId);
  console.log(record.apparitionId, max.toFixed(6), directional.toFixed(6));
  assert.equal(C.interpolate(record, record.from - 1), null);
  assert.equal(C.interpolate(record, record.until + 1), null);
  const [sun, moon] = bodies(instant, observer);
  const item = at(instant, observer).find(x => x.record === record);
  if (record.photometry === "hold") {
    assert.equal(item, undefined);
    continue;
  }
  assert(item && angle(item.vector, actual) < 0.001);
  const light = Atmosphere.moonlight(sun.altitude, moon);
  assert(C.visibility(item.vector, sun, light, item.magnitude) > 0.015, record.apparitionId);
  const dir = C.axis(item.vector, sun.vector);
  assert(dir && dir.x * sun.vector.x + dir.y * sun.vector.y + dir.z * sun.vector.z < 0);
  assert.equal(C.visibility(item.vector, { ...sun, altitude: 0 }, light, item.magnitude), 0);
  assert.equal(C.visibility({ ...item.vector, z: -0.2 }, sun, light, item.magnitude), 0);
  const coordinates = NightSky.horizontalCoordinates(item.vector);
  for (const [w, h] of [[358, 410], [768, 560], [1100, 570]]) {
    const camera = SkyView.camera(coordinates, w, h);
    let strokes = 0;
    const ctx = {
      save() {}, restore() {}, beginPath() {}, moveTo() {}, lineTo() {},
      stroke() { assert(this.globalAlpha >= 0 && this.globalAlpha <= 1); strokes++; },
      createRadialGradient() { return { addColorStop() {} }; },
      fillRect() {}, arc() {}, fill() {},
    };
    assert(C.paint(ctx, item, sun, light, camera));
    assert(strokes > 0 && strokes <= 24);
  }
  for (const speed of Observation.speeds) {
    const next = at(instant + speed * 1000, observer).find(x => x.record === record);
    assert(next && angle(next.vector, item.vector) < 0.7);
  }
}
const sample = { from: 0, until: 3600000, maxGapSeconds: 3600, samples:
  [[0, 359, 0, 1, 1, 2], [3600000, 1, 0, 1, 1, null]] };
assert(angle(C.interpolate(sample, 1800000).position, vector(0, 0)) < 1e-9);
assert.equal(C.interpolate(sample, 1800000).magnitude, null);
assert.equal(C.interpolate({ ...sample, maxGapSeconds: 1800 }, 1800000), null);
assert.equal(C.observedMagnitude([["2000-01-01", 1, 3], ["2000-01-03", 2, 3]], Date.UTC(2000, 0, 2)), null);
assert(catalog.find(x => x.apparitionId === "halley-2061").name.includes("予測"));
console.log("PASS: nine Horizons returns, 6h interpolation, observer parallax, blackout rules and tail rendering.");
