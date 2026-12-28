"use strict";

// Exercise the shipped browser code with a controlled clock and Canvas stand-in.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const docs = path.join(__dirname, "../docs");
const html = fs.readFileSync(path.join(docs, "index.html"), "utf8");
assert(!html.includes("toggle-immersive"));
assert(html.indexOf('id="observation-group"') > html.indexOf('id="sky"'));
const scriptFiles = Array.from(html.matchAll(/<script defer src="([^"]+)"/g), (match) => match[1]);

function startApp({ missingScript, mobile = false, reducedMotion = false, inspectEvents = false,
  openedAt = Date.parse("2026-11-27T16:00:00Z"), wallTime = openedAt,
  saved = new Map([["hoshizora.observation.location.v1", "naha"]]), storageFailure = false } = {}) {
  const elements = new Map();
  const events = [];
  let now = 0;
  let nextFrame = null;
  let points = [];
  let labels = [];
  let lineSegments = [];
  let pathSegments = [];
  let pen;
  let width = 1000;
  let height = 500;
  let resize = () => {};
  let draws = 0;
  let horizonSegments = [];
  let bodyMarks = [];
  let bitmaps = 0;
  let arc;
  let halo;
  let starHalos = [];
  let transforms;
  let baseSurface;
  const imageContext = {
    createImageData: (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
    putImageData(image) { this.image = image; bitmaps += 1; },
  };
  function classList() {
    const classes = new Set();
    return {
      add(name) { classes.add(name); },
      remove(name) { classes.delete(name); },
      contains(name) { return classes.has(name); },
      toggle(name, enabled) { if (enabled) classes.add(name); else classes.delete(name); },
    };
  }
  function newFrame() {
    draws += 1;
    starHalos = [];
    halo = null;
    points = [];
    labels = [];
    lineSegments = [];
    horizonSegments = [];
    bodyMarks = [];
  }
  const drawing = {
    drawImage(surface) {
      baseSurface ??= surface;
      if (surface !== baseSurface) return;
      newFrame();
    },
    arc(x, y, radius) { arc = { x, y, radius }; },
    ellipse(x, y, radiusX, radiusY, rotation, from, to, reverse) {
      if (arc) arc.phase = (reverse ? -1 : 1) * radiusX / radiusY;
    },
    fillText(text, x, y) { labels.push({ text, x, y, style: this.fillStyle }); },
    measureText: (label) => ({ width: 11 * label.length }),
    createLinearGradient() { return { addColorStop() {} }; },
    createRadialGradient(x, y, inner, cx, cy, reach) {
      return { x, y, cx, cy, reach, addColorStop(position, color) {
        if (position === 0) this.moonlight = color.startsWith("rgba(108, 150, 198,");
      } };
    },
    fillRect(left, top, w, h) {
      if (this.fillStyle === "#080f1c" && left === 0 && top === 0 && w === width && h === height) newFrame();
      if (typeof this.fillStyle === "object" && !this.fillStyle.moonlight) halo = { ...this.fillStyle, left, top, w, h };
    },
    beginPath() { pathSegments = []; arc = null; },
    moveTo(x, y) { pen = [x, y]; },
    lineTo(x, y) { pathSegments.push([pen, [x, y]]); pen = [x, y]; },
    stroke() {
      if (this.strokeStyle === "rgba(115, 172, 222, 0.62)") lineSegments = pathSegments;
      if (this.strokeStyle === "#7698b8") horizonSegments.push(...pathSegments);
    },
    fill(shape) {
      if (shape || !arc) return;
      if (this.fillStyle.startsWith("rgba(")) {
        points.push(arc);
        if (halo) starHalos.push({ halo, star: arc });
      } else bodyMarks.push({ ...arc, fill: this.fillStyle, angle: this.angle });
      halo = null;
    },
    save() { transforms ??= []; transforms.push({ x: this.x, y: this.y, angle: this.angle, alpha: this.globalAlpha }); },
    restore() {
      const transform = transforms.pop();
      Object.assign(this, { x: transform.x, y: transform.y, angle: transform.angle, globalAlpha: transform.alpha });
    },
    translate(x, y) { this.x = x; this.y = y; },
    rotate(angle) { this.angle = angle; },
    scale() {}, setTransform() {}, setLineDash() {}, strokeText() {}, rect() {}, clip() {}, closePath() {},
  };
  function element(id) {
    if (!elements.has(id)) {
      const markup = new RegExp(`<[^>]+id="${id}"[^>]*>`).exec(html)?.[0];
      assert(markup, `Missing element in index.html: ${id}`);
      const value = /type="(?:date|time)"/.test(markup) ? /value="([^"]+)"/.exec(markup)?.[1] : undefined;
      const selectStart = html.indexOf(`id="${id}"`);
      const selectEnd = html.indexOf("</select>", selectStart);
      const selected = /<select\b/.test(markup)
        ? /<option value="([^"]+)" selected>/.exec(html.slice(selectStart, selectEnd))?.[1]
        : undefined;
      elements.set(id, {
        disabled: /\bdisabled\b/.test(markup),
        checked: /\bchecked\b/.test(markup),
        value: value ?? selected ?? (id === "city" ? "naha" : undefined),
        hidden: /\bhidden\b/.test(markup),
        textContent: "",
        dataset: {},
        classList: classList(),
        setPointerCapture(idToCapture) { this.capturedPointer = idToCapture; },
        addEventListener(type, action) { this[type] = action; },
        getContext: () => drawing,
        getBoundingClientRect: () => ({ left: 0, top: 0, width, height }),
        querySelector: selector => {
          if (selector === ".observation-panel-content") return {};
          return { textContent: id };
        },
        querySelectorAll: () => [],
        contains: () => false,
        replaceChildren(...children) { this.options = children; },
        setAttribute(name, attributeValue) { this[name] = attributeValue; },
      });
    }
    return elements.get(id);
  }
  const document = {
    body: { classList: classList() },
    getElementById: element,
    createElement(tag) {
      if (tag !== "canvas") return {};
      const surface = { getContext: () => ({
        createImageData: imageContext.createImageData,
        setTransform() {}, save() {}, restore() {}, clip() {}, fill() {}, drawImage() {},
        putImageData(image) {
          if (!baseSurface || surface === baseSurface) imageContext.putImageData(image);
        },
      }) };
      return surface;
    },
    addEventListener(type, action) { this[type] = action; },
  };
  const navigation = [...html.matchAll(/id="(panel-[^"]+)" data-panel="([^"]+)"/g)].map(([, id, name]) => {
    const button = element(id);
    button.dataset.panel = name;
    return button;
  });
  element("observation-nav").querySelectorAll = () => navigation;
  const context = vm.createContext({
    console,
    URL,
    Path2D: class { moveTo() {} lineTo() {} closePath() {} },
    document,
    localStorage: {
      getItem(key) { if (storageFailure) throw Error("Unavailable"); return saved.get(key) ?? null; },
      setItem(key, value) { if (storageFailure) throw Error("Unavailable"); saved.set(key, value); },
    },
    location: { href: "http://localhost:8000/hoshizora/" },
    matchMedia: (query) => ({ matches: query.includes("coarse") ? mobile : reducedMotion }),
    devicePixelRatio: 2,
    addEventListener(type, action) { if (type === "resize") resize = action; },
    Date: class extends Date {
      static now() { return wallTime; }
    },
    performance: { timeOrigin: openedAt, now: () => now },
    requestAnimationFrame(callback) { nextFrame = callback; return 1; },
    cancelAnimationFrame() { nextFrame = null; },
  });
  context.window = context;
  for (const file of scriptFiles) {
    if (file === missingScript) continue;
    const filename = path.join(docs, file);
    vm.runInContext(fs.readFileSync(filename, "utf8"), context, { filename });
    if (inspectEvents && file === "assets/analytics.js") {
      context.HoshizoraAnalytics = { record(...args) { events.push(args); } };
    }
  }
  return {
    context, element, document, events,
    points: () => points,
    starHalos: () => starHalos,
    labels: () => labels,
    segments: () => lineSegments,
    horizon: () => horizonSegments[0],
    bodyMarks: () => bodyMarks,
    bitmaps: () => bitmaps,
    background: () => imageContext.image,
    draws: () => draws,
    setWallTime(value) { wallTime = Date.parse(value); },
    advance(milliseconds) {
      now += milliseconds;
      const frame = nextFrame;
      nextFrame = null;
      if (frame) frame(now);
    },
    resize(nextWidth, nextHeight) {
      width = nextWidth;
      height = nextHeight;
      resize();
    },
  };
}

