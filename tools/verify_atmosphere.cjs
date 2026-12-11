"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const world = vm.createContext({ Date });
for (const asset of ["astronomy-engine-2.1.19.min.js", "sky.js", "view.js",
  "locations.js", "observation.js", "sky-frames.js", "solar-system.js", "atmosphere.js"]) {
  const file = path.join(__dirname, "../docs/assets", asset);
  vm.runInContext(fs.readFileSync(file, "utf8"), world, { filename: file });
}
const { NightSky: sky, SkyView: view, Astronomy: engine, SolarSystem: solar,
  Atmosphere: air, Observation: observation } = world;
const rad = Math.PI / 180;
const at = solar.create();
const near = (value, expected, tolerance) => assert(Math.abs(value - expected) < tolerance,
  `expected ${expected} ± ${tolerance}: got ${value}`);
const distance = (a, b) => Math.hypot(...a.map((value, i) => value - b[i]));
const vector = (az, alt) => ({
  x: Math.cos(alt * rad) * Math.cos(az * rad),
  y: -Math.cos(alt * rad) * Math.sin(az * rad), z: Math.sin(alt * rad),
});
const color = (sunAzimuth, sunAltitude, heading, altitude) => {
  const ray = vector(heading, altitude);
  return air.skyColor(air.skyState({ vector: vector(sunAzimuth, sunAltitude), altitude: sunAltitude }),
    ray.x, ray.y, ray.z);
};

// Gold light follows the Sun across the compass, while the opposite sky keeps its blue.
for (const sunAzimuth of [0, 90, 180, 270, 359]) {
  const on = color(sunAzimuth, -4, sunAzimuth, 2);
  const opposite = color(sunAzimuth, -4, sunAzimuth + 180, 2);
  const off = color(sunAzimuth, -4, sunAzimuth + 90, 2);
  assert(on[0] > on[2] + 60);
  assert(opposite[2] > opposite[0] + 35);
  assert(distance(off, opposite) < 0.01);
  assert(color(sunAzimuth, -4, sunAzimuth, 50)[0] < on[0] - 90);
}
assert(distance(color(359.999, -4, 0, 2), color(0.001, -4, 0, 2)) < 0.01);

for (const altitude of [0, -6, -12, -18]) {
  for (const heading of [0, 90, 180, 270]) {
    assert(distance(color(90, altitude - 0.0001, heading, 3), color(90, altitude + 0.0001, heading, 3)) < 0.02);
  }
}
for (const mag of [-1.44, 0, 2, 4, 6.5]) {
  assert.equal(air.starOpacity(0, mag), 0);
  assert.equal(air.starOpacity(-18, mag), 1);
  let previous = 0;
  for (let step = 0; step <= 1800; step += 1) {
    const current = air.starOpacity(-step / 100, mag);
    assert(current >= previous && current - previous < 0.004);
    previous = current;
  }
}
assert(air.starOpacity(-4, -1.44) > 0 && air.starOpacity(-4, 3) === 0);
assert.equal(air.constellationOpacity(2), 0);
assert(air.constellationOpacity(-10) > 0 && air.constellationOpacity(-10) < 1);
assert.equal(air.constellationOpacity(-18), 1);

const site = observation.locations.naha;
const observer = sky.createObserver(site.latitude, site.longitude);
const date = "2026-03-20";
const sun = (time) => at(time, observer)[0];
const hour = (h) => Date.parse(`${date}T${String(h).padStart(2, "0")}:00:00+09:00`);
for (const [start, stop, increasing] of [[5, 8, true], [17, 20, false]]) {
  let last = sun(hour(start)).altitude;
  for (let time = hour(start) + 60_000; time <= hour(stop); time += 60_000) {
    const next = sun(time).altitude;
    assert(increasing ? next > last : next < last);
    assert(Math.abs(next - last) < 0.27);
    last = next;
  }
  const middle = sun(hour(increasing ? 6 : 19));
  const heading = sky.horizontalCoordinates(middle.vector).azimuth;
  assert(increasing ? heading < 100 : heading > 260);
  const tint = [0, 90, 180, 270].map((bearing) => color(heading, -4, bearing, 2));
  assert(increasing ? tint[1][0] > tint[3][0] + 80 : tint[3][0] > tint[1][0] + 80);
}

