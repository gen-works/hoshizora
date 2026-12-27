"use strict";
const assert = require("node:assert/strict");
globalThis.Astronomy = require("../docs/assets/astronomy-engine-2.1.19.min.js");
for (const file of ["locations", "observation", "sky", "view", "sky-conditions", "atmosphere", "meteor-catalog",
  "meteors", "sky-frames", "comet-catalog", "comet-photometry-cobs", "comets", "event-catalog", "event-observations"]) {
  require("../docs/assets/" + file + ".js");
}
const C = globalThis.EventObservations;
const { events } = globalThis.AstronomyEventCatalog;
const { locations } = globalThis.Observation;
const meteor = globalThis.HoshizoraMeteors;
assert(!C.validYear(1899) && C.validYear(1900) && C.validYear(2100) && !C.validYear(2101));
for (const year of [1900, 2001, 2026, 2100]) {
  for (const e of events.filter(row => row.kind === "annual")) {
    const d = C.describe(e, year);
    assert(d.start < d.peak && d.peak < d.end);
    assert.equal(new Date(d.peak).getUTCFullYear(), year);
    if (e.target === "qua") assert(new Date(d.start).getUTCFullYear() === year - 1);
  }
}
for (const e of events) {
  const d = C.describe(e, 2001);
  const results = Object.values(locations).map(site => C.forSite(d, site));
  const candidates = results.flatMap(result => result.best ? [result.best] : []);
  if (e.hold) {
    assert.equal(candidates.length, 0);
    assert(results.every(result => /保留/.test(result.reason)));
    continue;
  }
  assert(candidates.length >= 3, e.eventId);
  assert(results.every(r => r.best || r.reason));
  const candidate = candidates.sort((a, b) => b.score - a.score)[0];
  assert(candidate.altitude >= 7 && candidate.sunHeight < 0);
  assert(candidate.instant >= d.start && candidate.instant <= d.end);
  const outputFields = Observation.fieldValues(candidate.instant, candidate.site.timeZone);
  assert(Observation.withinBounds(outputFields.date));
  const obs = NightSky.createObserver(candidate.site.latitude, candidate.site.longitude);
  if (d.shower) {
    const existing = meteor.create(Astronomy).skyAt(candidate.instant, obs).find(x => x.shower === d.shower);
    assert(existing && Boolean(existing.special) === Boolean(d.storm), e.eventId);
  } else {
    const existing = SkyComets.create()(candidate.instant, obs).find(x => x.record === d.comet);
    assert(existing && existing.magnitude === candidate.magnitude, e.eventId);
  }
  console.log(e.eventId, candidate.site.id, new Date(candidate.instant).toISOString(), candidates.length);
}
const d = C.describe(events.find(e => e.eventId === "leonids-2001"), 2001);
assert(C.forSite(d, locations.tokyo).best?.historical);
assert(C.forSite(d, locations.south_pole).reason);
const recommend = C.create();
const cached = recommend(d);
assert.equal(recommend(d), cached);
cached.then(rows => {
  assert.equal(rows.size, 23);
  console.log("PASS: 20 journeys, held outlier, year limits, natural event engine, current-site failure and lazy cached recommendations.");
}).catch(error => { console.error(error); process.exitCode = 1; });
