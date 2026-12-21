"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { firefox } = require("playwright-core");

const screens = [["pc", 1280, 850], ["phone", 390, 844]];
const scenes = [["day", "12:00", "昼"], ["twilight", "17:25", "航海薄明"], ["night", "21:00", "夜"]];
const referenceDate = Date.parse("2026-12-20T11:55:00Z");

(async () => {
  const output = process.argv[2];
  if (!output) throw Error("Pass a screenshot output directory.");
  fs.mkdirSync(output, { recursive: true });
  const browser = await firefox.launch();
  try {
    for (const [device, width, height] of screens) {
      const page = await browser.newPage({ viewport: { width, height }, hasTouch: device === "phone" });
      const requests = [], errors = [];
      page.on("pageerror", error => errors.push(error.message));
      await page.route(/^https?:/, route => { requests.push(route.request().url()); return route.abort(); });
      await page.addInitScript(openedAt => {
        Object.defineProperty(performance, "timeOrigin", { value: openedAt });
        Date.now = () => openedAt;
      }, referenceDate);
      await page.goto(pathToFileURL(path.join(__dirname, "../docs/index.html")).href);
      await page.locator("#toggle-play:enabled").waitFor();
      await page.evaluate(() => document.fonts.ready);
      await page.click("#toggle-play");
      const checks = await page.evaluate(({ width, height }) => {
        const canvas = document.createElement("canvas");
        Object.assign(canvas, { width, height });
        const context = canvas.getContext("2d");
        const camera = SkyView.camera(SkyView.orientation(180, 0), width, height);
        const y = SkyView.horizon(camera);
        const underlay = "#ed28b0";
        const paint = SkyTerrain.createPainter(document.createElement("canvas"), document.createElement("canvas"));
        const pixel = elevation => {
          const row = y - camera.focal * Math.tan(elevation * Math.PI / 180);
          return [...context.getImageData(Math.floor(width / 2), Math.round(row), 1, 1).data];
        };
        return Array.from({ length: 3 }, () => {
          context.fillStyle = underlay;
          context.fillRect(0, 0, width, height);
          paint(context, camera, 180, y);
          return Object.fromEntries([7, 0.55, -1.8, -7.5, -13.4].map(altitude => [altitude, pixel(altitude)]));
        });
      }, { width, height });
      for (const sample of checks) {
        assert.deepEqual(sample[7], [237, 40, 176, 255]);
        assert.deepEqual(sample[0.55], [13, 22, 33, 255]);
        assert.deepEqual(sample[-1.8], [13, 22, 33, 255]);
        assert(sample[-7.5][0] > 90 && sample[-7.5][0] < 160, JSON.stringify(sample));
        assert.deepEqual(sample[-13.4], [237, 40, 176, 255]);
      }

      for (const [mode, time, stage] of scenes) {
        await page.click("#panel-date");
        await page.fill("#local-time", time);
        await page.click("#close-panel");
        assert.equal(await page.locator("#view-altitude").textContent(), "仰角 24°");
        assert.equal(await page.locator("#sky-state").textContent(), stage);
        assert.equal(await page.locator("#clock-minutes").textContent(), time);
        const opaque = await page.locator("#sky").evaluate(canvas => {
          const { width, height } = canvas.getBoundingClientRect();
          const camera = SkyView.camera(SkyView.initial, width, height);
          const ctx = canvas.getContext("2d");
          const row = Math.round(SkyView.horizon(camera) * canvas.height / height);
          const sample = (x, y) => [...ctx.getImageData(x, y, 1, 1).data];
          const offset = Math.max(2, Math.round(camera.focal * .011 * canvas.height / height));
          return [.27, .46, .69].flatMap(fraction => {
            const x = Math.round(fraction * canvas.width);
            return [sample(x, row - offset), sample(x, row + offset)];
          });
        });
        assert(opaque.every(pixel => pixel.join() === "13,22,33,255"), JSON.stringify({ device, mode, opaque }));
        await page.screenshot({ path: path.join(output, `${device}-${mode}.png`) });
      }
      assert.deepEqual(requests, []);
      assert.deepEqual(errors, []);
      console.log(`PASS: ${width}×${height}, day/twilight/night, opaque mountain and band, angular fade, clear sky, and screenshots at the initial view.`);
      await page.close();
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
