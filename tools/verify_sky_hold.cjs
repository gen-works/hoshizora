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
  console.log("PASS: earth and magnetic axes, portrait/landscape, zenith, invalid compass grace, absolute-only acquisition, permission, resume, stale events and manual fallback.");
})().catch(error => { console.error(error); process.exitCode = 1; });
