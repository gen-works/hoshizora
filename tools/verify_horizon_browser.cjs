"use strict";

const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { firefox } = require("playwright-core");

async function dateTime(page, date, time) {
  await page.click("#panel-date");
  await page.fill("#date", date);
  await page.fill("#local-time", time);
  await page.click("#close-panel");
  assert.equal(await page.locator("#clock-minutes").textContent(), time);
}

async function aim(page, azimuth, altitude) {
  const rad = Math.PI / 180;
  const cardinal = Math.round(azimuth / 90) % 4;
  const bearing = 90 * cardinal;
  await page.click(["#look-north", "#look-east", "#look-south", "#look-west"][cardinal]);
  await page.waitForFunction(value => document.querySelector("#view-bearing").textContent === value + "°"
    && document.querySelector("#view-altitude").textContent === "仰角 24°", bearing);
  // The live readout rounds degrees. Wait until the shortcut's animation has finished.
  await page.waitForFunction(() => performance.now() - window.lastDirectionClick > 280);
  const { width, height } = await page.locator("#sky").boundingBox();
  const focal = Math.min(width, height) / (2 * Math.tan(36 * rad));
  const dx = -(((azimuth - bearing + 540) % 360) - 180) * focal * rad;
  const dy = (altitude - 24) * focal * rad;
  const pieces = Math.ceil(Math.max(1, Math.abs(dx) / (width * .36), Math.abs(dy) / (height * .32)));
  for (let part = 0; part < pieces; part++) {
    const x = width * .49, y = height * .58;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx / pieces, y + dy / pieces, { steps: 2 });
    await page.mouse.up();
  }
  return { width, height };
}

const initial = "2026-12-20T12:00:00Z";
const localPage = pathToFileURL(path.join(__dirname, "../docs/index.html")).href;

function instrument(openedAt) {
  Object.defineProperty(performance, "timeOrigin", { value: openedAt });
  Date.now = () => openedAt;
  window.skyLabels = new Set();
  window.meteorTails = 0;
  window.lastDirectionClick = 0;
  document.addEventListener("click", event => {
    if (event.target.closest("#direction-controls")) window.lastDirectionClick = performance.now();
  }, true);
  const text = CanvasRenderingContext2D.prototype.fillText;
  CanvasRenderingContext2D.prototype.fillText = function (label, ...args) {
    if (this.canvas.id === "sky") window.skyLabels.add(label);
    return text.call(this, label, ...args);
  };
  const gradient = CanvasRenderingContext2D.prototype.createLinearGradient;
  CanvasRenderingContext2D.prototype.createLinearGradient = function (...args) {
    const result = gradient.call(this, ...args);
    if (this.canvas.id === "sky") {
      const add = result.addColorStop.bind(result);
      result.addColorStop = (position, color) => {
        if (color === "#f6faff") window.meteorTails++;
        add(position, color);
      };
    }
    return result;
  };
}

async function directions(page, time, key) {
  return page.evaluate(({ time, key }) => {
    const observer = NightSky.createObserver(Observation.locations.tokyo.latitude, Observation.locations.tokyo.longitude);
    const instant = Date.parse(time);
    const target = key === "comet"
      ? SkyComets.create()(instant, observer).find(({ record }) => record.apparitionId === "hyakutake-1996")
      : SolarSystem.create()(instant, observer).find(body => body.key === key);
    return NightSky.horizontalCoordinates(target.vector);
  }, { time, key });
}

(async () => {
  const browser = await firefox.launch();
  try {
    for (const viewport of [{ width: 1280, height: 850 }, { width: 390, height: 844 }, { width: 844, height: 390 }]) {
      const page = await browser.newPage({ viewport });
      const requests = [], errors = [];
      page.on("pageerror", error => errors.push(error.message));
      await page.route(/^https?:/, route => { requests.push(route.request().url()); return route.abort(); });
      await page.addInitScript(instrument, Date.parse(initial));
      await page.goto(localPage);
      await page.locator("#toggle-play:enabled").waitFor();
      await page.click("#toggle-play");
      const recorded = await page.locator("#clock-time").getAttribute("datetime");
      await aim(page, 180, -12);
      await page.waitForSelector("#below-horizon");
      await page.waitForFunction(() => document.querySelector("#view-altitude").textContent === "俯角 12°");
      assert.equal(await page.locator("#clock-time").getAttribute("datetime"), recorded);
      if (process.argv[2] && viewport.width === 1280) await page.screenshot({ path: path.join(process.argv[2], "horizon.png") });

      for (const [key, label] of [["Sun", "太陽"], ["Venus", "金星"]]) {
        const coords = await directions(page, initial, key);
        assert(coords.altitude < -30);
        await page.evaluate(() => window.skyLabels.clear());
        await aim(page, coords.azimuth, coords.altitude);
        await page.waitForFunction(name => window.skyLabels.has(name), label);
      }

      await dateTime(page, "2026-12-19", "06:00");
      const moon = await directions(page, "2026-12-18T21:00:00Z", "Moon");
      assert(moon.altitude < -30);
      await page.evaluate(() => window.skyLabels.clear());
      await aim(page, moon.azimuth, moon.altitude);
      await page.waitForFunction(() => window.skyLabels.has("月"));

      await dateTime(page, "2026-12-20", "12:00");
      await aim(page, 180, -90);
      await page.waitForFunction(() => document.querySelector("#view-altitude").textContent === "天底 −90°");
      const sample = () => page.locator("#sky").evaluate(canvas =>
        [...canvas.getContext("2d").getImageData(2, 2, 1, 1).data]);
      const daytime = await sample();
      assert(daytime[2] < 65 && daytime[3] === 255);
      await dateTime(page, "2026-12-20", "21:00");
      assert.deepEqual(await sample(), daytime);
      await page.locator("#sky").press("ArrowUp");
      await page.waitForFunction(() => document.querySelector("#view-altitude").textContent.startsWith("俯角"));

      if (viewport.width === 1280) {
        await dateTime(page, "1996-03-19", "12:00");
        const coords = await directions(page, "1996-03-19T03:00:00Z", "comet");
        assert(coords.altitude < -30);
        await page.evaluate(() => window.skyLabels.clear());
        await aim(page, coords.azimuth, coords.altitude);
        await page.waitForFunction(() => [...window.skyLabels].some(label => label.includes("百武")));
        await dateTime(page, "1996-02-01", "12:00");
        await page.evaluate(() => window.skyLabels.clear());
        await page.locator("#sky").press("ArrowUp");
        await page.waitForFunction(() => window.skyLabels.size > 0);
        assert(!(await page.evaluate(() => [...window.skyLabels].some(label => label.includes("百武")))));

        await dateTime(page, "2001-11-19", "03:25");
        await aim(page, 110, -90);
        await page.selectOption("#speed", "120");
        await page.evaluate(() => { window.meteorTails = 0; });
        const start = await page.locator("#clock-time").getAttribute("datetime");
        await page.click("#toggle-play");
        await page.waitForFunction(value => Date.parse(document.querySelector("#clock-time").dateTime) - Date.parse(value) >= 240000, start);
        assert.equal(await page.evaluate(() => window.meteorTails), 0);
      }

      assert.deepEqual(errors, []);
      assert.deepEqual(requests, []);
      console.log(`PASS: ${viewport.width}×${viewport.height}, horizon, real bodies below, daytime/night backdrop, nadir and input.`);
      await page.close();
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
