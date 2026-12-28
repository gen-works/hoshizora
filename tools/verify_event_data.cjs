"use strict";

// Offline master contract. Nothing in tools/data is served by Pages or Netlify.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
require("../docs/assets/locations.js");
require("../docs/assets/observation.js");
const { regions } = globalThis.Observation;
const read = name => JSON.parse(fs.readFileSync(path.join(__dirname, "data", name + ".json"), "utf8"));
const id = s => assert(typeof s === "string" && /^[a-z0-9_-]+$/i.test(s), "invalid ID");
const nonempty = s => assert(typeof s === "string" && s.trim(), "missing text");
const num = (n, lo, hi) => assert(Number.isFinite(n) && n >= lo && n <= hi, "out of range");
const angle = n => { num(n, 0, 360); assert(n < 360); };
function instant(s) {
  const ms = Date.parse(s);
  assert(Number.isFinite(ms) && new Date(ms).toISOString() === s, "expected canonical UTC");
  return ms;
}
const date = s => instant(s + "T00:00:00.000Z");
function unique(rows, keys) {
  const seen = new Set();
  for (const row of rows) {
    const key = keys.map(k => row[k]).join("/");
    assert(!seen.has(key), "duplicate " + key);
    seen.add(key);
  }
  return seen;
}
function validate({ sources, showers, annual, comets, events }) {
  for (const [key, source] of Object.entries(sources)) {
    id(key);
    for (const field of ["title", "credit", "reuse"]) nonempty(source[field]);
    for (const field of ["url", "terms"]) assert.equal(new URL(source[field]).protocol, "https:");
    const retrieved = date(source.retrieved);
    if (source.published !== null) assert(date(source.published) <= retrieved);
  }
  const groups = unique(showers, ["showerId"]);
  unique(annual, ["showerId", "year", "peakId", "revision"]);
  unique(comets, ["apparitionId"]);
  unique(events, ["eventId"]);
  for (const row of [...showers, ...annual, ...comets, ...events]) {
    assert.equal(row.approved, true, "unapproved data");
    // A row default may be overridden by field, e.g. measured time and estimated brightness.
    for (const field of Object.keys(row).filter(k => !["origin", "approved"].includes(k))) {
      const meta = row.origin[field] ?? row.origin.default;
      assert(Object.hasOwn(sources, meta.source), "unknown source");
      assert(["observed", "forecast", "standard", "effect", "calculated"].includes(meta.kind));
      nonempty(meta.unit);
      nonempty(meta.method);
      if (row[field] === null) nonempty(row.origin[field]?.reason);
    }
  }
  for (const s of showers) {
    id(s.showerId);
    for (const v of [s.startDeg, s.peakDeg, s.endDeg, s.raDeg]) angle(v);
    assert((s.peakDeg - s.startDeg + 360) % 360 <= (s.endDeg - s.startDeg + 360) % 360);
    assert(s.startDeg !== s.endDeg);
    num(s.decDeg, -90, 90);
    num(s.speedKmS, 1, 100);
    num(s.zhr, 1, Number.MAX_VALUE);
    num(s.populationIndex, 1, 10);
    assert.equal(s.equinox, "J2000");
    assert.equal(s.radiantFrame, "EQJ");
    for (const field of ["name", "features"]) nonempty(s[field]);
    date(s.startDate); date(s.endDate);
    num(s.curve.beforeDeg, 0.01, 180); num(s.curve.afterDeg, 0.01, 180);
    for (const value of [s.raDrift, s.decDrift]) if (value !== null) num(value, -20, 20);
    assert.equal(typeof s.fireballs, "boolean");
  }
  for (const a of annual) {
    assert(groups.has(a.showerId));
    id(a.peakId); id(a.revision);
    assert(Number.isInteger(a.year)); num(a.year, 1900, 2100);
    const peak = instant(a.peakUtc);
    assert.equal(new Date(peak).getUTCFullYear(), a.year);
    assert(instant(a.fromUtc) <= peak && peak < instant(a.untilUtc));
    for (const rate of [a.hr, a.zhr]) if (rate !== null) num(rate, 0, Number.MAX_VALUE);
    assert(a.hr !== null || a.zhr !== null);
    nonempty(a.conditions);
    assert.equal(typeof a.fireballs, "boolean");
    assert(["lower", "estimate", "measured", null].includes(a.hrBound));
    assert.equal(a.hr === null, a.hrBound === null);
    assert(new Set(a.fields).size === a.fields.length);
    assert(a.fields.length && a.fields.every(k => ["peakUtc", "hr", "zhr"].includes(k) && a[k] !== null));
  }
  for (const c of comets) {
    id(c.cometId); id(c.apparitionId);
    for (const key of ["solution", "frame", "timeScale"]) nonempty(c[key]);
    const first = instant(c.fromUtc), last = instant(c.untilUtc);
    assert(first < last && c.samples.length >= 2);
    num(c.maxGapSeconds, 1, 86400);
    if (c.photometry) {
      assert(["model", "observed", "hold"].includes(c.photometry));
      assert.equal(typeof c.predicted, "boolean");
      for (const name of ["ionDeg", "dustDeg"]) num(c.tail[name], 0, 40);
      num(c.tail.fan, 0, 1);
    }
    let prior;
    for (const [utc, ra, dec, au, r, mag] of c.samples) {
      const t = instant(utc);
      assert(t >= first && t <= last);
      if (prior !== undefined) assert(t > prior && t - prior <= 1000 * c.maxGapSeconds);
      prior = t;
      angle(ra); num(dec, -90, 90); num(au, Number.MIN_VALUE, Number.MAX_VALUE);
      if (c.photometry) {
        num(r, Number.MIN_VALUE, Number.MAX_VALUE);
        if (mag !== null) num(mag, -40, 100);
      }
    }
    assert(instant(c.samples[0][0]) === first && prior === last);
    if (c.magnitude !== null) num(c.magnitude, -40, 100);
  }
  for (const e of events) {
    id(e.eventId);
    assert(["annual", "special"].includes(e.kind)); nonempty(e.description);
    assert(["meteor", "comet"].includes(e.phenomenon));
    assert(Array.isArray(e.sources) && e.sources.length && e.sources.every(source => Object.hasOwn(sources, source)));
    assert(Array.isArray(e.historicalRegions) && e.historicalRegions.every(region => regions.includes(region)));
    if (e.phenomenon === "meteor") {
      assert.equal(e.highlight, undefined);
      assert.match(e.description, /^[^。]+。$/);
      assert(groups.has(e.target) && e.hold === false);
      if (e.kind === "special") assert(annual.some(a => a.showerId === e.target));
    } else {
      nonempty(e.highlight);
      const comet = comets.find(c => c.apparitionId === e.target);
      assert(comet && e.kind === "special");
      assert.equal(e.hold, comet.photometry === "hold");
    }
  }
}
validate({ sources: read("event-sources"), showers: read("showers"), annual: read("shower-years"),
  comets: read("comets"), events: read("events") });