const app = startApp();
const { context, element, advance, resize, points, labels, segments } = app;
const sky = context.NightSky;
const time = () => element("clock-time").dateTime;
const clockText = () => element("clock-minutes").textContent + element("clock-seconds").textContent;
const play = element("toggle-play");
const reset = element("reset-time");
const speed = element("speed");
const playLabel = () => element("play-label").textContent;
const starLabels = () => labels().filter(({ style }) => style === "#e0ebfc");
const constellationLabels = () => labels().filter(({ style }) => style === "#91cff2");
const bodyLabels = () => labels().filter(({ style }) => style === "#fff0c8");
const dateInput = element("date");
const localTime = element("local-time");
const city = element("city");
const submit = (location, date, clock) => {
  city.value = location;
  city.change();
  dateInput.value = date;
  localTime.value = clock;
  element("local-time").change();
};
const toggle = (id) => {
  const input = element(id);
  input.checked = !input.checked;
  input.change();
};

assert.equal(element("sky-error").hidden, true);
assert.equal(context.HYG_STARS.length, 8920);
assert.equal(context.SKY_GUIDE_DATA.constellations.length, 88);
assert.equal(Object.keys(context.SKY_GUIDE_DATA.starNames).length, 88);
assert.equal(context.SKY_GUIDE_DATA.extraStars.length, 2);
const paths = context.SKY_GUIDE_DATA.constellations.flatMap((constellation) => constellation.paths);
assert.equal(new Set(paths.flat()).size, 710);
assert.equal(paths.reduce((sum, line) => sum + line.length - 1, 0), 695);
assert.equal(time(), "2026-11-28T12:00:00.000Z");
assert.equal(element("clock-date").textContent, "2026年11月28日");
assert.equal(clockText(), "21:00:00");
assert.equal(element("timezone").textContent, "UTC+09:00");
assert.equal(playLabel(), "一時停止");
assert.equal(play.disabled, false);
assert.equal(speed.value, "60");
assert.equal(element("view-bearing").textContent, "180°");
assert.equal(element("view-direction").textContent, "南");
assert.equal(element("view-altitude").textContent, "仰角 24°");
assert(points().length > 500);
assert.deepEqual(app.horizon().map(([x, y]) => [x, Math.round(y)]), [[0, 403], [1000, 403]]);
assert(points()[0].radius < points().at(-1).radius);
assert(starLabels().some(({ text }) => text === "フォーマルハウト"));
assert(constellationLabels().some(({ text }) => text === "くじら座"));
assert(segments().length > 0);
const initialPoints = points();

