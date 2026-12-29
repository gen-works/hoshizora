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

require("../docs/assets/sky-explore.js");
const explore = globalThis.SkyExplore;
const find = explore.index([{ id: 65173, name: "Mizar" }, { id: 65272, name: "Alcor" }],
  { 65173: "ミザール", 65272: "アルコル" }, {}, { Moon: "月", Sun: "太陽" });
assert.equal(find("みざーる")[0].starId, 65173);
assert.equal(find("プレアデス")[0].starId, 17661);
assert.equal(find("Ｍ 31")[0].starId, "m31");
assert.equal(find("NGC 224")[0].label, "アンドロメダ銀河");
assert.equal(find("Moon")[0].body, "Moon");
assert.deepEqual(find("nothing"), []);
assert.deepEqual(find(""), []);
assert.equal(explore.galaxyOpacity(-3, -25, 0), 0);
assert.equal(explore.galaxyOpacity(60, 0, 0), 0);
assert(explore.galaxyOpacity(42, -21, 0) > explore.galaxyOpacity(42, -21, .8));
assert(explore.galaxyOpacity(42, -14, 0) < explore.galaxyOpacity(42, -21, 0));
console.log("PASS: local names and aliases, missing targets, M31 daylight, horizon and moonlight.");


require("../docs/assets/guide-data.js");
const figures = globalThis.SKY_GUIDE_DATA.constellations;
const search = explore.index([], {}, {}, {}, figures);
assert.equal(search("座").filter(item => item.kind === "星座").length, 88);
for (const [query, code] of [["おりおん座", "Ori"], ["キョシチョウ座", "Tuc"], ["きょうしちょう座", "Tuc"]]) {
  assert.equal(search(query)[0].constellation.code, code);
}
assert.deepEqual(search("アンドロメダ").map(item => item.kind).sort(), ["星座", "銀河"].sort());
assert.equal(search("アンドロメダ大星雲")[0].starId, "m31");
assert.equal(search("アンドロメダ星雲")[0].starId, "m31");
const unit = (longitude, latitude) => {
  const lon = longitude * Math.PI / 180, lat = latitude * Math.PI / 180;
  return { x: Math.cos(lat) * Math.cos(lon), y: Math.cos(lat) * Math.sin(lon), z: Math.sin(lat) };
};
for (const latitude of [0, 89, -89]) {
  const result = explore.representativeDirection([unit(1, latitude), unit(359, latitude)]);
  assert(result.x > 0);
  assert(Math.abs(result.y) < 1e-12);
  assert(Math.abs(Math.hypot(result.x, result.y, result.z) - 1) < 1e-12);
}
console.log("PASS: 88 constellations, spelling variants, multiple matches and wrap/polar directions.");


const cloudMatches = search("マゼラン雲").map(item => item.starId);
assert.deepEqual(cloudMatches.sort(), ["lmc", "smc"]);
assert.equal(search("大マゼラン星雲")[0].starId, "lmc");
assert.equal(search("ＳＭＣ")[0].starId, "smc");
const edgeCamera = view.camera(view.orientation(0, 0), 390, 844);
const right = explore.edgeDirection(edgeCamera, { x: 0, y: -1, z: 0 }, 90, 0);
assert(right.x > 195 && right.x < 390);
assert(Math.abs(right.angle) < 1e-12);
const back = explore.edgeDirection(edgeCamera, { x: -1, y: 0, z: 0 }, -180, 0);
assert(back.x > 0 && back.x < 195);
const above = explore.edgeDirection(edgeCamera, { x: 0, y: 0, z: 1 }, 0, 90);
assert(above.y > 0 && above.y < 422);
assert(explore.galaxyRadius(edgeCamera, explore.galaxies[1]) > explore.galaxyRadius(edgeCamera, explore.galaxies[2]));
console.log("PASS: Magellanic Cloud names and angular scale, near/far edge cues including directly behind.");