const events = read("events");
assert.equal(events.filter(e => e.kind === "annual").length, 11);
assert.equal(events.filter(e => !e.hold).length, 20);
assert.deepEqual(events.filter(e => e.hold).map(e => e.eventId), ["ikeya-seki-1965"]);

// Only synthetic records exercise the contract in A. Never ship fixture values.
const meta = { source: "fixture", kind: "standard", unit: "see field suffix", method: "test" };
const base = { approved: true, origin: { default: meta } };
const fromUtc = "2000-01-01T00:00:00.000Z", untilUtc = "2000-01-01T01:00:00.000Z";
const sample = {
  sources: { fixture: { title: "Test", credit: "Test", reuse: "Test only", published: null,
    retrieved: "2000-01-01", url: "https://example.org", terms: "https://example.org" } },
  showers: [{ ...base, showerId: "a", startDeg: 355, peakDeg: 1, endDeg: 20, raDeg: 11, decDeg: -21,
    equinox: "J2000", radiantFrame: "EQJ", speedKmS: 20, zhr: 10, populationIndex: 2.1, name: "test",
    startDate: "1999-12-27", endDate: "2000-01-17", raDrift: 1, decDrift: 0, fireballs: false,
    curve: { beforeDeg: 2, afterDeg: 3 }, features: "test" }],
  annual: [{ ...base, showerId: "a", peakId: "p", revision: "r", year: 2000, fromUtc, untilUtc,
    peakUtc: fromUtc, hr: 8, hrBound: "measured", zhr: 10, fields: ["hr"], conditions: "test", fireballs: false }],
  comets: [{ ...base, cometId: "b", apparitionId: "c", solution: "test", frame: "ICRF", timeScale: "UTC",
    fromUtc, untilUtc, samples: [[fromUtc, 359, 10, 1], [untilUtc, 1, 10, 1]], maxGapSeconds: 3600,
    magnitude: null, origin: { default: meta, magnitude: { ...meta, reason: "missing" } }, tail: "test" }],
  events: [{ ...base, eventId: "d", kind: "special", phenomenon: "comet", target: "c", description: "test",
    highlight: "test", hold: false, sources: ["fixture"], historicalRegions: [] }],
};
validate(sample);
for (const change of [
  d => d.showers.push(d.showers[0]), d => d.showers[0].decDeg = NaN, d => d.showers[0].peakDeg = 200,
  d => d.annual[0].year = 2101, d => d.annual[0].peakUtc = untilUtc, d => d.annual[0].approved = false,
  d => d.annual[0].fields.push("hr"), d => d.annual[0].hrBound = null, d => d.showers[0].curve.beforeDeg = -5,
  d => d.events[0].historicalRegions.push("unknown"), d => d.events[0].target = "unknown",
  d => d.comets[0].maxGapSeconds = 60, d => delete d.comets[0].origin.magnitude,
  d => d.sources.fixture.reuse = "", d => d.showers[0].origin.default.source = "missing",
]) {
  const bad = structuredClone(sample);
  change(bad);
  assert.throws(() => validate(bad));
}
console.log("PASS: four offline masters, provenance, missing data and 15 invalid fixtures.");

