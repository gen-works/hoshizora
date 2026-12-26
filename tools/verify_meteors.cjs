"use strict";

const assert = require("node:assert/strict");
globalThis.Astronomy = require("../docs/assets/astronomy-engine-2.1.19.min.js");
require("../docs/assets/view.js");
require("../docs/assets/atmosphere.js");
require("../docs/assets/meteor-catalog.js");
require("../docs/assets/meteors.js");
const A = Astronomy, M = HoshizoraMeteors;
const { showers, annual } = HoshizoraMeteorCatalog;
const { camera, orientation } = SkyView;
const utc = Date.parse;
const tokyo = new A.Observer(35.6895, 139.6917, 0);
const instant = utc("2001-11-18T18:25:00Z");
const normal = utc("2026-11-17T18:25:00Z");
const leo = showers.find(s => s.showerId === "leo");
const night = { altitude: -22 };
const plot = camera(orientation(110, 48), 390, 430);
const samples = { qua: "2027-01-04T03:25:00Z", per: "2027-08-13T08:00:00Z",
  leo: "2027-11-18T06:00:00Z", gem: "2027-12-14T20:00:00Z" };

assert.equal(showers.length, 11);
assert.equal(annual.length, 1);
assert.equal(annual[0].zhr, null);
assert.equal(annual[0].hrBound, "lower");
for (const shower of showers) {
  assert.equal(M.seasonalRate(shower, shower.peakDeg), shower.zhr);
  assert.equal(M.seasonalRate(shower, shower.startDeg - 0.01), 0);
  assert.equal(M.seasonalRate(shower, shower.endDeg + 0.01), 0);
  assert(M.seasonalRate(shower, shower.peakDeg + 0.02) > 0);
  const peak = M.standardPeak(A, shower, 2027);
  assert(Math.abs(M.longitude(A, peak) - shower.peakDeg) < 1e-5);
  if (samples[shower.showerId]) {
    assert(Math.abs(peak - utc(samples[shower.showerId])) < 3_600_000, shower.showerId);
  }
}
const periodic = { ...leo, startDeg: 355, peakDeg: 1, endDeg: 12 };
assert(M.seasonalRate(periodic, 359) > 0);
assert.equal(M.seasonalRate(periodic, 370), M.seasonalRate(periodic, 10));
assert.equal(M.seasonalRate(periodic, 353), 0);
assert.notEqual(M.seasonalRate(leo, leo.peakDeg - 1), M.seasonalRate(leo, leo.peakDeg + 1));

const historical = M.activity(leo, annual, instant, M.longitude(A, instant));
assert.equal(historical.rate, 1000);
assert.equal(historical.nearPeak, true);
assert.equal(historical.special.fireballs, true);
assert(M.activity(leo, annual, instant - 3600000, M.longitude(A, instant - 3600000)).rate < historical.rate);
assert(M.activity(leo, annual, instant + 3600000, M.longitude(A, instant + 3600000)).rate < historical.rate);
assert.equal(M.activity(leo, annual, normal, M.longitude(A, normal)).special, null);
assert.equal(M.activity(leo, annual, annual[0].until, M.longitude(A, annual[0].until)).special, null);

const system = M.create(A);
const storm = system.skyAt(instant, tokyo);
const ordinary = system.skyAt(normal, tokyo);
assert(storm.some(s => s.shower === leo && s.radiant.z > 0.5));
assert(ordinary.some(s => s.shower === leo && s.radiant.z > 0.5));
assert(ordinary.some(s => s.shower.showerId === "nta"));
assert(storm.some(s => s.shower === leo && s.rate > 100 * M.activity(leo, annual, normal, M.longitude(A, normal)).rate / 2));
assert(storm.every(({ radiant }) => Math.abs(Math.hypot(radiant.x, radiant.y, radiant.z) - 1) < 1e-12));

const radiant = { x: 0, y: 0, z: 1 };
const start = { x: 0.8, y: 0, z: 0.6 };
const path = M.track(start, radiant, 0.46, 0.7);
assert.deepEqual(path(0), start);
assert(path(0.5).z < start.z && path(0.5).x > start.x);
assert.equal(path(0.5).y, 0);
assert.equal(M.track(radiant, radiant, 0.3, 0.5), null);
assert(M.fieldFraction(plot, null) > M.fieldFraction(camera(orientation(110, 0), 390, 430), null));
const fullMoon = Atmosphere.moonlight(-22, { illuminated: 1, altitude: 50,
  vector: { x: -0.25, y: -0.62, z: 0.74 } });
