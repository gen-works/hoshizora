"use strict";

const assert = require("node:assert/strict");
require("../docs/assets/view.js");
require("../docs/assets/sky-hold.js");

const { sight, absoluteSight, create } = globalThis.SkyHold;
const events = new Map(), timers = new Map();
let time = 0, timerId = 0;
globalThis.performance = { now: () => time };
globalThis.setTimeout = (callback, delay) => {
  timers.set(++timerId, { callback, due: time + delay });
  return timerId;
};
globalThis.clearTimeout = id => timers.delete(id);
function wait(milliseconds) {
  time += milliseconds;
  for (const [id, timer] of timers) {
    if (timer.due > time) continue;
    timers.delete(id);
    timer.callback();
  }
}

globalThis.document = { hidden: false };
const requests = [];
globalThis.window = {
  isSecureContext: true,
  DeviceOrientationEvent: {
    requestPermission: async absolute => { requests.push(absolute); return "granted"; },
  },
  addEventListener: (type, handler) => events.set(type, handler),
  removeEventListener: type => events.delete(type),
};

const sample = (alpha, beta, gamma = 0) => ({ alpha, beta, gamma });
const earth = (alpha, beta, gamma = 0) => ({ ...sample(alpha, beta, gamma), absolute: true });
const magnetic = (beta, heading, accuracy = 12) =>
  ({ ...sample(0, beta), webkitCompassHeading: heading, webkitCompassAccuracy: accuracy });
const send = (event, type = "deviceorientation") => events.get(type)?.(event);
const near = (value, expected) => assert(Math.abs(value - expected) < 1e-9, `${value} ≠ ${expected}`);

// Generate compass observations and expected sight from sequential rotations
// of basis vectors in the magnetic frame, independently of the app's anchor
// calculation and quaternion continuity checks.
function magneticFixture(alpha, beta, gamma, magneticOffset = 17) {
  const rad = Math.PI / 180;
  const turn = ([a, b], degrees) => {
    const angle = degrees * rad;
    return [a * Math.cos(angle) - b * Math.sin(angle), a * Math.sin(angle) + b * Math.cos(angle)];
  };
  const rotate = ([east, north, up]) => {
    [up, east] = turn([up, east], gamma);
    [north, up] = turn([north, up], beta);
    [east, north] = turn([east, north], alpha - magneticOffset);
    return [east, north, up];
  };
  const bearing = ([east, north]) => (Math.atan2(east, north) / rad + 360) % 360;
  const axis = rotate([0, 0, -1]);
  const top = rotate([0, 1, 0]);
  return {
    event: { alpha, beta, gamma, type: "deviceorientation", absolute: false,
      webkitCompassHeading: bearing(top), webkitCompassAccuracy: 8 },
    expected: { azimuth: bearing(axis), altitude: Math.asin(axis[2]) / rad },
  };
}

