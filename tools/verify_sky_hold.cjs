"use strict";

const assert = require("node:assert/strict");
require("../docs/assets/view.js");
require("../docs/assets/sky-hold.js");

const { sight, absoluteSight, create } = globalThis.SkyHold;
let sensorTime = 0;
globalThis.performance = { now: () => sensorTime };
const events = new Map();
globalThis.document = { hidden: false };
globalThis.window = {
  isSecureContext: true,
  DeviceOrientationEvent: { requestPermission: async () => "granted" },
  addEventListener: (type, handler) => events.set(type, handler),
  removeEventListener: type => events.delete(type),
};
const sample = (alpha, beta, gamma = 0) => ({ alpha, beta, gamma });
const send = (...args) => events.get("deviceorientation")?.(sample(...args));
const sendAbsolute = (...args) => events.get("deviceorientationabsolute")?.({ ...sample(...args), absolute: true });

(async () => {
  assert.equal(sight(sample(0, 0), 35).altitude, -90);
  assert.equal(sight(sample(0, 180), 35).altitude, 90);
  assert.equal(sight(sample(0, 180), 35).azimuth, 35);
  assert.ok(Math.abs(sight(sample(90, 90)).azimuth + 90) < 1e-10);
  assert.ok(Math.abs(sight(sample(0, 90, 45)).azimuth + 45) < 1e-10);
  assert.equal(sight(sample(null, 90)), null);

  const magnetic = (beta, heading, accuracy = 12) =>
    ({ ...sample(0, beta), webkitCompassHeading: heading, webkitCompassAccuracy: accuracy });
  assert.equal(absoluteSight(magnetic(60, 125)).azimuth, 125);
  assert.equal(absoluteSight(magnetic(120, 180)).azimuth, 0);
  assert.equal(absoluteSight(magnetic(90, 125)), null);
  assert.equal(absoluteSight(magnetic(60, 125, -1)), null);
  assert.equal(absoluteSight(magnetic(60, 125, 28)), null);
  assert.equal(absoluteSight({ ...magnetic(60, 125, -1), absolute: true }), null);
  assert.equal(absoluteSight({ ...sample(90, 90), absolute: true }).azimuth, -90);

  let angle = { azimuth: 180, altitude: 24 }, state, source, frames = 0, redraws = 0;
  const hold = create({
    view: globalThis.SkyView, current: () => angle, redraw: () => redraws++,
    status: (value, _, mode) => { state = value; source = mode; }, reducedMotion: () => false,
  });
  const settle = () => {
    while (hold.moving() && frames < 1000) angle = hold.advance(++frames * 16, angle);
    assert(!hold.moving());
  };
  assert(!events.has("deviceorientation"));
  await hold.toggle();
  assert.equal(state, "on");
  send(0, 90);
  settle();
  assert.equal(angle.azimuth, 180);
  assert(Math.abs(angle.altitude) < 1e-9);
  send(10, 120);
  angle = hold.advance(++frames * 16, angle);
  assert(angle.altitude > 0 && angle.altitude < 30);
  settle();
  assert(Math.abs(angle.altitude - 30) < 1e-9);
  assert.equal(angle.azimuth, 170);
  hold.center(90);
  settle();
  assert.equal(angle.azimuth, 90);
  angle = { azimuth: 105, altitude: 50 };
  hold.align(angle);
  send(10, 120);
  settle();
  assert(Math.abs(angle.altitude - 50) < 1e-9);
  assert.equal(angle.azimuth, 105);
  send(20, 130);
  settle();
  assert(Math.abs(angle.altitude - 60) < 1e-9);
  assert.equal(angle.azimuth, 95);
  document.hidden = true;
  hold.suspend();
  const previous = redraws;
  send(99, 90);
  assert.equal(redraws, previous);
  document.hidden = false;
  hold.resume();
  send(99, 120);
  settle();
  assert.equal(angle.azimuth, 95);
  assert(Math.abs(angle.altitude - 60) < 1e-9);
  hold.center(90);
  settle();
  assert.equal(angle.azimuth, 90);
  assert(Math.abs(angle.altitude - 30) < 1e-9);
  await hold.toggle();
  assert.equal(state, "off");
  assert(!events.has("deviceorientation"));
  const permissionRequests = [];
  window.DeviceOrientationEvent.requestPermission = async absolute => {
    permissionRequests.push(absolute);
    return absolute ? "denied" : "granted";
  };
  await hold.toggle();
  assert.deepEqual(permissionRequests, [true, false]);
  send(0, 120);
  settle();
  assert.equal(source, "relative");
  const beforeAbsolute = angle.azimuth;
  sendAbsolute(90, 90);
  settle();
  assert.equal(angle.azimuth, beforeAbsolute);
  sendAbsolute(90, 90);
  settle();
  assert.equal(source, "earth");
  assert.equal(angle.azimuth, 270);
  angle = { azimuth: 205, altitude: 36 };
  hold.align(angle);
  sendAbsolute(90, 90);
  settle();
  assert.deepEqual(angle, { azimuth: 205, altitude: 36 });
  hold.center(180);
  settle();
  assert.equal(angle.azimuth, 270);
  assert(Math.abs(angle.altitude) < 1e-9);
  sensorTime = 800;
  send(45, 130);
  settle();
  assert.equal(source, "relative");
  assert.equal(angle.azimuth, 270);
  assert(Math.abs(angle.altitude) < 1e-9);
  hold.center(180);
  settle();
  assert.equal(angle.azimuth, 180);
  await hold.toggle();
  assert(!events.has("deviceorientationabsolute"));
  window.DeviceOrientationEvent.requestPermission = async () => "denied";
  await hold.toggle();
  assert.equal(state, "off");
  assert(!events.has("deviceorientation"));
  window.isSecureContext = false;
  await hold.toggle();
  assert.equal(state, "off");
  assert(!events.has("deviceorientation"));
  console.log("PASS: device axes, vertical limits, gradual tracking, recentering, absolute source validation, manual offset, pause/return, permission and manual fallback.");
})().catch(error => { console.error(error); process.exitCode = 1; });
