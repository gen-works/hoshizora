"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright-core");
const { buildPreview } = require("./build_netlify_preview.cjs");
const { buildFixture, env } = require("./verify_netlify_preview.cjs");

const preview = { ...env, REVIEW_ID: "9", DEPLOY_PRIME_URL: env.DEPLOY_PRIME_URL.replace("42", "9") };
const screens = [[1280, 850], [820, 1180], [1180, 820], [320, 568], [390, 844], [480, 320], [844, 390]];
const controls = "#direction-controls button";

async function assertManual(page) {
  assert.equal(await page.locator("#sky-hold").getAttribute("aria-pressed"), "false");
  const problems = await page.locator(controls).evaluateAll(buttons => {
    const obstruction = document.querySelectorAll(".clock, .development-preview, #sky-hold, .controls, .analytics-consent");
    return buttons.flatMap(button => {
      const r = button.getBoundingClientRect();
      const overlapping = Array.from(obstruction).find(element => {
        const o = element.getBoundingClientRect();
        return o.width && o.height && o.left < r.right && o.right > r.left && o.top < r.bottom && o.bottom > r.top;
      });
      return button.disabled || r.width === 0 || r.height === 0 || r.x < 0 || r.right > innerWidth ||
        !button.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)) ||
        overlapping ? [[button.id, overlapping?.className]] : [];
    });
  });
  assert.deepEqual(problems, []);
}

