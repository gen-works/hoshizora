"use strict";

const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { chromium } = require("playwright-core");

const roots = process.argv.slice(2);
assert.equal(roots.length, 2, "Pass the baseline and candidate repo directories.");
const longMs = Number(process.env.HOSHIZORA_LONG_MS ?? 600000);
const shortMs = Math.min(60000, longMs);
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

async function launch(root) {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? "/usr/bin/chromium",
    args: ["--disable-backgrounding-occluded-windows", "--disable-renderer-backgrounding"] });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, timezoneId: "UTC" });
  const url = /^http:\/\/127\.0\.0\.1:\d+\/$/.test(root) ? root
    : pathToFileURL(path.join(root, "docs/index.html")).href;
  const origin = new URL(url).origin;
  await context.route(/^https?:/, route => new URL(route.request().url()).origin === origin
    ? route.continue() : route.abort());
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  const session = await context.newCDPSession(page);
  await session.send("Performance.enable");
  await page.addInitScript(() => {
    const fixedDate = Date.parse("2026-12-14T12:00:00Z");
    Object.defineProperty(performance, "timeOrigin", { value: fixedDate });
    window.d4 = { first: null, draws: 0, comet: 0, meteor: 0 };
    const fill = CanvasRenderingContext2D.prototype.fillRect;
    const request = requestAnimationFrame.bind(window);
    let drawn = false;
    CanvasRenderingContext2D.prototype.fillRect = function (...args) {
      if (this.canvas.id === "sky") {
        drawn = true;
        window.d4.first ??= performance.now();
      }
      return fill.apply(this, args);
    };
    window.requestAnimationFrame = callback => request(tick => {
      drawn = false;
      callback(tick);
      if (drawn) window.d4.draws++;
    });
    // Count actual successful comet paints and live meteor trails.
    function watch(name, instrument) {
      let engine;
      Object.defineProperty(window, name, {
        configurable: true,
        get: () => engine,
        set(api) { engine = instrument(api); },
      });
    }
    watch("SkyComets", api => {
      const paint = api.paint;
      api.paint = (...args) => {
        const shown = paint(...args);
        if (shown) window.d4.comet++;
        return shown;
      };
      return api;
    });
    watch("HoshizoraMeteors", api => {
      const create = api.create;
      api.create = (...args) => {
        const model = create(...args);
        const advance = model.advance;
        model.advance = (...values) => {
          const trails = advance(...values);
          if (trails.length) window.d4.meteor++;
          return trails;
        };
        return model;
      };
      return api;
    });
  });
  await page.goto(url);
  await page.waitForFunction(() => window.d4.first !== null);
  await page.click("#toggle-play");
  await page.selectOption("#speed", "120");
  return { browser, context, page, session, errors };
}

async function scene(page, eventId, below = false) {
  await page.click("#panel-travel");
  await page.click(`[data-event="${eventId}"]`);
  await page.click("#travel-confirm:enabled");
  if (below) {
    await page.locator("#sky").focus();
    for (let i = 0; i < 28; i++) await page.keyboard.press("ArrowDown");
    assert(await page.locator("#below-horizon").isVisible());
  }
  if ((await page.locator("#play-label").textContent()) === "再生") await page.click("#toggle-play");
}

async function sample(run, name, at, before) {
  const { page, session } = run;
  const state = await page.evaluate(() => ({
    ...window.d4, tick: performance.now(), utc: document.querySelector("#clock-time").dateTime, hidden: document.hidden,
  }));
  const heap = await session.send("Runtime.getHeapUsage");
  const result = {
    name, seconds: at / 1000, utc: state.utc, hidden: state.hidden,
    firstCanvasMs: Math.round(state.first), jsHeapMiB: +(heap.usedSize / 1048576).toFixed(1),
    backingMiB: +(heap.backingStorageSize / 1048576).toFixed(1),
    fps: before ? +((state.draws - before.draws) * 1000 / (state.tick - before.tick)).toFixed(1) : null,
    cometPaints: state.comet - (before?.comet ?? 0), meteorFrames: state.meteor - (before?.meteor ?? 0),
  };
  console.log(JSON.stringify(result));
  return state;
}

async function observe(run, label, length) {
  const start = await sample(run, label, 0);
  const began = Date.now();
  await delay(Math.min(length, shortMs));
  const short = await sample(run, label, Math.min(length, shortMs), start);
  if (length > shortMs) {
    await delay(Math.max(0, length - (Date.now() - began)));
    return sample(run, label, length, short);
  }
  return short;
}

async function background(run, label) {
  const { page, session } = run;
  await page.evaluate(() => {
    document.body.dataset.visibilityChanges = "0";
    document.addEventListener("visibilitychange", () => document.body.dataset.visibilityChanges++);
  });
  const before = await page.locator("#clock-time").getAttribute("datetime");
  const frames = await page.evaluate(() => window.d4.draws);
  await session.send("Page.setWebLifecycleState", { state: "frozen" });
  await delay(3500);
  await session.send("Page.setWebLifecycleState", { state: "active" });
  await page.waitForFunction(previous => window.d4.draws > previous, frames);
  const after = await page.locator("#clock-time").getAttribute("datetime");
  assert(Date.parse(after) > Date.parse(before));
  const visibility = await page.locator("body").getAttribute("data-visibility-changes");
  console.log(JSON.stringify({ name: label, freezeResume: { before, after, visibilityEvents: Number(visibility) } }));
}

(async () => {
  const [baseline, candidate] = await Promise.all(roots.map(launch));
  const runs = [baseline, candidate];
  try {
    await Promise.all(runs.map(run => scene(run.page, "leonids-2001")));
    await Promise.all(runs.map((run, index) => observe(run, index ? "candidate/storm" : "baseline/storm", longMs)));
    await Promise.all(runs.map((run, index) => background(run, index ? "candidate" : "baseline")));
    for (const below of [false, true]) {
      await Promise.all(runs.map(run => scene(run.page, "hale-bopp-1997", below)));
      const rows = await Promise.all(runs.map((run, index) =>
        observe(run, `${index ? "candidate" : "baseline"}/${below ? "below" : "comet"}`, shortMs)));
      if (!below) for (const row of rows) assert(row.comet > 0, "Expected visible comet frames.");
    }
    for (const run of runs) assert.deepEqual(run.errors, []);
  } finally {
    await Promise.all(runs.map(run => run.browser.close()));
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
