"use strict";
const assert = require("node:assert/strict");
const A = globalThis.Astronomy = require("../docs/assets/astronomy-engine-2.1.19.min.js");
for (const key of ["locations", "observation", "sky", "view", "sky-frames", "solar-system", "sky-conditions", "atmosphere"]) {
  require("../docs/assets/" + key + ".js");
}
const C = globalThis.SkyConditions;
const { locations } = globalThis.Observation;
for (const [edge, lower, at, upper] of [[0, "civil", "day", "day"], [-6, "nautical", "civil", "civil"],
  [-12, "astronomical", "nautical", "nautical"], [-18, "night", "night", "astronomical"]]) {
  assert.deepEqual([-0.0001, 0, 0.0001].map(delta => C.twilight(edge + delta)), [lower, at, upper]);
}
for (const [date, zone, hours] of [["2026-03-08", "America/New_York", 23], ["2026-11-01", "America/New_York", 25],
  ["1948-05-02", "Asia/Tokyo", 23], ["2100-12-31", "UTC", 24]]) {
  const [a, b] = C.dayBounds(Date.parse(date + "T10:00Z"), zone);
  assert.equal(b - a, hours * 3600000);
  assert.equal(Observation.fieldValues(a, zone).date, date);
  assert.notEqual(Observation.fieldValues(b, zone).date, date);
}
const classify = C.createDayClassifier();
for (const [id, first, second] of [["north_pole", "polarDay", "polarNight"], ["south_pole", "polarNight", "polarDay"],
  ["reykjavik", "", ""], ["singapore", "", ""]]) {
  const site = locations[id], observer = NightSky.createObserver(site.latitude, site.longitude);
  for (const [month, expected] of [["06", first], ["12", second]]) {
    const t = Date.parse("2026-" + month + "-21T08:00Z");
    assert.equal(classify(t, site, observer), expected);
    assert(Math.abs(C.sunHeight(t, observer) - SolarSystem.create()(t, observer)[0].altitude) < 0.0001);
  }
}
const pole = locations.north_pole, obs = NightSky.createObserver(90, 0);
const equinox = Date.parse("2026-03-20T12:00Z");
assert.equal(classify(equinox, pole, obs), "");
assert.equal(classify(equinox - 86400000, pole, obs), "polarNight");
assert.equal(C.twilight(C.sunHeight(equinox - 86400000, obs)), "civil");
for (const sign of [1, -1]) {
  for (const hour of [0.2, 12.4, 23.8]) {
    assert.equal(C.polarState(0, 86400000, t => sign * ((t / 3600000 - hour) ** 2 - 0.001)), "");
  }
}
console.log("PASS: five sky states, local days, grazing crossings, polar twilight and seasons.");
