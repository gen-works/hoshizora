"use strict";

globalThis.Astronomy = require("../docs/assets/astronomy-engine-2.1.19.min.js");
for (const file of ["locations", "observation", "sky", "view", "sky-conditions", "atmosphere", "terrain",
  "meteor-catalog", "meteors", "sky-frames", "solar-system", "comet-catalog", "comet-photometry-cobs", "comets",
  "event-catalog", "event-observations"]) {
  require("../docs/assets/" + file + ".js");
}

const fs = require("node:fs");
const events = AstronomyEventCatalog.events.filter(event => event.phenomenon === "meteor");
const ids = events.map(event => event.eventId).concat("sporadic");
const json = process.argv.includes("--json");
const year = 2026;
const scenesPath = process.argv[2] === "--scenes" ? process.argv[3] : undefined;
const duration = 60;
const seeds = Array.from({ length: 128 }, (_, index) => index + 1);
const frameRate = 30;
const ridgeTop = Math.max(...Array.from({ length: 360 }, (_, azimuth) => SkyTerrain.ridgeAltitude(azimuth)));
const bodiesAt = SolarSystem.create();

function randomFrom(seed) {
  let state = seed * 1099087573;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function bestObservation(id) {
  if (id === "sporadic") return {
    site: Observation.locations.tokyo, instant: Date.parse("2026-02-14T13:00:00Z"), azimuth: 180, aimAltitude: 45,
  };
  const event = events.find(item => item.eventId === id);
  const detail = EventObservations.describe(event, year);
  return Object.values(Observation.locations).map(site => EventObservations.forSite(detail, site).best)
    .filter(Boolean).sort((a, b) => b.score - a.score)[0];
}

function sample(timeline, camera, speed, seed, target) {
  const meteor = HoshizoraMeteors.create(Astronomy, HoshizoraMeteorCatalog, randomFrom(seed));
  const visible = new Set();
  const times = [];
  let strokes;
  let eligible;
  const context = {
    save() {}, restore() {}, beginPath() {}, moveTo() {}, lineTo() {},
    createLinearGradient(x, y, endX, endY) {
      eligible = Math.hypot(endX - x, endY - y) >= 7 &&
        SkyView.elevationAt(camera, (x + endX) / 2, (y + endY) / 2) > ridgeTop;
      return { addColorStop() {} };
    },
    stroke() {
      if (eligible && this.globalAlpha >= 0.35) strokes++;
    },
  };
  for (const { tick, sun, light, active } of timeline) {
    const trails = meteor.advance(tick, camera, sun, light, active, speed);
    const frameTrails = trails.slice();
    // Use the production screen clipping and alpha even when a birth is off-screen or still fading in.
    for (const trail of frameTrails) {
      if (visible.has(trail) || trail.showerId !== target) continue;
      trails.splice(0, trails.length, trail);
      strokes = 0;
      meteor.paint(context, camera, tick);
      if (strokes) {
        visible.add(trail);
        times.push(tick / 1000);
      }
    }
    trails.splice(0, trails.length, ...frameTrails);
  }
  return times;
}

const scenes = scenesPath && fs.existsSync(scenesPath)
  ? JSON.parse(fs.readFileSync(scenesPath, "utf8"))
  : Object.fromEntries(ids.map(id => [id, bestObservation(id)]));
if (scenesPath && !fs.existsSync(scenesPath)) fs.writeFileSync(scenesPath, JSON.stringify(scenes, null, 2));

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  if (!sorted.length) return null;
  const center = Math.floor(sorted.length / 2);
  const value = sorted.length % 2 ? sorted[center] : (sorted[center - 1] + sorted[center]) / 2;
  return Number.isFinite(value) ? Math.round(value * 10) / 10 : null;
}

const results = {};
for (const id of ids) {
  const { site, instant, azimuth, aimAltitude } = scenes[id];
  const observer = NightSky.createObserver(site.latitude, site.longitude);
  const camera = SkyView.camera(SkyView.orientation(azimuth, aimAltitude), 390, 844);
  const sky = HoshizoraMeteors.create(Astronomy);
  const speed = 120;
  const target = events.find(event => event.eventId === id)?.target;
  const timeline = Array.from({ length: frameRate * duration + 1 }, (_, frame) => {
    const tick = frame * 1000 / frameRate;
    const at = instant + tick * speed;
    const [sun, moon] = bodiesAt(at, observer);
    const light = moon.altitude > 0 && sun.altitude < 0 ? Atmosphere.moonlight(sun.altitude, moon) : null;
    return { tick, sun, light, active: id === "sporadic" ? [] : sky.skyAt(at, observer) };
  });
  const runs = seeds.map(seed => sample(timeline, camera, speed, seed, target));
  const total = runs.reduce((sum, run) => sum + run.length, 0);
  results[id] = {
    site: site.id, utc: new Date(instant).toISOString(), count: Math.round(100 * total / runs.length) / 100,
    first: median(runs.map(run => run[0] ?? Infinity)),
    gap: median(runs.flatMap(run => run.slice(1).map((tick, index) => tick - run[index]))),
    zero: runs.filter(run => !run.length).length,
  };
}
if (json) console.log(JSON.stringify({ year, trials: seeds.length, results }, null, 2));
else {
  console.log("390×844 CSS px; 30 Hz; 128 seeds; 60 s wall time; 120×.");
  console.log("Visible target-source trail: ≥7 px, alpha ≥0.35, midpoint above the maximum ridge.");
  console.log("First/gap in seconds. Null first = censored beyond 60 s; null gap = no consecutive pair.");
  console.table(results);
}