// The terminator uses an elliptical arc whose signed width reproduces the lit fraction.
function traceMoon(fraction, angle = 0.4) {
  const marks = {};
  solar.litDisc({
    save() {}, restore() {}, translate() {}, beginPath() {}, closePath() {}, fill() {},
    rotate(radians) { marks.angle = radians; },
    arc(x, y, radius) { marks.radius = radius; },
    ellipse(x, y, width, height, rotation, from, to, reverse) {
      marks.edge = (reverse ? -1 : 1) * width / height;
      assert.equal(from, Math.PI / 2);
      assert(to === -Math.PI / 2 || to === Math.PI * 1.5);
    },
    lineTo() { marks.edge = 0; },
  }, 40, 60, 7, fraction, angle);
  return marks;
}
for (const fraction of [0, 0.16, 0.5, 0.84, 1]) {
  const moon = traceMoon(fraction);
  near((1 + moon.edge) / 2, fraction, 1e-10);
  near(moon.angle, 0.4, 1e-10);
  assert.equal(moon.radius, 7);
}
const phases = [0, 90, 180, 270].map((degrees) =>
  engine.SearchMoonPhase(degrees, new Date("2026-11-01T00:00:00Z"), 32).date.valueOf());
for (const [phaseIndex, instant] of phases.entries()) {
  const moon = at(instant, observer)[1];
  assert(moon.illuminated >= 0 && moon.illuminated <= 1);
  near(moon.illuminated, [0, 0.5, 1, 0.5][phaseIndex], 0.022);
  const render = traceMoon(moon.illuminated, solar.lightAngle(moon, view.camera(view.initial, 1000, 500)));
  near((1 + render.edge) / 2, moon.illuminated, 1e-8);
}

const noon = at(Date.parse("2026-11-17T16:00:00+09:00"), observer);
assert(noon[0].altitude > 10 && air.moonOpacity(noon[0].altitude, noon[1]) > 0.6);
const newMoon = at(phases[0], observer);
assert(air.moonOpacity(newMoon[0].altitude, newMoon[1]) < 0.002);
let moonPrevious;
let rise = false;
let set = false;
for (let time = Date.parse("2026-11-18T00:00:00+09:00"); time < Date.parse("2026-11-19T00:00:00+09:00"); time += 900_000) {
  const [sunBody, moon] = at(time, observer);
  if (moon.altitude < 0) assert.equal(air.moonOpacity(sunBody.altitude, moon), 0);
  if (moonPrevious < 0 && moon.altitude > 0) rise = true;
  if (moonPrevious > 0 && moon.altitude < 0) set = true;
  moonPrevious = moon.altitude;
}
assert(rise && set);

const apparent = at(Date.parse("2026-11-29T01:00:00+09:00"), observer);
assert.equal(apparent.length, 7);
const planet = { altitude: 22, elongation: 35, visualMagnitude: 1 };
assert.equal(air.planetOpacity(15, planet), 0);
assert(air.planetOpacity(-8, { ...planet, visualMagnitude: -3 }) > air.planetOpacity(-8, planet));
assert.equal(air.planetOpacity(-12, { ...planet, elongation: 1 }), 0);
assert(air.planetOpacity(18, { ...planet, altitude: 39, elongation: 45, visualMagnitude: -4.7 }) > 0.2);

const midnight = Date.parse("2026-11-29T00:00:00+09:00");
const before = at(midnight - 1, observer);
const after = at(midnight + 1, observer);
let maxAngleError = 0;
for (let second = 1; second < 60; second += 1) {
  const instant = midnight + second * 1000;
  const exact = solar.describe(solar.observe(instant, observer));
  const cached = at(instant, observer);
  for (const [i, body] of exact.entries()) {
    const a = Object.values(body.vector);
    const b = Object.values(cached[i].vector);
    maxAngleError = Math.max(maxAngleError, 2 * Math.asin(distance(a, b) / 2) / rad);
    if (body.key === "Moon") near(body.illuminated, cached[i].illuminated, 0.000001);
  }
}
for (const [index, body] of before.entries()) {
  assert(distance(Object.values(body.vector), Object.values(after[index].vector)) < 0.000001);
}
assert(maxAngleError < 0.00008);
console.log(`PASS: four directions, continuous twilight, phase drawing, daytime Moon and rise/set, planet visibility, midnight and solar interpolation (${maxAngleError.toFixed(8)}° max).`);
