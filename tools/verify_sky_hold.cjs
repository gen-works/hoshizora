"use strict";

const assert = require("node:assert/strict");
require("../docs/assets/view.js");
require("../docs/assets/sky-hold.js");

const { sight, create } = globalThis.SkyHold;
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

(async () => {
  assert.equal(sight(sample(0, 0), 35).altitude, -90);
  assert.equal(sight(sample(0, 180), 35).altitude, 90);
  assert.equal(sight(sample(0, 180), 35).azimuth, 35);
  assert.ok(Math.abs(sight(sample(90, 90)).azimuth + 90) < 1e-10);
  assert.ok(Math.abs(sight(sample(0, 90, 45)).azimuth + 45) < 1e-10);
  assert.equal(sight(sample(null, 90)), null);

  let angle = { azimuth: 180, altitude: 24 }, state, frames = 0, redraws = 0;
  const hold = create({
    view: globalThis.SkyView, current: () => angle, redraw: () => redraws++,
    status: value => { state = value; }, reducedMotion: () => false,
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
  window.DeviceOrientationEvent.requestPermission = async () => "denied";
  await hold.toggle();
  assert.equal(state, "off");
  assert(!events.has("deviceorientation"));
  window.isSecureContext = false;
  await hold.toggle();
  assert.equal(state, "off");
  assert(!events.has("deviceorientation"));
  console.log("PASS: device axes, vertical limits, gradual tracking, recentering, pause/return, permission and manual fallback.");
})().catch(error => { console.error(error); process.exitCode = 1; });