// A gradient centred correctly but clipped by a rectangle at the canvas
// origin is invisible. Check both against the actual projected star.
function checkStarHalos() {
  const halos = app.starHalos();
  assert(halos.some(({ star }) => star.x > 20 && star.y > 20));
  for (const { halo, star } of halos) {
    const reach = star.radius * 4;
    assert.deepEqual([halo.x, halo.y, halo.cx, halo.cy, halo.reach],
      [star.x, star.y, star.x, star.y, reach]);
    assert.deepEqual([halo.left, halo.top, halo.w, halo.h],
      [star.x - reach, star.y - reach, 2 * reach, 2 * reach], "star glow rectangle");
  }
}
checkStarHalos();

for (const [id, current, others] of [
  ["show-lines", segments, [starLabels, constellationLabels]],
  ["show-constellations", constellationLabels, [segments, starLabels]],
  ["show-stars", starLabels, [segments, constellationLabels]],
]) {
  toggle(id);
  assert.equal(current().length, 0);
  assert(others.every((list) => list().length > 0));
  assert.deepEqual(points(), initialPoints);
  toggle(id);
  assert(current().length > 0);
}

advance(1000);
assert.equal(time(), "2026-11-28T12:01:00.000Z");
assert.notEqual(points()[0].x, initialPoints[0].x);
for (const [rate, expected] of [
  ["120", "2026-11-28T12:03:00.000Z"],
  ["30", "2026-11-28T12:03:30.000Z"],
  ["10", "2026-11-28T12:03:40.000Z"],
  ["1", "2026-11-28T12:03:41.000Z"],
]) {
  const before = time();
  speed.value = rate;
  speed.change();
  assert.equal(time(), before);
  advance(1000);
  assert.equal(time(), expected);
}
play.click();
advance(3000);
assert.equal(time(), "2026-11-28T12:03:41.000Z");
assert.equal(playLabel(), "再生");
speed.value = "30";
speed.change();
assert.equal(time(), "2026-11-28T12:03:41.000Z");
play.click();
advance(1000);
assert.equal(time(), "2026-11-28T12:04:11.000Z");

reset.click();
assert.equal(playLabel(), "再生");
advance(1000);
assert.equal(time(), "2026-11-28T12:00:00.000Z");
assert.deepEqual(points(), initialPoints);
play.click();
advance(480000);
assert.equal(element("clock-date").textContent, "2026年11月29日");
assert.equal(clockText(), "01:00:00");
// At this instant all four stars labelled in the first release have left the view.
assert(starLabels().some(({ text }) => ["リゲル", "シリウス", "カノープス"].includes(text)));

assert(segments().length > 0 && constellationLabels().length > 0);

