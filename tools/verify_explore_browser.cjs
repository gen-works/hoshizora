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
    assert.deepEqual(outside, []);
    assert.deepEqual(errors, []);
    console.log("PASS", width, height, "sensor permission and fallback, local view and zoom");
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
