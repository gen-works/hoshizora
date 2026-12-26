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

const below = vector(0, -40);
const daylightSun = { altitude: 20, vector: vector(100, 20) };
assert.equal(C.visibility(below, daylightSun, null, 2), 0);
assert(C.visibility(below, daylightSun, null, 2, -1) > 0.8);
assert.equal(C.visibility(below, daylightSun, null, null, -1), 0);
assert.equal(C.visibility(below, daylightSun, null, 7, -1), 0);
assert.equal(C.visibility(below, { altitude: -40, vector: below }, null, 2, -1), 0);

assert.equal(catalog.length, 9);
const at = C.create();
const bodies = SolarSystem.create();
for (const record of catalog) {
  const { site, local, localExtended, interpolation } = ref[record.apparitionId];
  const place = Observation.locations[site];
  const observer = NightSky.createObserver(place.latitude, place.longitude);
  const max = Math.max(...interpolation.map(([time, ra, dec]) =>
    angle(C.interpolate(record, Date.parse(time)).position, vector(ra, dec))));
  const instant = Date.parse(local[0]);
  const actual = C.horizontal(C.interpolate(record, instant).position, instant, observer).vector;
  assert.equal(localExtended.length, 2);
  const directional = Math.max(...[local, ...localExtended].map(([time, az, altitude]) => {
    const t = Date.parse(time);
    const direction = C.horizontal(C.interpolate(record, t).position, t, observer).vector;
    return angle(direction, vector(-az, altitude));
  }));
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
    let strokes = 0, fanFills = 0;
    let begin, end, ionChecked = false;
    const sunOnCamera = SkyView.toCamera(sun.vector.x, sun.vector.y, sun.vector.z, camera);
    const fanGradient = { addColorStop() {} };
    const ctx = {
      save() {}, restore() {}, beginPath() {},
      moveTo(x, y) { begin = { x, y }; },
      lineTo(x, y) { end = { x, y }; },
      stroke() {
        assert(this.globalAlpha >= 0 && this.globalAlpha <= 1);
        strokes++;
        if (!ionChecked && this.strokeStyle === "#b2c9e3") {
          assert((end.x - begin.x) * sunOnCamera.x - (end.y - begin.y) * sunOnCamera.y < 0,
            "Ion tail must point away from the Sun on screen.");
          ionChecked = true;
        }
      },
      closePath() {},
      createLinearGradient(...points) {
        assert(points.every(Number.isFinite));
        return fanGradient;
      },
      createRadialGradient() { return { addColorStop() {} }; },
      fillRect() {}, arc() {}, fill() {
        if (this.fillStyle !== fanGradient) return;
        assert(this.globalAlpha > 0 && this.globalAlpha < 0.4);
        fanFills++;
      },
    };
    assert(C.paint(ctx, item, sun, light, camera));
    assert(strokes > 0 && strokes <= 24);
    assert.equal(fanFills, record.apparitionId === "mcnaught-2007" ? 4 : 0);
  }
  for (const speed of Observation.speeds) {
    const next = at(instant + speed * 1000, observer).find(x => x.record === record);
    assert(next && angle(next.vector, item.vector) < 0.7);
  }
}
const day = 86400000;
for (const record of catalog) {
  assert.equal(record.until - record.from, 28 * day);
  assert.equal(record.samples.length, 113);
  assert.equal(ref[record.apparitionId].interpolation.length, 112);
  for (let i = 1; i < record.samples.length; i++) {
    assert.equal(record.samples[i][0] - record.samples[i - 1][0], 21600000);
  }
  if (record.photometry !== "observed") continue;
  const days = globalThis.COBSCometPhotometry[record.apparitionId];
  assert.equal(days.length, 28);
  for (let offset = 0; offset < 28; offset++) {
    const t = record.from + offset * day + day / 2;
    assert.equal(Date.parse(days[offset][0]) + day / 2, t);
    assert(days[offset][2] >= 3);
    assert.equal(C.observedMagnitude(days, t), days[offset][1]);
  }
  assert.equal(C.observedMagnitude(days, record.until), null);
  assert(Math.abs(days.at(-1)[1] - days[0][1]) > 0.1);
}
const sample = { from: 0, until: 3600000, maxGapSeconds: 3600, samples:
  [[0, 359, 0, 1, 1, 2], [3600000, 1, 0, 1, 1, null]] };
assert(angle(C.interpolate(sample, 1800000).position, vector(0, 0)) < 1e-9);
assert.equal(C.interpolate(sample, 1800000).magnitude, null);
assert.equal(C.interpolate({ ...sample, maxGapSeconds: 1800 }, 1800000), null);
assert.equal(C.observedMagnitude([["2000-01-01", 1, 3], ["2000-01-03", 2, 3]], Date.UTC(2000, 0, 2)), null);
assert(catalog.find(x => x.apparitionId === "halley-2061").name.includes("予測"));
console.log("PASS: nine Horizons returns, 6h interpolation, observer parallax, blackout rules and tail rendering.");

// A marginal naked-eye comet isolates the lunar attenuation without changing ephemerides.
const faintComet = vector(30, 42);
const nightSun = { altitude: -24, vector: vector(180, -24) };
const nearby = Atmosphere.moonlight(-24, { illuminated: 1, altitude: 42, vector: faintComet });
const distant = Atmosphere.moonlight(-24, { illuminated: 1, altitude: 42, vector: vector(210, 42) });
const half = Atmosphere.moonlight(-24, { illuminated: 0.5, altitude: 42, vector: faintComet });
const cometVisibility = [null, half, distant, nearby].map(light => C.visibility(faintComet, nightSun, light, 4.8));
assert(cometVisibility[0] > cometVisibility[1] && cometVisibility[0] > cometVisibility[2]);
assert(cometVisibility[1] > cometVisibility[3] && cometVisibility[2] > cometVisibility[3]);
console.log("Comet opacity factor (dark/half-near/full-far/full-near):",
  cometVisibility.map(value => value.toFixed(3)).join(", "));
