"use strict";
// Stage A only. Inputs: UTC dates and fixed sites. No app or network side effects.
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { performance } = require("node:perf_hooks");
const world = vm.createContext({ Date });
const assets = path.resolve(__dirname, "../../docs/assets");
for (const name of ["astronomy-engine-2.1.19.min.js", "sky.js", "view.js", "sky-frames.js", "solar-system.js"]) {
  vm.runInContext(fs.readFileSync(path.join(assets, name), "utf8"), world, { filename: name });
}
const { Astronomy: A, NightSky: sky, SolarSystem } = world;
const names = ["Mercury", "Venus", "Mars", "Jupiter", "Saturn", "Uranus", "Neptune", "Pluto"];
const equatorialRadius = { Mercury: 2439.7, Venus: 6051.8, Mars: 3396.19, Jupiter: 71492,
  Saturn: 60268, Uranus: 25559, Neptune: 24764, Pluto: 1188.3 };
const galileans = ["io", "europa", "ganymede", "callisto"];
const degree = 180 / Math.PI;
const arcsec = 3600 * degree;
const c = A.C_AUDAY;
const secondsPerDay = 86400;
const add = (a, b, scale = 1) => ({ x: a.x + scale * b.x, y: a.y + scale * b.y, z: a.z + scale * b.z });
const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const length = (a) => Math.hypot(a.x, a.y, a.z);
const norm = (a) => add({ x: 0, y: 0, z: 0 }, a, 1 / length(a));
const wrap = (value) => (value + 360) % 360;
const radec = (s) => ({ ra: wrap(Math.atan2(s.y, s.x) * degree), dec: Math.asin(s.z / length(s)) * degree });

function tangent(point, center) {
  const p = radec(center);
  const ra = p.ra / degree, dec = p.dec / degree;
  const east = { x: -Math.sin(ra), y: Math.cos(ra), z: 0 };
  const north = { x: -Math.sin(dec) * Math.cos(ra), y: -Math.sin(dec) * Math.sin(ra), z: Math.cos(dec) };
  return [dot(point, east), dot(point, north)].map(x => x / dot(point, norm(center)));
}

function emitting(receive, origin, position) {
  // Fix the receiver at t_obs and iterate distance/c to obtain individual t_emit.
  let time = receive;
  for (let i = 0; i < 4; i++) time = receive.AddDays(-length(add(position(time), origin, -1)) / c);
  return { time, vector: add(position(time), origin, -1) };
}

function outer(body, time, observer, rotation) {
  const astrometric = A.Equator(body, time, observer, false, false);
  const apparent = A.Equator(body, time, observer, false, true);
  const light = A.Illumination(body, time);
  const altaz = sky.horizontalCoordinates(A.RotateVector(rotation, apparent.vec));
  const result = { ...radec(astrometric.vec), ...altaz, au: astrometric.dist,
    mag: light.mag, fraction: light.phase_fraction, ringTilt: light.ring_tilt,
    diameter: 2 * Math.asin(equatorialRadius[body] / (astrometric.dist * A.KM_PER_AU)) * arcsec,
    lightMinutes: astrometric.dist / c * 1440 };
  if (body === "Saturn") {
    const pole = A.RotationAxis(body, time.AddDays(-astrometric.dist / c)).north;
    const opening = Math.asin(dot(norm(apparent.vec), pole) * -1) * degree;
    const equatorOfDate = A.Rotation_EQJ_EQD(time);
    const eqdPole = A.RotateVector(equatorOfDate, pole);
    const eqdDirection = A.RotateVector(equatorOfDate, apparent.vec);
    const [e, n] = tangent(eqdPole, eqdDirection);
    // tangent() is gnomonic and does not preserve the sense when the pole is in the rear hemisphere.
    const pa = wrap(Math.atan2(e, n) * degree + (opening > 0 ? 180 : 0));
    return { ...result, opening, poleAngle: pa };
  }
  return result;
}