async function main() {
  const { root, docs } = buildFixture();
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? "/usr/bin/chromium" });
  try {
    const publish = buildPreview(preview, root);
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
    const outside = [], failures = [];
    const production = "https://gen-works.github.io";
    await context.route("**/*", route => {
      const url = new URL(route.request().url());
      if (url.origin === preview.DEPLOY_PRIME_URL || url.origin === preview.DEPLOY_URL) {
        return route.fulfill({ path: path.join(publish, url.pathname === "/" ? "/index.html" : url.pathname) });
      }
      if (url.origin === production) {
        return route.fulfill({ path: path.join(docs, url.pathname.replace(/^\/hoshizora\//, "") || "index.html") });
      }
      outside.push(url.origin);
      return route.abort();
    });
    await context.addInitScript(() => {
      for (const type of ["deviceorientation", "deviceorientationabsolute"]) {
        window.addEventListener(type, event => {
          if (event.isTrusted) event.stopImmediatePropagation();
        }, true);
      }
      window.DeviceOrientationEvent.requestPermission = async (absolute) => {
        if (absolute !== true) throw Error("Expected absolute permission");
        window.requestCount = (window.requestCount || 0) + 1;
        return window.sensorPermission ?? "denied";
      };
      window.sendOrientation = ({ type = "deviceorientation", alpha = 0, beta = 45, gamma = 0,
        absolute = false, heading, accuracy }) => {
        const event = new DeviceOrientationEvent(type, { alpha, beta, gamma, absolute });
        if (heading !== undefined) Object.defineProperty(event, "webkitCompassHeading", { value: heading });
        if (accuracy !== undefined) Object.defineProperty(event, "webkitCompassAccuracy", { value: accuracy });
        window.dispatchEvent(event);
      };
    });
    const page = await context.newPage();
    page.on("pageerror", error => failures.push(error.message));
    await page.goto(preview.DEPLOY_PRIME_URL);
    await page.locator("#toggle-play").click();
    assert(await page.locator("#analytics-consent").isVisible());
    for (const [width, height] of screens) {
      await page.setViewportSize({ width, height });
      await assertManual(page);
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator("#analytics-reject").click();
    for (const [direction, azimuth] of [["north", 0], ["east", 90], ["south", 180], ["west", 270]]) {
      await page.click("#look-" + direction);
      await page.waitForFunction(value => document.getElementById("view-bearing").textContent === value + "°", azimuth);
    }
    await page.click("#panel-review");
    assert.equal(await page.locator("#sky-hold-reading").isVisible(), false);
    await page.click("#sky-hold-diagnostics summary");
    const reading = page.locator("#sky-hold-reading");
    const expectText = fragment => page.waitForFunction(value =>
      document.getElementById("sky-hold-reading").textContent.includes(value), fragment, { timeout: 8000 })
      .catch(async error => { throw new Error(`Expected ${fragment}\n${await reading.textContent()}`, { cause: error }); });
    const event = detail => page.evaluate(data => window.sendOrientation(data), detail);
    const compass = page.locator("#sky-hold");
    const start = async permission => {
      await page.evaluate(value => { window.sensorPermission = value; }, permission);
      await compass.click();
    };

    await expectText("状態: OFF · 許可: 未確認");
    assert.equal(await page.evaluate(() => window.requestCount), undefined);
    await start(null);
    await expectText("状態: OFF · 許可: 拒否");
    await assertManual(page);

    await page.evaluate(() => {
      window.savedSensor = window.DeviceOrientationEvent;
      window.DeviceOrientationEvent = undefined;
    });
    await compass.click();
    await expectText("センサー API なし");
    await assertManual(page);
    await page.evaluate(() => { window.DeviceOrientationEvent = window.savedSensor; });

    await start("granted");
    await expectText("状態: 取得待ち · 許可: 許可済み");
    await assertManual(page);
    await event({});
    await expectText("webkitCompassHeading（磁北）=欠損");
    await event({ heading: 90, accuracy: 30 });
    await expectText("磁気精度が 0〜25° の範囲外");
    await event({ beta: 90, heading: 90, accuracy: 8 });
    await expectText("端末が垂直に近い");
    await expectText("取得・復帰待ちタイムアウト（3.5秒）");
    await expectText("deviceorientation · 3件");
    await assertManual(page);

    await start("granted");
    await expectText("deviceorientation · 0件");
    await event({ heading: 90, accuracy: 8 });
    await expectText("同じ基準で向きが近い次のサンプルを待機");
    await event({ heading: 90, accuracy: 8 });
    await expectText("採用中: 磁気基準（磁北）");
    await expectText("磁北基準: 確立");
    await expectText("描画視点 (星空の方位目盛): 方位 90.0° / 高度 -45.0°");
    assert.equal(await page.locator("#direction-controls").isVisible(), false);
    for (const beta of [55, 65, 75, 85, 90]) await event({ beta, heading: 90, accuracy: 8 });
    await expectText("磁北基準: 保持（姿勢から更新）");
    await expectText("計算視線 (磁気基準（磁北）): 方位 90.0° / 高度");
    for (const alpha of [5, 10, 15, 20, 25]) {
      if (alpha === 10) await page.setViewportSize({ width: 844, height: 390 });
      if (alpha === 20) await page.setViewportSize({ width: 390, height: 844 });
      await page.waitForTimeout(800);
      await event({ alpha, beta: 90 });
      assert.equal(await compass.getAttribute("aria-pressed"), "true");
    }
    await expectText("描画視点 (星空の方位目盛): 方位 65.0°");
    for (const beta of [85, 80, 75, 70]) await event({ alpha: 25, beta, heading: 69, accuracy: 8 });
    await expectText("磁北基準: 再補正");
    await expectText("追従中の有効信号の途絶（1.6秒）");
    await expectText("磁北基準: 喪失");
    await expectText("最終採用: 磁気基準（磁北）");
    await assertManual(page);

    await start("granted");
    const earth = { type: "deviceorientationabsolute", beta: 90, alpha: 90, absolute: true };
    await event(earth);
    await event(earth);
    await expectText("採用中: 地球基準（真北）");
    await expectText("deviceorientationabsolute · 2件");
    await expectText("absolute=true");
    await expectText("描画視点 (星空の方位目盛): 方位 270.0°");
    await compass.click();
    await expectText("コンパスで明示的に停止");
    await assertManual(page);
    await expectText("deviceorientationabsolute · 2件");
    await page.click("#sky-hold-clear");
    await expectText("deviceorientationabsolute · 0件");
    await expectText("直近の拒否・保留: なし");
    await page.click("#panel-place");
    await page.selectOption("#region", "polar");
    await page.selectOption("#city", "north_pole");
    await page.click("#close-panel");
    for (const [width, height] of [[320, 568], [390, 844], [480, 320], [844, 390]]) {
      await page.setViewportSize({ width, height });
      await assertManual(page);
      assert.deepEqual(await page.locator(controls).allTextContents(), ["0°", "東90°", "180°", "西90°"]);
    }

    await page.goto(preview.DEPLOY_URL);
    assert.equal(await page.locator("#sky-hold-diagnostics").isVisible(), false);
    assert.equal(await page.evaluate(() => window.SkyHoldDiagnostics), undefined);
    assert.equal(await page.isVisible("#analytics-consent"), false);
    await page.goto(production + "/hoshizora/");
    assert.equal(await page.locator("#sky-hold-diagnostics, script[src*=sky-hold-diagnostics]").count(), 0);
    assert.equal(await page.evaluate(() => window.SkyHoldDiagnostics), undefined);
    assert.deepEqual(outside, []);
    assert.deepEqual(failures, []);
    console.log("PASS: manual controls at seven viewports, permission/off/timeout, WebKit/earth/relative samples, memory reset, exact preview origin, GA4 consent/refusal");
  } finally {
    await browser.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