assert(M.fieldFraction(plot, fullMoon) < M.fieldFraction(plot, null));
const factors = [1, 10, 30, 60, 120].map(speed => M.appearancesPerSecond(20, speed));
assert(factors.every((rate, index) => index === 0 || rate > factors[index - 1]));
assert(M.appearancesPerSecond(999999, 120) <= 1);

function random(seed) {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}
function simulate(sources, { width = 390, height = 430, speed = 120, sun = night, light = null, fps = 30, duration = 120000, seed = 1234 } = {}) {
  const renderer = M.create(A, HoshizoraMeteorCatalog, random(seed));
  const geometry = camera(orientation(110, 48), width, height);
  const entered = new Set();
  let max = 0;
  for (let tick = 0; tick < duration; tick += 1000 / fps) {
    const trails = renderer.advance(tick, geometry, sun, light, sources, speed);
    for (const trail of trails) entered.add(trail);
    max = Math.max(max, trails.length);
  }
  const times = [...entered].map(t => t.now);
  const gaps = times.slice(1).map((t, i) => Math.round(t - times[i]));
  assert(max <= 3);
  return { count: entered.size, fireballs: [...entered].filter(t => t.fireball).length, gaps };
}
const high = simulate(storm);
const low = simulate(ordinary);
const scattered = simulate([], { duration: 600000 });
const moonlight = simulate(storm, { light: fullMoon });
const speedCounts = [1, 10, 30, 60, 120].map(speed => simulate(storm, { speed }).count);
assert(speedCounts.every((count, i) => count > 0 && (i === 0 || count > speedCounts[i - 1])));
const coarseFrames = simulate(storm, { fps: 3 });
assert(coarseFrames.count > 0 && coarseFrames.count < high.count);
const day = simulate(storm, { sun: { altitude: 15 } });
const twilight = simulate(storm, { sun: { altitude: -6 } });
const hidden = simulate(storm.map(source => ({ ...source, radiant: { ...source.radiant, z: -0.2 } })),
  { duration: 600000 });
assert(high.count > 4 * low.count);
assert(high.count > 4 * speedCounts[0]);
assert(high.count > moonlight.count && moonlight.count > twilight.count);
assert.equal(day.count, 0);
assert.equal(hidden.count, scattered.count);
assert(scattered.count > 0 && high.fireballs > 0);
assert(new Set(high.gaps).size > 10);
assert(Math.abs(high.count - simulate(storm, { fps: 60 }).count) < 15);
for (const [width, height] of [[390, 430], [820, 540], [1280, 720]]) {
  assert(simulate(storm, { width, height }).count > simulate(ordinary, { width, height }).count);
}

const timeline = M.create(A, HoshizoraMeteorCatalog, random(1234));
let at = 0;
while (!timeline.advance(at, plot, night, null, storm, 120).length && at < 30000) at += 1000 / 30;
assert(at < 30000);
assert.equal(timeline.advance(at + 30000, plot, night, null, storm, 120).length, 0);
timeline.reset();
assert.equal(timeline.advance(at + 30100, plot, night, null, storm, 120).length, 0);
console.log("PASS: 11 real showers, J2000 peak times, wrap, annual bounds, drift, radiant, natural arrival intervals,",
  "storm vs ordinary, bright trails, moonlight, twilight, sporadics, widths, frame rate, and reset.");
console.log({ storm: high.count, ordinary: low.count, sporadic: scattered.count, fullMoon: moonlight.count,
  twilight: twilight.count, fireballs: high.fireballs, speedCounts, coarseFrames: coarseFrames.count });

// Match the scene and random seeds across moon phases and directions.
const nearVector = { x: -0.25, y: -0.62, z: 0.74 };
const farVector = { x: 0.25, y: 0.62, z: 0.74 };
const lunar = (illuminated, vector) => Atmosphere.moonlight(-22, { illuminated, altitude: 50, vector });
const scenarios = [null, lunar(0.5, nearVector), lunar(1, farVector), lunar(1, nearVector)];
const meteorCounts = scenarios.map(light => {
  let count = 0;
  for (let seed = 1; seed <= 24; seed++) count += simulate(storm, { light, seed: seed * 1099087573, duration: 60000 }).count;
  return count / 24;
});
for (const count of meteorCounts.slice(1)) assert(count < meteorCounts[0]);
assert(meteorCounts[3] < meteorCounts[1] && meteorCounts[3] < meteorCounts[2]);
console.log("Moon impact on accepted storm trails in 60 seconds (24 seeds, dark/half-near/full-far/full-near):",
  meteorCounts.map(count => count.toFixed(2)).join(", "));
