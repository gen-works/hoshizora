"use strict";

globalThis.Astronomy = require("../docs/assets/astronomy-engine-2.1.19.min.js");
for (const file of ["locations", "observation", "sky", "view", "sky-conditions", "atmosphere", "terrain",
  "meteor-catalog", "meteors", "sky-frames", "solar-system", "comet-catalog", "comet-photometry-cobs", "comets",
  "event-catalog", "event-observations"]) {
  require("../docs/assets/" + file + ".js");
}

const fs = require("node:fs");
const ids = ["lyr", "eta", "per", "gem", "leo", "leonids-2001"];
const scenesPath = process.argv[2] === "--scenes" ? process.argv[3] : undefined;
const duration = 120;
const seeds = Array.from({ length: 12 }, (_, index) => index + 1);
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
  const event = AstronomyEventCatalog.events.find(item => item.eventId === id);
  const detail = EventObservations.describe(event, 2026);
  return Object.values(Observation.locations).map(site => EventObservations.forSite(detail, site).best)
    .filter(Boolean).sort((a, b) => b.score - a.score)[0];
}

function sample(timeline, camera, speed, seed) {
  const meteor = HoshizoraMeteors.create(Astronomy, HoshizoraMeteorCatalog, randomFrom(seed));
  const born = new Set();
  const visible = new Set();
  let first = null;
  let firstMinute = 0;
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
      born.add(trail);
      if (visible.has(trail)) continue;
      trails.splice(0, trails.length, trail);
      strokes = 0;
      meteor.paint(context, camera, tick);
      if (strokes) {
        visible.add(trail);
        first ??= tick / 1000;
        if (tick <= 60000) firstMinute++;
      }
    }
    trails.splice(0, trails.length, ...frameTrails);
  }
  return { born: born.size, visible: visible.size, first, firstMinute };
}

const scenes = scenesPath && fs.existsSync(scenesPath)
  ? JSON.parse(fs.readFileSync(scenesPath, "utf8"))
  : Object.fromEntries(ids.map(id => [id, bestObservation(id)]));
if (scenesPath && !fs.existsSync(scenesPath)) fs.writeFileSync(scenesPath, JSON.stringify(scenes, null, 2));

console.log("390×844 CSS px; 30 Hz; 12 seeds; 120 s wall time; both rates use the same candidate and view.");
console.log("A visible trail needs ≥7 px, alpha ≥0.35 and a midpoint above the maximum terrain ridge.");
for (const id of ids) {
  const candidate = scenes[id];
  const { site, instant, azimuth, aimAltitude } = candidate;
  const observer = NightSky.createObserver(site.latitude, site.longitude);
  const camera = SkyView.camera(SkyView.orientation(azimuth, aimAltitude), 390, 844);
  const sky = HoshizoraMeteors.create(Astronomy);
  console.log(id, site.id, new Date(instant).toISOString());
  for (const speed of [60, 120]) {
    const timeline = Array.from({ length: frameRate * duration + 1 }, (_, frame) => {
      const tick = frame * 1000 / frameRate;
      const at = instant + tick * speed;
      const [sun, moon] = bodiesAt(at, observer);
      const light = moon.altitude > 0 && sun.altitude < 0 ? Atmosphere.moonlight(sun.altitude, moon) : null;
      return { tick, sun, light, active: sky.skyAt(at, observer) };
    });
    const runs = seeds.map(seed => sample(timeline, camera, speed, seed));
    const mean = field => (runs.reduce((sum, run) => sum + run[field], 0) / runs.length).toFixed(1);
    const waits = runs.map(run => run.first ?? Infinity).sort((a, b) => a - b);
    const median = (waits[waits.length / 2 - 1] + waits[waits.length / 2]) / 2;
    console.log(`  ${speed}×  births ${mean("born")}  visible ${mean("visible")} (first minute ${mean("firstMinute")})  median wait ${Number.isFinite(median) ? median.toFixed(1) : ">120"} s  no visible ${waits.filter(wait => !Number.isFinite(wait)).length}/${runs.length}  Sun ${timeline[0].sun.altitude.toFixed(1)}→${timeline.at(-1).sun.altitude.toFixed(1)}°`);
  }
}