async function verifyMagneticContinuity() {
  let angle = { azimuth: 180, altitude: 24 }, state, message;
  const hold = create({
    view: globalThis.SkyView, redraw() {},
    status: (value, text) => { state = value; message = text; },
    reducedMotion: () => true,
  });
  const turnError = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
  function step(pose, { compass = true, correct = true, delay = 80 } = {}) {
    wait(delay);
    send(compass ? pose.event : { ...pose.event, webkitCompassHeading: undefined, webkitCompassAccuracy: undefined });
    angle = hold.advance(time, angle);
    if (!correct) return;
    assert.equal(state, "on");
    assert(turnError(angle.azimuth, pose.expected.azimuth) < 1e-8, JSON.stringify({ angle, pose }));
    near(angle.altitude, pose.expected.altitude);
  }

  await hold.toggle();
  step(magneticFixture(19, 90, 0), { correct: false });
  assert.equal(state, "waiting");
  assert.match(message, /少し寝かせて/);
  const flat = magneticFixture(19, 0, 0);
  step(flat, { correct: false });
  assert.equal(state, "waiting", "One compass reading is not a confirmed magnetic reference.");
  step(flat, { correct: false });
  assert.equal(state, "on");
  near(angle.altitude, -90);
  for (const pitch of [18, 36, 54, 72, 80, 90]) step(magneticFixture(19, pitch, 0));
  for (let i = 0; i < 42; i++) {
    const otherStream = { ...sample(200, 90), type: "deviceorientationabsolute", absolute: false };
    send(otherStream, otherStream.type);
    step(magneticFixture(19, 90, 0), { compass: false, delay: 100 });
  }

  // Cross north with a finite change to the sight line and then alter the
  // Euler form of the exact same physical orientation at beta = 90°.
  step(magneticFixture(18, 90, 0), { compass: false });
  step(magneticFixture(16, 93, 6), { compass: false });
  step(magneticFixture(5, 90, 0));
  window.orientation = 90;
  step(magneticFixture(350, 90, 15), { compass: false });
  for (const alpha of [350, 337, 325]) step(magneticFixture(alpha, 98, 15), { compass: false });
  window.orientation = 0;
  step(magneticFixture(325, 110, 15));
  step(magneticFixture(325, 70, 15));

  // A small correction on return to a measurable top edge changes the
  // reference smoothly, even when the displayed view is set to snap.
  const corrected = magneticFixture(325, 70, 15, 22);
  const before = angle.azimuth;
  step(corrected, { correct: false, delay: 50 });
  assert(turnError(angle.azimuth, before) > 0 && turnError(angle.azimuth, before) < 1);
  for (let i = 0; i < 45; i++) step(corrected, { correct: false, delay: 120 });
  assert(turnError(angle.azimuth, corrected.expected.azimuth) < .002);

  step(magneticFixture(325, 90, 15, 22), { correct: false });
  const lastView = angle;
  step(magneticFixture(150, 90, 15, 22), { compass: false, correct: false, delay: 20 });
  assert.deepEqual(angle, lastView, "A discontinuous sensor frame must not rotate the view.");
  step(magneticFixture(151, 90, 15, 22), { compass: false, correct: false });
  assert.deepEqual(angle, lastView, "Vertical samples alone cannot repair a lost reference.");
  const reacquired = magneticFixture(151, 60, 15, 22);
  step(reacquired, { correct: false });
  step(reacquired);
  wait(1601);
  assert.equal(state, "off", "Silence without a later orientation event must expire.");
  assert.match(message, /手動で見回せます/);

  await hold.toggle();
  step(reacquired, { correct: false });
  step(reacquired);
  const beforeBackground = angle;
  document.hidden = true;
  hold.suspend();
  wait(4000);
  document.hidden = false;
  hold.resume();
  step(magneticFixture(151, 90, 15, 22), { correct: false, compass: false });
  assert.deepEqual(angle, beforeBackground);
  step(reacquired, { correct: false });
  step(reacquired);
  const vertical = magneticFixture(151, 90, 15, 22);
  for (let i = 0; i < 29; i++) step(vertical, { compass: false, delay: 1000 });
  for (let i = 0; i < 3; i++) step(vertical, { compass: false, delay: 1000, correct: false });
  assert.equal(state, "off", "Unverified magnetic yaw is time bounded even with a live relative stream.");
}