const photos = read("comet-photos");
const cometEvents = read("events").filter(event => event.phenomenon === "comet");
assert.deepEqual(Object.keys(photos).sort(), cometEvents.map(event => event.target).sort());
assert.deepEqual(photos["halley-2061"], photos["halley-1986"]);
const files = new Set();
const leonidsPhoto = read("leonids-photo");
for (const [photo, directory] of [
  ...Object.values(photos).map(photo => [photo, "comet-photos"]), [leonidsPhoto, "meteor-photos"],
]) {
  for (const field of ["author", "alt", "date", "license"]) nonempty(photo[field]);
  assert.match(photo.file, /^[a-z0-9-]+\.webp$/);
  const source = new URL(photo.source);
  assert.equal(source.origin, "https://commons.wikimedia.org");
  assert(source.pathname.startsWith("/wiki/File:"));
  if (photo.licenseUrl) {
    const license = new URL(photo.licenseUrl);
    assert.equal(license.origin, "https://creativecommons.org");
    assert.match(license.pathname, /^\/licenses\/by(?:-sa)?\/[234]\.[05]\/$/);
  } else {
    assert.equal(photo.license, "Public Domain");
  }
  num(photo.width, 1, 640);
  num(photo.height, 1, 640);
  const buffer = fs.readFileSync(path.join(__dirname, "../docs/assets", directory, photo.file));
  assert.equal(buffer.toString("ascii", 0, 4), "RIFF");
  assert.equal(buffer.toString("ascii", 8, 12), "WEBP");
  assert(buffer.length < 115000);
  files.add(photo.file);
}
assert.equal(files.size, cometEvents.length);
assert.match(leonidsPhoto.note, /10秒露光/);
console.log("PASS: comet and Leonids photo coverage, sources, licenses, WebP format and size.");

const illustration = read("leonids-illustration");
assert.equal(illustration.file, "leonids-2001-illustration.webp");
assert.deepEqual([illustration.width, illustration.height], [959, 540]);
assert.match(illustration.alt, /AI生成.*イメージ画像/);
assert.match(illustration.caption, /AI生成によるイメージ/);
assert.match(illustration.note, /観測写真ではありません。.*観測記録を正確に再現したものではありません/);
const artwork = fs.readFileSync(path.join(__dirname, "../docs/assets/meteor-photos", illustration.file));
assert.equal(artwork.toString("ascii", 0, 4), "RIFF");
assert.equal(artwork.toString("ascii", 8, 12), "WEBP");
assert(artwork.length < 115000);
console.log("PASS: the Leonids illustration is separate from observation photos and has its own disclosure.");

const viewing = read("meteor-viewing-sample");
const meteorEvents = read("events").filter(event => event.phenomenon === "meteor");
assert.deepEqual(Object.keys(viewing.results).sort(), [...meteorEvents.map(event => event.eventId), "sporadic"].sort());
num(viewing.trials, 100, 1000);
const showers = read("showers");
for (const event of meteorEvents.filter(event => event.kind === "annual")) {
  const result = viewing.results[event.eventId];
  const { zhr } = showers.find(group => group.showerId === event.target);
  assert(Object.hasOwn(Observation.locations, result.site));
  instant(result.utc);
  const range = zhr >= 80 ? [8, 15] : zhr >= 20 ? [3, 6] : [1, 3];
  num(result.count, ...range);
  num(result.zero, 0, viewing.trials);
}
console.log("PASS: measured 120× viewing estimates for all showers and the storm.");
