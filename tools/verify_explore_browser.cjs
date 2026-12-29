"use strict";

const assert = require("node:assert/strict");
const { chromium } = require("playwright-core");
const root = process.env.HOSHIZORA_TEST_URL ?? "http://127.0.0.1:8743/";
assert(/^http:\/\/127\.0\.0\.1:\d+\/$/.test(root));
const screens = [[1280, 850], [820, 1180], [1180, 820], [390, 844], [844, 390]];

async function verify(browser, width, height) {
  const touch = width < 1280;
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch });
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
      window.DeviceOrientationEvent.requestPermission = async (absolute) => {
        if (absolute !== true) throw Error("Absolute permission required");
        return window.permissionResult;
      };
      Object.defineProperty(window.performance, "timeOrigin", { value: Date.parse("2026-12-20T13:00:00Z") });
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
      window.dispatchOrientation = (azimuth, altitude, source) => {
        const type = source === "earth" ? "deviceorientationabsolute" : "deviceorientation";
        const alpha = source === "magnetic" ? 0 : (360 - azimuth) % 360;
        const event = new DeviceOrientationEvent(type,
          { absolute: source === "earth", alpha, beta: 90 + altitude, gamma: 0 });
        if (source === "magnetic") {
          Object.defineProperties(event, {
            webkitCompassHeading: { value: (azimuth + (altitude > 0 ? 180 : 0)) % 360 },
            webkitCompassAccuracy: { value: 8 },
          });
        }
        window.dispatchEvent(event);
      };
    });
    await page.goto(root);
    await page.click("#toggle-play");
    const compass = page.locator("#sky-hold");
    const pressed = () => compass.getAttribute("aria-pressed");
    const bearing = () => page.locator("#view-bearing").textContent();
    const zoomReset = page.locator("#zoom-reset");
    const canvas = page.locator("#sky");
    const query = page.locator("#sky-query");
    const guide = page.locator("#target-description");
    const showPanel = async selector => {
      const button = page.locator(selector);
      if (await button.getAttribute("aria-expanded") !== "true") await button.click();
    };
    const source = [390, 820, 844].includes(width) ? "magnetic" : "earth";
    const face = async (azimuth, altitude, basis = source) => {
      await page.evaluate(({ azimuth, altitude, basis }) => {
        window.dispatchOrientation(azimuth, altitude, basis);
        window.dispatchOrientation(azimuth, altitude, basis);
      }, { azimuth, altitude, basis });
    };
    const turnTo = async (azimuth, altitude) => {
      await face(azimuth, altitude);
      await page.waitForFunction(angle => document.getElementById("view-bearing").textContent === angle + "°", azimuth);
    };
    const enable = async (azimuth = 90, altitude = 30) => {
      assert.equal(await pressed(), "false");
      await compass.click();
      await turnTo(azimuth, altitude);
      assert.equal(await pressed(), "true");
    };
    const select = async text => {
      await showPanel("#panel-explore");
      await query.fill(text);
      await page.click("#sky-query-submit");
    };

    const initialTime = await page.locator("#clock-time").getAttribute("datetime");
    assert.equal(await pressed(), "false");
    assert(!(await zoomReset.isVisible()));
    assert(await page.isVisible("#direction-controls"));
    await compass.click();
    assert.match(await page.locator("#sky-hold-status").textContent(), /許可されません/);
    assert.equal(await pressed(), "false");
    await page.evaluate(() => { window.permissionResult = "granted"; });
    if (width === 390) {
      await compass.click();
      await face(60, 30, "relative");
      assert.equal(await pressed(), "false");
      await page.waitForFunction(() => /方角を取得できません/.test(document.getElementById("sky-hold-status").textContent));
      assert(await page.isVisible("#direction-controls"));
    }

    await enable();
    assert(!(await page.isVisible("#direction-controls")));
    assert.match(await page.locator("#sky-hold-angle").textContent(), source === "magnetic"
      ? /東 90° · 磁北基準 · ON/ : /東 90° · 地球基準 · ON/);
    const x = width / 2, y = height * .35;
    const center = { x, y, id: 1 };
    const session = touch ? await context.newCDPSession(page) : null;
    const fingers = (type, touchPoints) => session.send("Input.dispatchTouchEvent", { type, touchPoints });
    if (touch) {
      await fingers("touchStart", [center]);
      await fingers("touchMove", [{ x: x + 3, y, id: 1 }]);
      assert.equal(await pressed(), "true");
      await fingers("touchStart", [center, { x: x + 30, y, id: 2 }]);
      await fingers("touchMove", [{ x: x - 30, y, id: 1 }, { x: x + 60, y, id: 2 }]);
      await fingers("touchEnd", []);
    } else {
      await page.mouse.move(x, y);
      await page.mouse.wheel(0, -240);
    }
    await zoomReset.waitFor();
    assert.equal(await pressed(), "true");
    await zoomReset.click();
    assert(!(await zoomReset.isVisible()));
    assert.equal(await pressed(), "true");
    if (touch) await page.touchscreen.tap(x, y);
    else await page.mouse.click(x, y);
    assert.equal(await pressed(), "true");
    if (await page.isVisible("#observation-panel")) await page.click("#close-panel");
    if (width === 390 || width === 820) {
      await page.setViewportSize({ width: height, height: width });
      await turnTo(180, 32);
      assert.equal(await pressed(), "true");
      await page.setViewportSize({ width, height });
      await turnTo(90, 30);
    }
    if (width === 390) {
      await showPanel("#panel-place");
      await page.selectOption("#city", "naha");
      await showPanel("#panel-date");
      await page.fill("#local-time", "20:00");
      await page.click("#close-panel");
      await turnTo(90, 30);
      assert.equal(await pressed(), "true");
      assert.equal(await page.locator("#city").inputValue(), "naha");
    } else {
      assert.equal(await page.locator("#clock-time").getAttribute("datetime"), initialTime);
    }
    if (touch) {
      await fingers("touchStart", [center]);
      await fingers("touchMove", [{ x: x + 36, y: y + 25, id: 1 }]);
      await fingers("touchEnd", []);
    } else {
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + 36, y + 25, { steps: 3 });
      await page.mouse.up();
    }
    await page.waitForFunction(() => document.getElementById("view-bearing").textContent !== "90°");
    assert.equal(await pressed(), "false");
    assert(await page.isVisible("#direction-controls"));
    const dragged = await bearing();
    await face(270, 45);
    assert.equal(await bearing(), dragged);
    await canvas.press("+");
    assert(await zoomReset.isVisible());
    await canvas.press("0");
    assert(!(await zoomReset.isVisible()));

    await enable();
    await canvas.press("ArrowRight");
    assert.equal(await pressed(), "false");
    await enable();
    await showPanel("#panel-explore");
    const clear = page.getByRole("button", { name: "検索と案内をクリア" });
    await query.fill("no-such-target");
    assert.match(await page.locator("#sky-query-status").textContent(), /0件/);
    const hit = await clear.boundingBox();
    assert(hit.width >= 44 && hit.height >= 44);
    await clear.click();
    assert(!(await clear.isVisible()));
    await query.fill("アンドロメダ");
    await page.click("#sky-query-submit");
    assert.equal(await page.locator("#sky-results button").count(), 2);
    assert.equal(await pressed(), "true");
    await query.dispatchEvent("compositionstart");
    await query.fill("ミザール");
    await query.press("Enter");
    assert.equal(await pressed(), "true");
    await query.dispatchEvent("compositionend");
    await query.press("Enter");
    assert.equal(await pressed(), "false");
    await page.waitForFunction(() => document.querySelector("#target-description").textContent.startsWith("ミザール"));

    for (const [name, kind] of [["月", "太陽・月"], ["木星", "惑星"]]) {
      await enable(45, 30);
      await showPanel("#panel-explore");
      await query.fill(name);
      assert.equal(await pressed(), "true");
      const rings = await page.evaluate(() => window.targetRings);
      await page.getByRole("button", { name: name + "（" + kind + "）", exact: true }).click();
      assert.equal(await pressed(), "false");
      await face(180, 32);
      await page.waitForFunction(({ name, rings }) => window.targetRings > rings &&
        document.querySelector("#target-description").textContent.startsWith(name + " · 方位") &&
        !document.querySelector("#target-description").textContent.includes("画面外"), { name, rings });
      const [, azimuth] = (await guide.textContent()).match(/方位 (\d+)°/) ?? [];
      await page.waitForFunction(az => {
        const actual = Number.parseInt(document.querySelector("#view-bearing").textContent, 10);
        return Math.abs((actual - Number(az) + 540) % 360 - 180) <= 1;
      }, azimuth);
    }

    if (width === 1280) {
      await select("アンドロメダ大星雲");
      await page.waitForFunction(() => document.querySelector("#target-description").textContent.startsWith("アンドロメダ銀河"));
      const rings = await page.evaluate(() => window.targetRings);
      for (const [text, name] of [["おりおん座", "オリオン座"], ["きょうしちょう座", "きょしちょう座"]]) {
        await enable(45, 30);
        const previous = await page.evaluate(() => window.targetRings);
        await select(text);
        assert.equal(await pressed(), "false");
        await page.waitForFunction(label => document.querySelector("#target-description").textContent.startsWith(label + "（代表方向）"), name);
        await face(180, 32);
        await page.waitForTimeout(340);
        assert.equal(await page.evaluate(() => window.targetRings), previous);
      }
      assert(await page.evaluate(() => window.targetRings) >= rings);

      await showPanel("#panel-place");
      await page.selectOption("#region", "oceania");
      await page.selectOption("#city", "sydney");
      await showPanel("#panel-date");
      await page.fill("#date", "2026-12-20");
      await page.fill("#local-time", "23:00");
      await page.click("#close-panel");
      await canvas.press("+");
      await canvas.press("+");
      for (const [text, id, name] of [["大マゼラン星雲", "lmc", "大マゼラン雲"], ["ＳＭＣ", "smc", "小マゼラン雲"]]) {
        const paints = await page.evaluate(key => {
          window.namedStars.clear();
          return window.galaxyPaintsById[key] ?? 0;
        }, id);
        await select(text);
        await page.waitForFunction(({ id, paints, name }) =>
          window.galaxyPaintsById[id] > paints && window.namedStars.has(name), { id, paints, name });
      }
      await showPanel("#panel-guide");
      await page.uncheck("#show-bodies");
      await page.click("#close-panel");
      const paints = await page.evaluate(() => { window.namedStars.clear(); return window.galaxyPaintsById.smc; });
      await canvas.press("-");
      await page.waitForFunction(previous => window.galaxyPaintsById.smc > previous, paints);
      assert(!(await page.evaluate(() => window.namedStars.has("小マゼラン雲"))));
      await showPanel("#panel-place");
      await page.selectOption("#region", "japan");
      await page.selectOption("#city", "tokyo");
      for (const [text, name] of [["LMC", "大マゼラン雲"], ["SMC", "小マゼラン雲"]]) {
        await select(text);
        await page.waitForFunction(label => {
          const text = document.querySelector("#target-description").textContent;
          return text.startsWith(label) && text.includes("地平線下");
        }, name);
      }
      await enable();
      await showPanel("#panel-travel");
      await page.locator('[data-event="leonids-2001"]').click();
      assert.equal(await pressed(), "true");
      await page.click("#travel-confirm:enabled");
      assert.equal(await pressed(), "false");
    }
    assert.deepEqual(outside, []);
    assert.deepEqual(errors, []);
    console.log("PASS", width, height, "compass acquisition, exclusive controls, zoom, search, and local guidance");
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