play.click();
submit("tokyo", "2000-02-29", "23:57");
assert.equal(time(), "2000-02-29T14:57:00.000Z");
assert.equal(element("location").textContent, "東京都新宿区");
assert(element("sky")["aria-label"].includes("東京都新宿区"));
const tokyoPoints = points();
submit("sapporo", "2000-02-29", "23:57");
assert.equal(element("location").textContent, "北海道札幌市");
assert.notDeepEqual(points(), tokyoPoints);
submit("osaka", "1900-01-01", "00:00");
assert.equal(time(), "1899-12-31T15:00:00.000Z");
assert.equal(element("location").textContent, "大阪府大阪市");
submit("fukuoka", "1950-07-01", "21:00");
assert.equal(time(), "1950-07-01T11:00:00.000Z");
assert.equal(element("timezone").textContent, "UTC+10:00");
assert.equal(element("location").textContent, "福岡県福岡市");
play.click();
advance(1000);
reset.click();
assert.equal(time(), "2026-11-28T12:00:00.000Z");
assert.equal(element("location").textContent, "福岡県福岡市");
assert.equal(dateInput.value, "2026-11-28");
assert.equal(localTime.value, "21:00");
assert.equal(playLabel(), "再生");

for (const date of ["1899-12-31", "2101-01-01", "1900-02-29", ""]) {
  submit("naha", date, "22:10");
  assert.equal(element("observation-notice").dataset.error, "true");
  assert.equal(time(), "2026-11-28T12:00:00.000Z");
}
const parse = (date, clock) => context.Observation.parseLocal(date, clock, "Asia/Tokyo");
assert.equal(parse("1949-04-03", "00:30").instant, undefined);
assert.equal(parse("1949-09-10", "23:30").instant, Date.parse("1949-09-10T13:30:00Z"));
assert.equal(parse("2000-01-01", "24:00").instant, undefined);

submit("naha", "2100-12-31", "23:59");
speed.value = "60";
speed.change();
play.click();
advance(1000);
assert.equal(element("clock-date").textContent, "2100年12月31日");
assert.equal(clockText(), "23:59:59");
assert.equal(playLabel(), "再生");

submit("naha", "2026-11-28", "21:00");
resize(358, 430);
advance(34);
assert.equal(element("sky").width, 716);
assert.equal(element("sky").height, 860);
assert(points().length > 100);
assert(points().every(({ x, y }) => x >= 0 && x <= 358 && y >= 0 && y <= 430));
checkStarHalos();
assert(segments().flat().every(([x, y]) => x >= -1e-8 && x <= 358 + 1e-8 && y >= -1e-8 && y <= 430 + 1e-8));
assert(labels().every(({ x, y, text }) => x >= 0 && x + 11 * text.length <= 358 && y >= 0 && y <= 430));
assert.equal(sky.relativeFlux(0) / sky.relativeFlux(5), 100);

resize(1000, 500);
advance(34);
const heading = () => element("view-bearing").textContent;
const elevation = () => element("view-altitude").textContent;
const pick = (direction) => element(`look-${direction}`).click();
const headingBefore = time();
let last = points();
for (const [direction, degrees] of [["north", 0], ["east", 90], ["west", 270], ["south", 180]]) {
  pick(direction);
  advance(100);
  assert.notEqual(heading(), `${degrees}°`);
  advance(200);
  assert.equal(heading(), `${degrees}°`);
  assert.equal(elevation(), "仰角 24°");
  assert.equal(time(), headingBefore);
  assert.notDeepEqual(points(), last);
  assert.equal(element(`look-${direction}`)["aria-pressed"], "true");
  assert.equal(speed.value, "60");
  assert.equal(playLabel(), "再生");
  last = points();
}
const view = context.SkyView;
const focal = view.camera(view.initial, 1000, 500).focal;
const skyCanvas = element("sky");
const sendPointer = (event, x, y, id = 1, pointerType = "mouse") => {
  skyCanvas[event]({ button: 0, pointerId: id, clientX: x, clientY: y, pointerType });
};
sendPointer("pointerdown", 500, 250);
assert.equal(skyCanvas.capturedPointer, 1);
sendPointer("pointermove", 100, -600, 2);
advance(34);
assert.equal(heading(), "180°");
sendPointer("pointermove", 500 - focal * Math.PI * 2 - focal * Math.PI / 2, 250);
advance(34);
assert.equal(heading(), "270°");
sendPointer("pointermove", 500 - focal * Math.PI * 2 - focal * Math.PI / 2, 1500);
advance(34);
assert.equal(elevation(), "天頂 90°");
assert.equal(app.horizon(), undefined);
assert(points().length > 0 && segments().length > 0);
sendPointer("pointermove", 500 - focal * Math.PI * 2 - focal * Math.PI / 2, 1500 - focal * Math.PI / 2);
advance(34);
assert.equal(elevation(), "仰角 0°");
assert.deepEqual(app.horizon().map(([x, y]) => [x, Math.round(y)]), [[0, 250], [1000, 250]]);
sendPointer("pointermove", 500 - focal * Math.PI * 2 - focal * Math.PI / 2, -500);
advance(34);
assert.equal(elevation(), "天底 −90°");
assert.equal(element("below-horizon").hidden, false);
assert.equal(app.horizon(), undefined);
assert(points().length > 0 && segments().length > 0);
sendPointer("pointercancel", 0, 0);
assert(!skyCanvas.classList.contains("is-dragging"));
assert.equal(time(), headingBefore);

