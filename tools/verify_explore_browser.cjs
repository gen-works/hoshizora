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
      window.galaxyPaintsById = {};
      window.targetArrows = 0;
      window.targetRings = 0;
      window.figureHighlights = 0;
      const stroke = CanvasRenderingContext2D.prototype.stroke;
      CanvasRenderingContext2D.prototype.stroke = function (...args) {
        if (this.canvas.id === "sky" && this.strokeStyle === "#acd7ef") window.figureHighlights++;
        return stroke.apply(this, args);
      };
      Object.defineProperty(window, "SkyExplore", {
        configurable: true,
        get: () => exploration,
        set(api) {
          const original = api.paintGalaxy;
          api.paintGalaxy = (...args) => {
            const point = original(...args);
            if (point) {
              window.galaxyPaints++;
              const id = args[4]?.id ?? "m31";
              window.galaxyPaintsById[id] = (window.galaxyPaintsById[id] ?? 0) + 1;
            }
            return point;
          };
          const ring = api.paintTargetRing;
          api.paintTargetRing = (...args) => {
            window.targetRings++;
            return ring(...args);
          };
          const arrow = api.paintTargetArrow;
          api.paintTargetArrow = (...args) => {
            window.targetArrows++;
            return arrow(...args);
          };
          exploration = api;
        },
      });
      window.dispatchOrientation = (alpha, beta, gamma) => window.dispatchEvent(
        new DeviceOrientationEvent("deviceorientation", { alpha, beta, gamma }));
    });
    await page.goto(root);
    await page.click("#toggle-play");
    let before = await page.locator("#clock-time").getAttribute("datetime");
    let site = await page.locator("#city").inputValue();
    const deck = page.locator("#panel-explore");
    await deck.click();
    await page.click("#sky-hold");
    assert.match(await page.locator("#sky-hold-status").textContent(), /許可されません/);
    await page.evaluate(() => { window.permissionResult = "granted"; });
    await page.click("#sky-hold");
    await page.evaluate(() => window.dispatchOrientation(0, 120, 0));
    await page.waitForFunction(() => document.getElementById("view-altitude").textContent === "仰角 30°");
    assert(!(await page.isVisible("#direction-controls")));
    assert(await page.isVisible("#sky-center"));
    assert.equal(await page.locator("#sky-center").textContent(), "南に合わせる");
    await page.click("#close-panel");
    const beforeDrag = await page.locator("#view-bearing").textContent();
    const beforeTilt = await page.locator("#view-altitude").textContent();
    await page.mouse.move(width * .5, height * .38);
    await page.mouse.down();
    await page.mouse.move(width * .54, height * .41, { steps: 3 });
    await page.mouse.up();
    await page.waitForFunction(previous => document.querySelector("#view-bearing").textContent !== previous, beforeDrag);
    const adjusted = await page.locator("#view-bearing").textContent();
    const tilt = await page.locator("#view-altitude").textContent();
    assert.notEqual(tilt, beforeTilt);
    await page.evaluate(() => window.dispatchOrientation(0, 120, 0));
    await page.waitForTimeout(100);
    assert.equal(await page.locator("#view-bearing").textContent(), adjusted);
    assert.equal(await page.locator("#view-altitude").textContent(), tilt);
    if (width === 390) {
      const x = width / 2, y = height * .36;
      const session = await context.newCDPSession(page);
      const touch = (type, touchPoints) => session.send("Input.dispatchTouchEvent", { type, touchPoints });
      await touch("touchStart", [{ x: x - 20, y, id: 1 }]);
      await touch("touchStart", [{ x: x - 20, y, id: 1 }, { x: x + 20, y, id: 2 }]);
      await touch("touchMove", [{ x: x - 65, y, id: 1 }, { x: x + 65, y, id: 2 }]);
      await touch("touchEnd", []);
      assert(parseInt(await page.locator("#fov-value").textContent(), 10) < 65);
      assert.equal(await page.locator("#view-bearing").textContent(), adjusted);
      await page.setViewportSize({ width: 844, height: 390 });
      await page.evaluate(() => window.dispatchOrientation(0, 120, 0));
      assert.equal(await page.locator("#view-bearing").textContent(), adjusted);
      await page.setViewportSize({ width, height });
      await page.click("#panel-place");
      await page.selectOption("#city", "naha");
      await page.click("#panel-date");
      await page.fill("#local-time", "20:00");
      await page.evaluate(() => window.dispatchOrientation(0, 120, 0));
      assert.equal(await page.locator("#view-bearing").textContent(), adjusted);
      assert.equal(await page.locator("#view-altitude").textContent(), tilt);
      assert.equal(await page.locator("#sky-hold").getAttribute("aria-pressed"), "true");
      before = await page.locator("#clock-time").getAttribute("datetime");
      site = await page.locator("#city").inputValue();
      await page.click("#close-panel");
    }
    await page.click("#sky-center");
    await page.waitForFunction(() => document.querySelector("#view-bearing").textContent === "180°" &&
      document.querySelector("#view-altitude").textContent === "仰角 30°");
    await deck.click();
    await page.click("#sky-hold");
    assert(await page.isVisible("#direction-controls"));
    const stopped = await page.locator("#view-altitude").textContent();
    await page.evaluate(() => window.dispatchOrientation(0, 30, 0));
    assert.equal(await page.locator("#view-altitude").textContent(), stopped);
    await page.click("#zoom-in");
    if (await page.locator("#zoom-in").isEnabled()) await page.click("#zoom-in");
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
    const status = page.locator("#sky-query-status");
    assert.match(await status.textContent(), /名前を入力/);
    const clear = page.getByRole("button", { name: "検索と案内をクリア" });
    assert(!(await clear.isVisible()));
    await query.fill("not-a-target");
    await page.click("#sky-query-submit");
    assert.match(await status.textContent(), /0件.*候補が見つかりません/);
    await status.scrollIntoViewIfNeeded();
    assert(await status.isVisible());
    const clearBox = await clear.boundingBox();
    assert(clearBox.width >= 44 && clearBox.height >= 44);
    await clear.click();
    assert.equal(await query.inputValue(), "");
    assert(!(await clear.isVisible()));
    await query.fill("ぷれあです");
    assert.equal(await page.locator("#sky-results button").count(), 1);
    assert.match(await page.locator("#sky-results button").textContent(), /すばる/);
    await query.dispatchEvent("compositionstart");
    await query.fill("ミザール");
    await query.press("Enter");
    assert(await page.isVisible("#observation-panel"));
    await query.dispatchEvent("compositionend");
    await query.press("Enter");
    await page.waitForFunction(() => /ミザール/.test(document.getElementById("target-description").textContent));
    await page.click("#target-clear");
    await deck.click();
    await query.fill("アンドロメダ");
    await page.click("#sky-query-submit");
    assert.equal(await page.locator("#sky-results button").count(), 2);
    assert(await page.isVisible("#observation-panel"));
    await query.fill("アンドロメダ大星雲");
    await page.click("#sky-query-submit");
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
      await page.click("#zoom-reset");
      await page.click("#panel-guide");
      await page.uncheck("#show-bodies");
      await page.uncheck("#show-constellations");
      await page.uncheck("#show-lines");
      await deck.click();
      const rings = await page.evaluate(() => { window.namedStars.clear(); return window.targetRings; });
      await query.fill("M31");
      await page.click("#sky-query-submit");
      await page.waitForFunction(count => window.targetRings > count, rings);
      assert.equal(await page.locator("#fov-value").textContent(), "72°");
      assert(!(await page.evaluate(() => window.namedStars.has("アンドロメダ銀河"))));
      await page.click("#target-clear");
      const cleared = await page.evaluate(() => window.targetRings);
      await page.waitForTimeout(110);
      assert.equal(await page.evaluate(() => window.targetRings), cleared);
      for (const [input, name] of [["おりおん座", "オリオン座"], ["きょうしちょう座", "きょしちょう座"]]) {
        await deck.click();
        await query.fill(input);
        await page.click("#sky-query-submit");
        await page.waitForFunction(label => document.querySelector("#target-description").textContent.startsWith(label + "（代表方向）"), name);
        if (name === "オリオン座") {
          await page.waitForFunction(() => window.figureHighlights > 0 && window.namedStars.has("オリオン座"));
        } else {
          await page.waitForFunction(() => /地平線下/.test(document.querySelector("#target-description").textContent));
        }
        await page.waitForTimeout(300);
        assert.equal(await page.evaluate(() => window.targetRings), cleared);
        await page.click("#target-clear");
      }
      await page.click("#panel-guide");
      assert(!(await page.locator("#show-constellations").isChecked()));
      assert(!(await page.locator("#show-lines").isChecked()));
      await page.check("#show-bodies");
      await page.check("#show-constellations");
      await page.check("#show-lines");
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
      const zoomedRings = await page.evaluate(() => window.targetRings);
      await page.evaluate(() => window.dispatchEvent(new Event("resize")));
      await page.waitForFunction(count => window.targetRings > count, zoomedRings);
      await page.click("#look-north");
      await page.waitForFunction(() => /画面外/.test(document.getElementById("target-description").textContent));
      await page.click("#panel-date");
      await page.fill("#local-time", "12:00");
      await deck.click();
      await query.fill("M31");
      await query.press("Enter");
      await page.waitForFunction(() => /見つけにくい|観測できません|山並み/.test(
        document.getElementById("target-description").textContent));
      await page.click("#panel-place");
      await page.selectOption("#region", "oceania");
      await page.selectOption("#city", "sydney");
      await page.click("#panel-date");
      await page.fill("#local-time", "23:00");
      for (const [text, id, name] of [["大マゼラン星雲", "lmc", "大マゼラン雲"], ["ＳＭＣ", "smc", "小マゼラン雲"]]) {
        await deck.click();
        await query.fill(text);
        const before = await page.evaluate(id => window.galaxyPaintsById[id] ?? 0, id);
        await page.click("#sky-query-submit");
        await page.waitForFunction(label => document.querySelector("#target-description").textContent.startsWith(label), name);
        await page.waitForFunction(({ id, before }) => window.galaxyPaintsById[id] > before, { id, before });
      }
      await page.click("#panel-place");
      await page.selectOption("#region", "japan");
      await page.selectOption("#city", "tokyo");
      for (const [text, id, name] of [["LMC", "lmc", "大マゼラン雲"], ["小マゼラン星雲", "smc", "小マゼラン雲"]]) {
        await deck.click();
        await query.fill(text);
        const before = await page.evaluate(id => window.galaxyPaintsById[id], id);
        await page.click("#sky-query-submit");
        await page.waitForFunction(label => {
          const text = document.querySelector("#target-description").textContent;
          return text.startsWith(label) && text.includes("地平線下");
        }, name);
        assert.equal(await page.evaluate(id => window.galaxyPaintsById[id], id), before);
      }
      await deck.click();
      await page.click("#zoom-reset");
      await page.click("#sky-hold");

      async function face(azimuth, altitude) {
        await page.evaluate(({ azimuth, altitude }) => {
          for (let i = 0; i < 3; i++) window.dispatchEvent(new DeviceOrientationEvent("deviceorientationabsolute",
            { alpha: (360 - azimuth) % 360, beta: 90 + altitude, gamma: 0, absolute: true }));
        }, { azimuth, altitude });
      }
      await face(90, 24);
      await page.waitForFunction(() => document.querySelector("#view-bearing").textContent === "90°");
      assert.equal(await page.locator("#sky-center").textContent(), "方角を合わせる");
      for (const [name, kind] of [["月", "太陽・月"], ["木星", "惑星"]]) {
        if (!(await page.isVisible("#observation-panel"))) await deck.click();
        await query.fill(name);
        await page.getByRole("button", { name: name + "（" + kind + "）", exact: true }).click();
        const description = page.locator("#target-description");
        await page.waitForFunction(name => document.querySelector("#target-description").textContent.startsWith(name + " · 方位"), name);
        const [, azimuth, altitude] = (await description.textContent()).match(/方位 (\d+)° \/ 高度 (-?\d+)°/).map(Number);
        const arrows = await page.evaluate(() => window.targetArrows);
        await face((azimuth + 180) % 360, 0);
        await page.waitForFunction(count => window.targetArrows > count &&
          document.querySelector("#target-description").textContent.includes("画面外"), arrows);
        const rings = await page.evaluate(() => window.targetRings);
        await face(azimuth, Math.max(-85, Math.min(85, altitude)));
        await page.waitForFunction(count => window.targetRings > count &&
          !document.querySelector("#target-description").textContent.includes("画面外"), rings);
      }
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