function moons(time, observer, useSharedEpoch = true) {
  const origin = add(A.BaryState("Earth", time), A.ObserverVector(time, observer, false));
  const jupiter = t => A.BaryState("Jupiter", t);
  const center = emitting(time, origin, jupiter);
  const centralState = jupiter(center.time);
  const centralMoons = A.JupiterMoons(center.time);
  const toSun = add(A.BaryState("Sun", center.time), centralState, -1);
  const antisolar = norm(add({ x: 0, y: 0, z: 0 }, toSun, -1));
  const r = equatorialRadius.Jupiter / A.KM_PER_AU;
  const sunRadius = 695700 / A.KM_PER_AU;
  const read = galileans.map(name => {
    const state = centralMoons[name];
    const simultaneous = add(center.vector, state);
    const delta = -(length(simultaneous) - length(center.vector)) / c;
    const relative = add(state, { x: state.vx, y: state.vy, z: state.vz }, delta);
    const velocity = { x: centralState.vx + state.vx, y: centralState.vy + state.vy, z: centralState.vz + state.vz };
    const exact = useSharedEpoch ? null : emitting(time, origin, t => add(jupiter(t), A.JupiterMoons(t)[name]));
    const vector = exact?.vector ?? add(simultaneous, velocity, delta);
    const [east, north] = tangent(vector, center.vector).map(x => Math.atan(x) * arcsec);
    const shadowDepth = dot(relative, antisolar);
    const shadowRadius = r - shadowDepth * (sunRadius - r) / length(toSun);
    const inUmbra = shadowDepth > 0 && length(add(relative, antisolar, -shadowDepth)) < shadowRadius;
    const separated = Math.hypot(east, north);
    const disc = Math.asin(r / length(center.vector)) * arcsec;
    const crossing = separated < disc;
    const behind = dot(add(vector, center.vector, -1), norm(center.vector)) > 0;
    return { name, ...radec(vector), east, north,
      event: crossing && behind ? "occulted" : inUmbra ? "eclipsed" : crossing ? "transit" : "clear",
      limbMarginArcsec: separated - disc, lightDifferenceSeconds: -(exact ? exact.time.tt - center.time.tt : delta) * secondsPerDay };
  });
  return { center: radec(center.vector), moons: read };
}

function main() {
  const cases = JSON.parse(fs.readFileSync(0, "utf8"));
  const samples = cases.map(({ utc, site }) => {
    const observer = new A.Observer(site[1], site[0], site[2] * 1000);
    const time = A.MakeTime(new Date(utc));
    const rotation = A.Rotation_EQJ_HOR(time, observer);
    const jupiter = moons(time, observer);
    const exact = moons(time, observer, false);
    const sharedEpochError = Math.max(...jupiter.moons.map((row, i) =>
      Math.hypot(row.east - exact.moons[i].east, row.north - exact.moons[i].north)));
    return { utc, site, planets: Object.fromEntries(names.map(name => [name, outer(name, time, observer, rotation)])),
      jupiter, sharedEpochError };
  });
  const tokyo = new A.Observer(35.68944, 139.69167, 0);
  const start = Date.parse("2026-12-20T12:00:00Z");
  function benchmark(run) {
    for (let i = 0; i < 60; i++) run(start + i * 30000);
    const begin = performance.now();
    for (let i = 0; i < 240; i++) run(start + i * 30000);
    return (performance.now() - begin) / 240;
  }
  const timeAt = ms => A.MakeTime(new Date(ms));
  const msPerSample = {
    existingSeven: benchmark(ms => SolarSystem.observe(ms, tokyo)),
    addOuterPositionsAndMagnitudes: benchmark(ms => {
      const time = timeAt(ms);
      for (const name of names.slice(-3)) {
        A.Equator(name, time, tokyo, false, true);
        A.Illumination(name, time);
      }
    }),
    jupiterExactLightTime: benchmark(ms => moons(timeAt(ms), tokyo, false)),
    jupiterSharedLightTime: benchmark(ms => moons(timeAt(ms), tokyo)),
  };
  let interpolationError = 0;
  for (let i = 0; i < 32; i++) {
    const first = start + i * 7200000;
    const [left, mid, right] = [first, first + 15000, first + 30000].map(ms => moons(timeAt(ms), tokyo).moons);
    for (let j = 0; j < galileans.length; j++) {
      interpolationError = Math.max(interpolationError, Math.hypot(
        (left[j].east + right[j].east) / 2 - mid[j].east,
        (left[j].north + right[j].north) / 2 - mid[j].north,
      ));
    }
  }
  console.log(JSON.stringify({ satellitesAvailable: Object.keys(A).filter(key => /Moons|Satellite/.test(key)),
    samples, msPerSample, interpolationError }));
}
main();