play.click();
sendPointer("pointerdown", 100, 100, 5, "touch");
sendPointer("pointermove", 40, 160, 5, "touch");
advance(1000);
sendPointer("pointerup", 40, 160, 5, "touch");
assert.equal(time(), "2026-11-28T12:01:00.000Z");
assert.equal(playLabel(), "一時停止");
assert.notEqual(heading(), "270°");
const guidePanel = element("panel-guide");
const savedHeading = heading();
const savedAltitude = elevation();
toggle("show-constellations");
guidePanel.click({ detail: 1 });
assert(!element("observation-panel").hidden);
assert.equal(guidePanel["aria-expanded"], "true");
assert.equal(element("clock-location").textContent, "沖縄県那覇市");
resize(390, 844);
advance(1000);
assert.equal(time(), "2026-11-28T12:02:00.000Z");
assert.equal(heading(), savedHeading);
assert.equal(elevation(), savedAltitude);
assert.equal(element("show-constellations").checked, false);
assert.equal(constellationLabels().length, 0);
assert(points().length > 0 && segments().length > 0);
resize(844, 390);
advance(34);
assert.equal(skyCanvas.width, 1688);
assert.equal(skyCanvas.height, 780);
assert(points().every(({ x, y }) => x >= 0 && x <= 844 && y >= 0 && y <= 390));
app.document.keydown({ key: "Escape" });
assert(element("observation-panel").hidden);
assert.equal(playLabel(), "一時停止");
assert.equal(speed.value, "60");
assert.equal(heading(), savedHeading);

for (const { label, mobile, local } of [
  { label: "desktop night", mobile: false, local: "21:00" },
  { label: "mobile night", mobile: true, local: "21:00" },
  { label: "mobile twilight", mobile: true, local: "17:50" },
  { label: "mobile daylight", mobile: true, local: "12:00" },
]) {
  const simulation = startApp({ mobile });
  if (mobile) {
    simulation.resize(390, 844);
    simulation.advance(35);
  }
  simulation.element("date").value = "2026-12-21";
  simulation.element("local-time").value = local;
  simulation.element("local-time").change();
  const rate = simulation.element("speed");
  rate.value = "120";
  rate.change();
  const beforeTest = Date.parse(simulation.element("clock-time").dateTime);
  const count = simulation.draws();
  const skyUpdates = simulation.bitmaps();
  const start = performance.now();
  for (let frame = 0; frame < 120; frame += 1) simulation.advance(1000 / 60);
  const completed = simulation.draws() - count;
  const elapsed = performance.now() - start;
  assert(completed >= (mobile ? 58 : 118) && completed <= (mobile ? 61 : 120));
  const simulatedElapsed = Date.parse(simulation.element("clock-time").dateTime) - beforeTest;
  assert(Math.abs(simulatedElapsed - 240_000) <= 1000);
  const updated = simulation.bitmaps() - skyUpdates;
  assert.equal(updated, label.endsWith("night") ? 0 : completed);
  console.log(`120× / ${label}: ${completed} draws and ${updated} sky updates per 2 simulated wall seconds, ${(elapsed / completed).toFixed(2)} ms/draw (Canvas stub).`);
}

// At local noon star guides stay dark above the horizon, with the night sky below it.
play.click();
submit("naha", "2026-12-21", "12:00");
pick("south");
advance(300);
const daylightHorizon = app.horizon()[0][1];
assert(points().length > 0 && points().every(point => point.y >= daylightHorizon));
assert(segments().length > 0 && segments().every(segment => segment.every(([, y]) => y >= daylightHorizon - 1e-6)));
assert(constellationLabels().every(label => label.y >= daylightHorizon));
assert(app.bodyMarks().some(({ fill }) => fill === "#fff9df"));
assert(bodyLabels().some(({ text }) => text === "太陽"));
const skyColors = app.background().data;
assert(skyColors[2] > skyColors[0] + 80);
const daylightMarks = app.bodyMarks();
toggle("show-bodies");
assert.equal(bodyLabels().length, 0);
assert.deepEqual(app.bodyMarks(), daylightMarks);
toggle("show-stars");
assert.equal(bodyLabels().length, 0);
toggle("show-bodies");
assert(bodyLabels().some(({ text }) => text === "太陽"));
assert(!element("show-stars").checked);
toggle("show-stars");

