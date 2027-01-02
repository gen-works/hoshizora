"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright-core");
const origin = process.env.HOSHIZORA_PROBE_ORIGIN ?? "http://127.0.0.1:8756";
assert(/^http:\/\/127\.0\.0\.1:\d+$/.test(origin), "Use a loopback test server.");
const out = process.argv[2];
if (out) fs.mkdirSync(out, { recursive: true });
const cases = [[390, 844, "phone"], [820, 1180, "tablet"], [1280, 850, "desktop"]];
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? "/usr/bin/chromium" });
  try {
    for (const [width, height, name] of cases) {
      const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, hasTouch: width === 390 });
      const page = await context.newPage();
      const external = [], errors = [];
      page.on("pageerror", e => errors.push(e.message));
      await page.route("**/*", route => {
        if (new URL(route.request().url()).origin === origin) return route.continue();
        external.push(route.request().url()); return route.abort();
      });
      await page.goto(origin + "/review/v1.4-a/prototype.html");
      await page.selectOption("#target", "NGC1976");
      const metrics = () => page.locator("#size").textContent();
      const widths = {};
      for (const fov of [72, 10, 5, 1, 0.5]) {
        await page.click(`[data-fov="${fov}"]`);
        widths[fov] = Number((await metrics()).match(/長径 ([\d.]+) px/)[1]);
      }
      assert(widths[72] < widths[10] && widths[10] < widths[0.5]);
      if (width === 390) assert.equal(widths[10], 58.4);
      await page.click('[data-fov="10"]');
      await page.click("#info-toggle");
      assert.match(await page.locator("#diagram-caption").textContent(), /模式図/);
      assert.match(await page.locator("#info-facts").textContent(), /90′/);
      const descriptionView = await metrics();
      await page.keyboard.press("Escape");
      assert.equal(await metrics(), descriptionView);
      assert(!(await page.locator("#info").isVisible()));
      if (out && width === 390) await page.screenshot({ path: path.join(out, "mobile-m42.png") });
      await page.selectOption("#target", "NGC6720");
      for (const [fov, expected] of [[10, .8], [1, 8.3], [.5, 16.5]]) {
        await page.click(`[data-fov="${fov}"]`);
        if (width === 390) assert.equal(Number((await metrics()).match(/長径 ([\d.]+) px/)[1]), expected);
      }
      if (out && width === 390) await page.screenshot({ path: path.join(out, "mobile-m57.png") });
      await page.selectOption("#target", "Jupiter");
      await page.click('[data-fov="0.5"]');
      assert.match(await metrics(), /衛星 2\/4/);
      if (width === 390) assert.match(await metrics(), /木星 9\.00 px/);
      await page.click("#info-toggle");
      assert.match(await page.locator("#info-facts").textContent(), /食・描画なし/);
      if (out && (width === 390 || width === 820)) await page.screenshot({ path: path.join(out, name + "-jupiter.png") });
      await page.click("#info-close");
      await page.selectOption("#target", "Saturn");
      assert.match(await metrics(), /開き -6\.17°/);
      if (out && width === 1280) await page.screenshot({ path: path.join(out, "desktop-saturn.png") });
      await page.selectOption("#target", "SaturnEdge");
      assert.match(await metrics(), /開き 0\.02°/);
      await page.selectOption("#target", "DoubleCluster");
      await page.click('[data-fov="5"]');
      assert.match(await metrics(), /中心の間隔 .+′/);
      const starCases = await page.evaluate(() => StageAData.stars.map(({name}) => name));
      for (const target of starCases) {
        await page.selectOption("#target", target);
        await page.click("#info-toggle");
        assert.match(await page.locator("#info-facts").textContent(), /スペクトル型/);
        if (target === starCases.at(-1)) assert.match(await page.locator("#info-facts").textContent(), /B−V色指数資料なし/);
        assert.match(await page.locator("#diagram-caption").textContent(), /模式図/);
        await page.click("#info-close");
      }
      await page.selectOption("#target", "NGC1976");
      await page.click("#reset");
      assert.match(await metrics(), /· 72°/);
      const canvas = page.locator("#sky");
      await canvas.press("+");
      assert.doesNotMatch(await metrics(), /· 72°/);
      await canvas.press("0");
      assert.match(await metrics(), /· 72°/);
      if (width === 390) {
        const cdp = await context.newCDPSession(page);
        const pos = await canvas.boundingBox();
        const y = Math.round(pos.y + pos.height / 2);
        await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: 165, y, id: 1 }, { x: 225, y, id: 2 }] });
        await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: 140, y, id: 1 }, { x: 250, y, id: 2 }] });
        await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      } else {
        await canvas.hover();
        await page.mouse.wheel(0, -200);
      }
      await page.waitForFunction(() => !document.getElementById("size").textContent.includes("· 72°"));
      const measurement = await page.evaluate(() => {
        const plot = document.querySelector("#sky");
        const controls = Array.from(document.querySelectorAll("[data-fov]")).slice(-2);
        const begin = performance.now();
        for (let i = 0; i < 120; i++) controls[i % 2].click();
        return { canvas: [plot.clientWidth, plot.clientHeight], submitMs: (performance.now() - begin) / 120,
          noPageOverflow: document.documentElement.scrollWidth <= innerWidth };
      });
      assert(measurement.noPageOverflow);
      assert.deepEqual(external, []);
      assert.deepEqual(errors, []);
      console.log(JSON.stringify({ name, widths, measurement }));
      await context.close();
    }
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode=1; });
