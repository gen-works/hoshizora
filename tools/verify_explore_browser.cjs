"use strict";

const assert = require("node:assert/strict");
const { chromium } = require("playwright-core");
const root = process.env.HOSHIZORA_TEST_URL ?? "http://127.0.0.1:8743/";
assert(/^http:\/\/127\.0\.0\.1:\d+\/$/.test(root));
const screens = [[1280, 850], [820, 1180], [1180, 820], [390, 844], [844, 390]];

async function verify(browser, width, height) {
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: width === 390 || height === 390 });
  try {
    const page = await context.newPage();
    const errors = [], outside = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.route(/^https?:/, route => {
      if (new URL(route.request().url()).origin === new URL(root).origin) return route.continue();
      outside.push(route.request().url());
      return route.abort();
    });
    await page.addInitScript(() => {
      window.DeviceOrientationEvent.requestPermission = async () => window.permissionResult;
      window.permissionResult = "denied";
      window.namedStars = new Set();
      const drawText = CanvasRenderingContext2D.prototype.fillText;
      CanvasRenderingContext2D.prototype.fillText = function (label, ...args) {
        if (this.canvas.id === "sky") window.namedStars.add(label);
        return drawText.call(this, label, ...args);
      };
      let exploration;
      window.galaxyPaints = 0;
      Object.defineProperty(window, "SkyExplore", {
        configurable: true,
        get: () => exploration,
        set(api) {
          const original = api.paintGalaxy;
          api.paintGalaxy = (...args) => {
            const point = original(...args);
            if (point) window.galaxyPaints++;
            return point;
          };
          exploration = api;
        },
      });
      window.dispatchOrientation = (alpha, beta, gamma) => window.dispatchEvent(
        new DeviceOrientationEvent("deviceorientation", { alpha, beta, gamma }));
    });
    await page.goto(root);
    await page.click("#toggle-play");
    const before = await page.locator("#clock-time").getAttribute("datetime");
    const site = await page.locator("#city").inputValue();
    const deck = page.locator("#panel-explore");
    await deck.click();
    await page.click("#sky-hold");
    assert.match(await page.locator("#sky-hold-status").textContent(), /許可されません/);
    await page.evaluate(() => { window.permissionResult = "granted"; });
    await page.click("#sky-hold");
    await page.evaluate(() => window.dispatchOrientation(0, 120, 0));
    await page.waitForFunction(() => document.getElementById("view-altitude").textContent === "仰角 30°");
    await page.click("#sky-hold");
    const stopped = await page.locator("#view-altitude").textContent();
    await page.evaluate(() => window.dispatchOrientation(0, 30, 0));
    assert.equal(await page.locator("#view-altitude").textContent(), stopped);
    await page.click("#zoom-in");
    await page.click("#zoom-in");
    assert(parseInt(await page.locator("#fov-value").textContent(), 10) < 50);
    await page.click("#zoom-reset");
    assert.equal(await page.locator("#fov-value").textContent(), "72°");
    await page.click("#close-panel");
    const x = width / 2, y = height * .36;
    if (width === 390 || height === 390) {
      const session = await context.newCDPSession(page);
      const touch = (type, touchPoints) => session.send("Input.dispatchTouchEvent", { type, touchPoints });
      await touch("touchStart", [{ x: x - 20, y, id: 1 }]);
      await touch("touchStart", [{ x: x - 20, y, id: 1 }, { x: x + 20, y, id: 2 }]);
      await touch("touchMove", [{ x: x - 65, y, id: 1 }, { x: x + 65, y, id: 2 }]);
      await touch("touchEnd", []);
    } else {
      await page.mouse.move(x, y);
      await page.mouse.wheel(0, -240);
    }
    await page.waitForFunction(() => Number.parseInt(document.getElementById("fov-value").textContent, 10) < 65);
    assert(!(await page.isVisible("#observation-panel")));
    assert.equal(await page.locator("#view-altitude").textContent(), stopped);
    assert.equal(await page.locator("#clock-time").getAttribute("datetime"), before);
    assert.equal(await page.locator("#city").inputValue(), site);
    assert.equal(await page.locator("#toggle-play").getAttribute("data-playing"), "false");
    await deck.click();
    const query = page.locator("#sky-query");
    await query.fill("not-a-target");
    assert.match(await page.locator("#sky-query-status").textContent(), /候補が見つかりません/);
    await page.click("#sky-query-clear");
    assert.equal(await query.inputValue(), "");
    await query.fill("ぷれあです");
    assert.equal(await page.locator("#sky-results button").count(), 1);
    assert.match(await page.locator("#sky-results button").textContent(), /すばる/);
    await query.fill("ミザール");
    await query.press("Enter");
    await page.waitForFunction(() => /ミザール/.test(document.getElementById("target-description").textContent));
    await page.click("#target-clear");
    await deck.click();
    await query.fill("Ｍ 31");
    await page.locator("#sky-results button").click();
    await page.waitForFunction(() => /アンドロメダ銀河.*高度/.test(document.getElementById("target-description").textContent));
    assert.equal(await page.locator("#clock-time").getAttribute("datetime"), before);
    assert.equal(await page.locator("#city").inputValue(), site);
    assert.equal(await page.locator("#toggle-play").getAttribute("data-playing"), "false");
    await page.click("#target-clear");
    await deck.click();
    await page.click("#sky-hold");
    await page.evaluate(() => window.dispatchOrientation(0, 120, 0));
    await page.waitForFunction(() => document.getElementById("view-altitude").textContent === "仰角 30°");
    const held = await page.locator("#view-bearing").textContent();
    await query.fill("月");
    await page.getByRole("button", { name: "月（太陽・月）", exact: true }).click();
    await page.waitForFunction(() => /月.*高度.*(?:左|右|上|下)/.test(document.getElementById("target-description").textContent));
    assert.equal(await page.locator("#view-bearing").textContent(), held);
    if (width === 1280) {
      await deck.click();
      await page.click("#sky-hold");
      await page.click("#panel-date");
      await page.fill("#date", "2026-12-20");
      await page.fill("#local-time", "21:00");
      await deck.click();
      for (let step = 0; step < 6 && await page.locator("#zoom-in").isEnabled(); step++) await page.click("#zoom-in");
      assert.equal(await page.locator("#fov-value").textContent(), "10°");
      await query.fill("すばる");
      await page.evaluate(() => window.namedStars.clear());
      await query.press("Enter");
      await page.waitForFunction(() => ["エレクトラ", "マイア", "メローペ", "アトラス"]
        .some(label => window.namedStars.has(label)));
      await deck.click();
      await query.fill("M31");
      const paints = await page.evaluate(() => window.galaxyPaints);
      await query.press("Enter");
      await page.waitForFunction(count => window.galaxyPaints > count, paints);
      await page.click("#panel-date");
      await page.fill("#local-time", "12:00");
      await deck.click();
      await query.fill("M31");
      await query.press("Enter");
      await page.waitForFunction(() => /見つけにくい|観測できません|山並み/.test(
        document.getElementById("target-description").textContent));
    }
    assert.deepEqual(outside, []);
    assert.deepEqual(errors, []);
    console.log("PASS", width, height, "sensor permission and fallback, zoom, search and local guidance");
  } finally {
    await context.close();
  }
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? "/usr/bin/chromium" });
  try {
    for (const [width, height] of screens) await verify(browser, width, height);
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