submit("naha", "2026-11-17", "16:00");
pick("east");
advance(300);
assert(bodyLabels().some(({ text }) => text === "月"));
assert(app.bodyMarks().some(({ fill, angle, phase }) => fill === "#eaf1e8"
  && Number.isFinite(angle) && phase < 0 && phase > -0.12));
const marksBeforePanel = app.bodyMarks();
guidePanel.click({ detail: 1 });
advance(34);
assert(!element("observation-panel").hidden);
assert.deepEqual(app.bodyMarks(), marksBeforePanel);
assert(bodyLabels().some(({ text }) => text === "月"));
toggle("show-bodies");
assert.equal(bodyLabels().length, 0);
assert.deepEqual(app.bodyMarks(), marksBeforePanel);
guidePanel.click({ detail: 1 });
advance(34);
assert(!element("show-bodies").checked);
toggle("show-bodies");

submit("naha", "2026-11-29", "01:00");
pick("east");
advance(300);
assert(points().length > 100);
assert(bodyLabels().some(({ text }) => text === "木星"));
assert(bodyLabels().some(({ text }) => text === "火星"));
const mars = app.bodyMarks().find(({ fill }) => fill === "rgb(255, 158, 116)");
const jupiter = app.bodyMarks().find(({ fill }) => fill === "rgb(250, 217, 174)");
assert(mars && jupiter && jupiter.radius > mars.radius);

const telemetry = startApp({ inspectEvents: true });
const controls = telemetry.element;
telemetry.advance(1000);
const canvasEvents = controls("sky");
canvasEvents.pointerdown({ button: 0, clientX: 300, clientY: 200, pointerId: 1 });
canvasEvents.pointermove({ clientX: 260, clientY: 180, pointerId: 1 });
canvasEvents.pointerup({ pointerId: 1 });
telemetry.advance(100);
assert.deepEqual(telemetry.events, []);
const apply = () => controls("date").change();
apply();
controls("date").value = "1800-02-17";
apply();
controls("city").value = "__proto__";
controls("city").change();
controls("date").value = "2026-11-28";
apply();
assert.deepEqual(telemetry.events, []);
controls("city").value = "sapporo";
controls("date").value = "2003-05-26";
controls("local-time").value = "04:37";
assert.equal(controls("date").input, undefined);
assert.deepEqual(telemetry.events, []);
controls("local-time").change();
controls("city").change();
apply();
controls("local-time").value = "04:37:00";
apply();
controls("look-north").click();
controls("look-north").click();
controls("speed").value = "120";
controls("speed").change();
controls("speed").change();
controls("panel-date").click({ detail: 1 });
controls("panel-date").click({ detail: 1 });
controls("show-lines").checked = false;
controls("show-lines").change();
controls("show-lines").change();
controls("reset-time").click();
controls("now-sky").click();
controls("tonight-sky").click();
assert.deepEqual(telemetry.events, [
  ["date_change"], ["time_change"], ["location_change"], ["direction_change"],
  ["speed_change"], ["guide_toggle"], ["now_sky_select"], ["tonight_sky_select"],
]);
console.log("PASS: the UI records only the eight value-free events, once per committed operation.");

const real = startApp({
  openedAt: Date.parse("2026-12-06T14:59:55Z"),
  wallTime: Date.parse("2026-12-06T15:00:10Z"),
});
const liveTime = () => real.element("clock-time").dateTime;
assert.equal(liveTime(), "2026-12-06T12:00:00.000Z");
real.element("city").value = "tokyo";
real.element("city").change();
real.element("now-sky").click();
assert.equal(real.element("location").textContent, "東京都新宿区");
assert.equal(liveTime(), "2026-12-06T15:00:10.000Z");
assert.equal(real.element("date").value, "2026-12-07");
assert.equal(real.element("local-time").value, "00:00:10");
assert.equal(real.element("speed").value, "1");
assert.equal(real.element("play-label").textContent, "一時停止");
real.document.hidden = true;
real.setWallTime("2026-12-07T15:08:13Z");
real.document.hidden = false;
real.document.visibilitychange();
real.advance(34);
assert.equal(liveTime(), "2026-12-07T15:08:13.000Z");
real.element("city").value = "fukuoka";
real.element("city").change();
real.setWallTime("2026-12-07T15:08:14Z");
real.advance(34);
assert.equal(liveTime(), "2026-12-07T15:08:14.000Z");
real.element("speed").value = "10";
real.element("speed").change();
assert.equal(liveTime(), "2026-12-07T15:08:14.000Z");
real.setWallTime("2026-12-07T15:09:00Z");
real.advance(1000);
assert.equal(liveTime(), "2026-12-07T15:08:24.000Z");
real.element("toggle-play").click();
real.element("tonight-sky").click();
assert.equal(liveTime(), "2026-12-08T12:00:00.000Z");
assert.equal(real.element("speed").value, "60");
assert.equal(real.element("play-label").textContent, "再生");
real.element("now-sky").click();
real.element("tonight-sky").click();
real.advance(1000);
assert.equal(liveTime(), "2026-12-08T12:01:00.000Z");
real.element("reset-time").click();
assert.equal(liveTime(), "2026-12-06T12:00:00.000Z");
console.log("PASS: navigation-day start, city-local midnight, live clock resync, speed continuity, tonight shortcut and opening-day reset.");