(async () => {
  assert.equal(sight(sample(0, 0), 35).altitude, -90);
  assert.equal(sight(sample(0, 180), 35).altitude, 90);
  assert.equal(sight(sample(0, 180), 35).azimuth, 35);
  assert.equal(sight(sample(null, 90)), null);
  assert.equal(absoluteSight(sample(0, 90)), null);
  assert.equal(absoluteSight(earth(0, 180)), null);
  assert.equal(absoluteSight(earth(20, 180), { source: "earth", azimuth: 35 }).azimuth, 35);
  for (const reading of [earth(0, 90), earth(90, 0, -90)]) {
    const point = absoluteSight(reading);
    near(point.azimuth, 0);
    near(point.altitude, 0);
  }
  assert.equal(absoluteSight(magnetic(60, 125)).azimuth, 125);
  assert.equal(absoluteSight(magnetic(120, 180)).azimuth, 0);
  assert.equal(absoluteSight(magnetic(90, 125)), null);
  assert.equal(absoluteSight(magnetic(60, 125, -1)), null);
  assert.equal(absoluteSight({ ...magnetic(60, 125, 28), absolute: true }), null);

  let angle = { azimuth: 180, altitude: 24 }, state, source, message, redraws = 0;
  const hold = create({
    view: globalThis.SkyView, redraw: () => redraws++,
    status: (value, text, mode) => { state = value; message = text; source = mode; },
    reducedMotion: () => false,
  });
  function settle() {
    for (let i = 0; i < 90 && hold.moving(); i++) angle = hold.advance(i * 16, angle);
    assert(!hold.moving());
  }
  assert(!hold.active());
  await hold.toggle();
  assert.equal(state, "waiting");
  send(sample(30, 90));
  send(earth(0, 90), "deviceorientationabsolute");
  send(earth(160, 90), "deviceorientationabsolute");
  assert(!hold.active());
  assert.equal(redraws, 0);
  send(earth(160, 90), "deviceorientationabsolute");
  assert(hold.active());
  assert.equal(source, "earth");
  angle = hold.advance(0, angle);
  assert.equal(angle.azimuth, 200);
  near(angle.altitude, 0);
  send(magnetic(60, 125));
  wait(1700);
  assert(hold.active(), "A competing compass sample must not start an earth-signal timeout.");

  wait(900);
  send(earth(170, 113));
  angle = hold.advance(0, angle);
  assert(angle.azimuth > 190 && angle.azimuth < 200);
  settle();
  assert.equal(angle.azimuth, 190);
  near(angle.altitude, 23);
  wait(900);
  send(magnetic(120, 0, 30));
  wait(600);
  assert(hold.active());
  assert.equal(angle.azimuth, 190);
  send(earth(175, 115));
  settle();
  wait(1700);
  assert(hold.active());
  assert.equal(angle.azimuth, 185);

  const oldListener = events.get("deviceorientation");
  document.hidden = true;
  hold.suspend();
  assert.equal(events.size, 0);
  oldListener(earth(300, 130));
  wait(4000);
  assert(hold.active());
  document.hidden = false;
  hold.resume();
  oldListener(earth(300, 130));
  assert(!hold.moving());
  send(earth(300, 130));
  assert(!hold.moving());
  send(earth(300, 130));
  settle();
  assert.equal(angle.azimuth, 60);
  near(angle.altitude, 40);
  wait(900);
  send(sample(99, 90));
  wait(1601);
  assert.equal(state, "off");
  assert.match(message, /端末の方角を取得できません/);
  assert.equal(angle.azimuth, 60);

  await hold.toggle();
  send(magnetic(110, 210));
  send(magnetic(110, 210));
  settle();
  assert.equal(source, "magnetic");
  assert.equal(angle.azimuth, 30);
  near(angle.altitude, 20);
  const delayed = events.get("deviceorientation");
  send(magnetic(90, 210, -1));
  wait(1601);
  assert.equal(state, "off");
  delayed(earth(80, 110));
  assert(!hold.moving());
  assert.equal(redraws > 0, true);

  await hold.toggle();
  send(sample(0, 90));
  wait(3501);
  assert.equal(state, "off");
  assert.match(message, /手動で見回せます/);
  assert(requests.every(Boolean));

  let grant;
  window.DeviceOrientationEvent.requestPermission = () => new Promise(resolve => { grant = resolve; });
  const pending = hold.toggle();
  hold.stop();
  grant("granted");
  await pending;
  assert.equal(events.size, 0);
  window.DeviceOrientationEvent.requestPermission = async () => "denied";
  await hold.toggle();
  assert.match(message, /許可されません/);
  assert.equal(events.size, 0);
  window.isSecureContext = false;
  await hold.toggle();
  assert.match(message, /取得できません/);
  assert.equal(timers.size, 0);
  window.DeviceOrientationEvent.requestPermission = async () => "granted";
  window.isSecureContext = true;
  await verifyMagneticContinuity();
  console.log("PASS: earth and magnetic axes, portrait/landscape, zenith, invalid compass grace, absolute-only acquisition, permission, resume, stale events and manual fallback.");
  console.log("PASS: independently calculated magnetic sight across vertical posture, Euler folds, north wrap, gradual correction, discontinuity, re-acquisition, silence and bounded coasting.");
})().catch(error => { console.error(error); process.exitCode = 1; });
