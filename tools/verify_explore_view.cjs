"use strict";
const assert = require("node:assert/strict");
require("../docs/assets/view.js");
require("../docs/assets/explore-stars.js");
require("../docs/assets/hyg-v4.1-stars.js");
const view = globalThis.SkyView;

const stars = new Map(globalThis.HYG_STARS.map(row => [row[0], row]));
assert.equal(Object.keys(globalThis.ExploreStars).length, 9);
for (const id of Object.keys(globalThis.ExploreStars)) assert(stars.has(Number(id)), id);
const [mizar, alcor] = [65173, 65272].map(id => stars.get(id));
const vector = row => {
  const a = row[1] - mizar[1], d = row[2];
  return [Math.cos(a) * Math.cos(d), -Math.sin(a) * Math.cos(d), Math.sin(d)];
};
for (const [width, height] of [[390, 844], [1280, 850]]) {
  const aim = view.orientation(0, mizar[2] * 180 / Math.PI);
  const broad = view.camera(aim, width, height);
  const close = view.camera(aim, width, height, view.field.narrow);
  assert.equal(broad.fov, 72);
  assert.equal(close.fov, 10);
  const a = view.point(...vector(mizar), close), b = view.point(...vector(alcor), close);
  assert(Math.hypot(a.x - b.x, a.y - b.y) > 7, "Mizar and Alcor resolve as separate points");
  const origin = camera => view.point(1, 0, 0, camera);
  const horizon = view.camera(view.orientation(0, 0), width, height, 10);
  assert.equal(origin(horizon).y, height / 2);
  assert.equal(view.elevationAt(horizon, width / 2, height / 2), 0);
}
assert.equal(view.fieldOfView(4), 10);
assert.equal(view.fieldOfView(90), 72);
console.log("PASS: Pleiades catalog IDs, Mizar–Alcor separation, shared short-edge FOV and zoomed horizon.");