const storageKey = "hoshizora.observation.location.v1";
const locationStorage = new Map();
const world = startApp({ saved: locationStorage, inspectEvents: true,
  openedAt: Date.parse("2026-12-10T01:00:00Z"), wallTime: Date.parse("2026-12-10T12:00:00Z") });
const control = world.element;
const selectedTime = () => control("clock-time").dateTime;
const choose = (id, value) => { control(id).value = value; control(id).change(); };
assert.equal(control("city").value, "tokyo");
assert.equal(control("clock-minutes").textContent, "21:00");
assert.deepEqual(world.events, []);
assert.equal(control("region").options.length, 8);
assert.equal(locationStorage.size, 0);
control("toggle-play").click();
choose("local-time", "21:00:30");
control("show-lines").checked = false;
control("show-lines").change();
choose("speed", "120");
control("sky").keydown({ key: "ArrowUp", preventDefault() {} });
world.advance(34);
const elevated = control("view-altitude").textContent;
world.events.length = 0;

choose("region", "europe");
assert.equal(control("city").value, "london");
assert.equal(selectedTime(), "2026-12-10T21:00:30.000Z");
assert.equal(control("local-time").value, "21:00:30");
assert.equal(control("view-altitude").textContent, elevated);
assert.equal(control("speed").value, "120");
assert.equal(control("play-label").textContent, "再生");
assert.equal(control("show-lines").checked, false);
assert.deepEqual(world.events, [["location_change"]]);

control("toggle-play").click();
world.advance(1000);
choose("region", "north_america");
assert.equal(control("city").value, "new_york");
assert.equal(selectedTime(), "2026-12-11T02:02:30.000Z");
assert.equal(control("play-label").textContent, "一時停止");
assert.deepEqual(world.events, [["location_change"], ["location_change"]]);
assert.deepEqual([...locationStorage], [[storageKey, "new_york"]]);

choose("region", "japan");
control("now-sky").click();
assert.equal(control("clock-minutes").textContent, "21:00");
choose("region", "europe");
assert.equal(control("clock-minutes").textContent, "12:00");
choose("region", "north_america");
assert.equal(control("clock-minutes").textContent, "07:00");
assert.equal(control("speed").value, "1");
assert.equal(selectedTime(), "2026-12-10T12:00:00.000Z");
world.setWallTime("2026-12-11T05:00:03Z");
world.document.visibilitychange();
world.advance(40);
assert.equal(selectedTime(), "2026-12-11T05:00:03.000Z");
assert.equal(control("clock-date").textContent, "2026年12月11日");

control("toggle-play").click();
choose("region", "europe");
choose("date", "2026-03-08");
choose("local-time", "02:30:00");
world.events.length = 0;
choose("region", "north_america");
assert.equal(control("region").value, "europe");
assert.equal(control("city").value, "london");
assert.equal(selectedTime(), "2026-03-08T02:30:00.000Z");
assert.match(control("observation-notice").textContent, /存在しません/);
assert.deepEqual(world.events, []);
assert.equal(locationStorage.get(storageKey), "london");

choose("region", "oceania");
choose("city", "tekapo");
control("tonight-sky").click();
assert.equal(selectedTime(), "2026-12-11T08:00:00.000Z");
choose("region", "north_america");
choose("city", "honolulu");
control("reset-time").click();
assert.equal(selectedTime(), "2026-12-10T07:00:00.000Z");
assert.equal(control("date").value, "2026-12-09");
assert.equal(control("play-label").textContent, "再生");

