"use strict";

const assert = require("node:assert/strict");
require("../docs/assets/view.js");
require("../docs/assets/terrain.js");
const view = globalThis.SkyView;
const terrain = globalThis.SkyTerrain;
const rad = Math.PI / 180;
const near = (a, b) => assert(Math.abs(a - b) < 0.001, `${a} versus ${b}`);
const vector = (az, alt) => [Math.cos(az * rad) * Math.cos(alt * rad),
  -Math.sin(az * rad) * Math.cos(alt * rad), Math.sin(alt * rad)];

for (const [width, height] of [[1280, 850], [390, 844], [844, 390]]) {
  for (const angle of [90, 24, 0, -14, -45, -90]) {
    const camera = view.camera(view.orientation(0, angle), width, height);
    near(view.elevationAt(camera, width / 2, height / 2), angle);
    const forward = vector(0, angle);
    const center = view.point(...forward, camera, angle < 0 ? -1 : 1);
    near(center.x, width / 2);
    near(center.y, height / 2);
    if (angle < 0) assert.equal(view.point(...forward, camera), null);
  }

  const camera = view.camera(view.orientation(0, -2), width, height);
  const point = (az, alt) => {
    const coords = vector(az, alt);
    return { ...view.toCamera(...coords, camera), up: coords[2] };
  };
  const a = point(357, 8), b = point(3, -18);
  const high = view.clipLine(a, b, camera);
  const low = view.clipLine(a, b, camera, -1);
  assert(high && low);
  near(high[1].y, view.horizon(camera));
  near(low[0].y, view.horizon(camera));
  near(high[1].x, low[0].x);
  near(view.elevationAt(camera, low[1].x, low[1].y), -18);
}
assert.equal(view.orientation(0, -200).altitude, -90);
assert.equal(view.orientation(0, 200).altitude, 90);
const south = view.camera(view.orientation(180, -36), 390, 844);
assert.deepEqual(view.celestialPoles(36, south), []);
assert.equal(view.celestialPoles(36, south, -1)[0].key, "south");
const north = view.camera(view.orientation(0, -36), 390, 844);
assert.equal(view.celestialPoles(-36, north, -1)[0].key, "north");

for (let azimuth = 0; azimuth < 360; azimuth++) {
  assert(terrain.ridgeAltitude(azimuth * rad) > 0 && terrain.ridgeAltitude(azimuth * rad) <= 5.4);
}
near(terrain.ridgeAltitude(0), terrain.ridgeAltitude(2 * Math.PI));
for (const angle of [4, 0, -2]) assert.equal(terrain.opacity(angle), 1);
assert.equal(terrain.opacity(-7.5), 0.5);
assert.equal(terrain.opacity(-13), 0);
assert.equal(terrain.opacity(-90), 0);

let updates = 0, composites = 0, image, outline;
globalThis.Path2D = class {
  points = [];
  moveTo(x, y) { this.points.push([x, y]); }
  lineTo(x, y) { this.points.push([x, y]); }
  closePath() {}
};
const surface = { getContext: () => ({
  createImageData: (width, height) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }),
  putImageData(value) { image = value; updates++; },
}) };
const context = {
  drawImage() { composites++; },
  save() {}, restore() {}, clip() {},
  fill(path) { outline = path.points; },
};
const paint = terrain.createPainter(surface);
const level = view.camera(view.orientation(355, 0), 1000, 600);
const labelTop = paint(context, level, 355, view.horizon(level));
assert.equal(updates, 1);
assert(outline.slice(0, 113).every(([x, y]) => {
  const altitude = view.elevationAt(level, x, y);
  return altitude > 0 && altitude < 5.41;
}));
const alpha = target => {
  const col = Math.floor(image.width / 2);
  const rows = Array.from({ length: image.height }, (_, i) => i);
  const altitude = i => view.elevationAt(level, 500, (i + 0.5) * 600 / image.height);
  const row = rows.reduce((best, i) => Math.abs(altitude(i) - target) < Math.abs(altitude(best) - target) ? i : best);
  return image.data[(row * image.width + col) * 4 + 3];
};
assert.equal(alpha(-1), 255);
assert(alpha(-7.5) > 80 && alpha(-7.5) < 170);
assert.equal(alpha(-15), 0);
assert(labelTop(490, 510) < view.horizon(level));
assert(outline.slice(113).every(([x, y]) => Math.abs(view.elevationAt(level, x, y) + 2) < 0.006));
const originalRim = outline;
paint(context, level, 355, view.horizon(level));
assert.deepEqual(outline, originalRim);
paint(context, level, 15, view.horizon(level));
assert.notDeepEqual(outline, originalRim);
assert.equal(updates, 1);
assert.equal(composites, 3);
// A tall crest still occludes the viewport when the geometric horizon is just offscreen.
const high = view.camera(view.orientation(180, 38), 1000, 600);
assert(view.horizon(high) > high.height);
const croppedRidge = paint(context, high, 180, view.horizon(high));
assert(croppedRidge(400, 600) < high.height);
assert.equal(composites, 3);
const nadir = view.camera(view.orientation(0, -90), 1000, 600);
paint(context, nadir, 0, view.horizon(nadir));
assert.equal(composites, 3);
let bufferFills = 0, bufferDraws = 0;
const frame = { getContext: () => ({
  save() {}, restore() {}, clip() {}, drawImage() {}, setTransform() {},
  fill() { bufferFills++; },
}) };
const cached = terrain.createPainter(surface, frame);
const target = { ...context, drawImage(source) { if (source === frame) bufferDraws++; } };
for (let i = 0; i < 3; i++) cached(target, level, 0, view.horizon(level), 2000, 1200);
assert.equal(bufferFills, 1);
assert.equal(bufferDraws, 2);
cached(target, level, 10, view.horizon(level), 2000, 1200);
assert.equal(bufferDraws, 2);
cached(target, level, 10, view.horizon(level), 2000, 1200);
assert.equal(bufferFills, 2);
console.log("PASS: ±90° camera, both hemispheres and celestial poles, geometric seam, angular band, ridge and mask reuse.");