choose("region", "polar");
assert.equal(control("city").value, "north_pole");
assert.equal(control("view-direction").textContent, "経度 0°");
assert.equal(control("view-bearing").hidden, true);
assert.equal(control("view-altitude").textContent, elevated);
assert.equal(control("look-east")["aria-label"], "東経 90°を向く");
assert.match(control("sky")["aria-label"], /経線方向/);
control("look-west").click();
world.advance(300);
assert.equal(control("view-direction").textContent, "西経 90°");
choose("city", "south_pole");
assert.equal(control("view-direction").textContent, "西経 90°");
assert.equal(control("timezone").textContent, "UTC");
control("panel-guide").click({ detail: 1 });
world.advance(34);
assert.equal(control("view-direction").textContent, "西経 90°");
control("panel-guide").click({ detail: 1 });
const revisit = startApp({ saved: locationStorage, inspectEvents: true });
assert.equal(revisit.element("city").value, "south_pole");
assert.equal(revisit.element("view-direction").textContent, "経度 0°");
assert.deepEqual(revisit.events, []);
for (const settings of [{ saved: new Map([[storageKey, "__proto__"]]) }, { storageFailure: true }]) {
  const first = startApp(settings);
  assert.equal(first.element("city").value, "tokyo");
  first.element("region").value = "africa";
  first.element("region").change();
  assert.equal(first.element("city").value, "cairo");
}
const translatedSave = new Map();
const translated = startApp({ saved: translatedSave });
translated.context.HoshizoraJapanese.places.london[0] = "ロンドン（テスト）";
translated.element("region").value = "europe";
translated.element("region").change();
assert.equal(translated.element("city").options[0].textContent, "ロンドン（テスト）");
assert.equal(translatedSave.get(storageKey), "london");
assert.equal(translated.context.Observation.locations.london.latitude, 51.50853);
const reachable = startApp({ saved: new Map(), inspectEvents: true });
const visited = new Set();
for (const { value: region } of reachable.element("region").options) {
  const regionControl = reachable.element("region");
  regionControl.value = region;
  regionControl.change();
  const cityControl = reachable.element("city");
  assert.equal(cityControl.value, cityControl.options[0].value);
  for (const { value: place } of cityControl.options) {
    const old = cityControl.value;
    const eventCount = reachable.events.length;
    cityControl.value = place;
    cityControl.change();
    assert.equal(cityControl.value, place);
    assert.equal(reachable.events.length, eventCount + (old === place ? 0 : 1));
    visited.add(place);
  }
}
assert.equal(visited.size, 23);

const labelSource = fs.readFileSync(path.join(docs, "assets/ja.js"), "utf8");
const jp = vm.runInNewContext(labelSource + "\nHoshizoraJapanese;");
assert.equal(jp.polarLabel(269.99999999999994), "西経 90°");
assert.equal(jp.polarLabel(359.99999999999994), "経度 0°");
const polarSky = startApp({ saved: new Map([[storageKey, "north_pole"]]) });
polarSky.element("toggle-play").click();
for (const [pole, date, polarDay] of [
  ["north_pole", "2026-06-21", true], ["north_pole", "2026-12-22", false],
  ["south_pole", "2026-06-21", false], ["south_pole", "2026-12-22", true],
]) {
  polarSky.element("city").value = pole;
  polarSky.element("city").change();
  polarSky.element("date").value = date;
  polarSky.element("date").change();
  assert.equal(polarSky.element("clock-minutes").textContent, "21:00");
  const y = polarSky.horizon()[0][1];
  assert.equal(!polarSky.points().some(point => point.y < y), polarDay, pole + date);
}
console.log("PASS: regional selection, wall-clock moves, live-time moves, DST rollback, date line, poles and location-only storage.");

for (const file of ["assets/hyg-v4.1-stars.js", "assets/guide-data.js", "assets/solar-system.js",
  "assets/sky-hold.js", "assets/explore-stars.js", "assets/sky-explore.js"]) {
  const missing = startApp({ missingScript: file });
  assert.equal(missing.element("sky-error").hidden, false);
  assert.equal(missing.element("toggle-play").disabled, true);
  assert.equal(missing.points().length, 0);
}
console.log("PASS: real data, 5 independent guides, animation regression, 5 speeds, pause and reset, 5 cities, 1900–2100 dates, DST, pointer input, viewport and direct observation panels, responsive drawing, daytime Sun/Moon, planets and independent body labels, and missing data.");

const north = startApp({ inspectEvents: true, reducedMotion: true });
north.element("toggle-play").click();
north.element("look-north").click();
north.advance(60);
const mark = north.labels().find(item => item.text === "天の北極");
const polaris = north.labels().find(item => item.text === "北極星");
assert(mark && polaris);
assert(Math.abs(mark.y - polaris.y) >= 17 || Math.abs(mark.x - polaris.x) > 44);
const beforeToggle = north.points();
north.element("show-poles").checked = false;
north.element("show-poles").change();
assert.deepEqual(north.points(), beforeToggle);
assert(!north.labels().some(item => item.text === "天の北極"));
assert.deepEqual(north.events.at(-1), ["guide_toggle"]);
