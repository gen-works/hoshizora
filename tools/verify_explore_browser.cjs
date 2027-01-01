"use strict";

const assert = require("node:assert/strict");
const { chromium } = require("playwright-core");
const root = process.env.HOSHIZORA_TEST_URL ?? "http://127.0.0.1:8743/";
assert(/^http:\/\/127\.0\.0\.1:\d+\/$/.test(root));
const screens = [[1280, 850], [820, 1180], [1180, 820], [320, 568], [390, 844], [844, 390]];

async function verify(browser, width, height) {
  const touch = width < 1280;
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch });
  try {
    const page = await context.newPage();
    const errors = [], outside = [], sensorAssets = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.route(/^https?:/, route => {
      if (/sky-hold|diagnostic/i.test(new URL(route.request().url()).pathname)) sensorAssets.push(route.request().url());
      if (new URL(route.request().url()).origin === new URL(root).origin) return route.continue();
      outside.push(route.request().url());
      return route.abort();
    });
    await page.addInitScript(() => {
      const sensorEvents = ["deviceorientation", "deviceorientationabsolute", "devicemotion"];
      window.sensorActivity = [];
      const addListener = EventTarget.prototype.addEventListener;
      EventTarget.prototype.addEventListener = function (type, ...args) {
        if (sensorEvents.includes(type)) window.sensorActivity.push(type);
        return addListener.call(this, type, ...args);
      };
      for (const sensor of [window.DeviceOrientationEvent, window.DeviceMotionEvent]) {
        if (sensor) sensor.requestPermission = async () => {
          window.sensorActivity.push("requestPermission");
          return "denied";
        };
      }
      Object.defineProperty(window.performance, "timeOrigin", { value: Date.parse("2026-12-20T13:00:00Z") });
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
    });
    await page.goto(root);
    await page.click("#toggle-play");
    const bearing = () => page.locator("#view-bearing").textContent();
    const altitude = () => page.locator("#view-altitude").textContent();
    const currentView = async () => [await bearing(), await altitude()];
    const zoomReset = page.locator("#zoom-reset");
    const canvas = page.locator("#sky");
    const query = page.locator("#sky-query");
    const guide = page.locator("#target-description");
    const showPanel = async selector => {
      const button = page.locator(selector);
      if (await button.getAttribute("aria-expanded") !== "true") await button.click();
    };
    const look = async (direction, degrees) => {
      await page.locator("#look-" + direction).click();
      await page.waitForFunction(angle => document.getElementById("view-bearing").textContent === angle + "°", degrees);
    };
    const select = async text => {
      await showPanel("#panel-explore");
      await query.fill(text);
      await page.click("#sky-query-submit");
    };

    const initialTime = await page.locator("#clock-time").getAttribute("datetime");
    assert(!(await zoomReset.isVisible()));
    assert.equal(await page.locator("[id^=sky-hold], script[src*=sky-hold]").count(), 0);
    for (const [direction, degrees] of [["north", 0], ["south", 180], ["west", 270], ["east", 90]]) {
      await look(direction, degrees);
    }
    const eastView = await currentView();
    await page.evaluate(() => {
      for (const type of ["deviceorientation", "deviceorientationabsolute"]) {
        for (let i = 0; i < 2; i++) {
          const event = new DeviceOrientationEvent(type, { absolute: type.endsWith("absolute"), alpha: 52, beta: 120, gamma: 0 });
          Object.defineProperties(event, {
            webkitCompassHeading: { value: 295 }, webkitCompassAccuracy: { value: 8 },
          });
          window.dispatchEvent(event);
        }
      }
      window.dispatchEvent(new Event("pageshow"));
    });
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    assert.deepEqual(await currentView(), eastView);
    const x = width / 2, y = height * .35;
    const center = { x, y, id: 1 };
    const session = touch ? await context.newCDPSession(page) : null;
    const fingers = (type, touchPoints) => session.send("Input.dispatchTouchEvent", { type, touchPoints });
    if (touch) {
      await fingers("touchStart", [center]);
      await fingers("touchMove", [{ x: x + 3, y, id: 1 }]);
      await fingers("touchStart", [center, { x: x + 30, y, id: 2 }]);
      await fingers("touchMove", [{ x: x - 30, y, id: 1 }, { x: x + 60, y, id: 2 }]);
      await fingers("touchEnd", []);
    } else {
      await page.mouse.move(x, y);
      await page.mouse.wheel(0, -240);
    }
    await zoomReset.waitFor();
    await zoomReset.click();
    assert(!(await zoomReset.isVisible()));
    assert.deepEqual(await currentView(), eastView);
    if (touch) await page.touchscreen.tap(x, y);
    else await page.mouse.click(x, y);
    if (await page.isVisible("#observation-panel")) await page.click("#close-panel");
    if (width === 390 || width === 820) {
      await page.setViewportSize({ width: height, height: width });
      assert.deepEqual(await currentView(), eastView);
      await look("south", 180);
      await page.setViewportSize({ width, height });
      await look("east", 90);
    }
    if (width === 390) {
      await showPanel("#panel-place");
      await page.selectOption("#city", "naha");
      await showPanel("#panel-date");
      await page.fill("#local-time", "20:00");
      await page.click("#close-panel");
      assert.deepEqual(await currentView(), eastView);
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
    assert(await page.isVisible("#direction-controls"));
    await canvas.press("+");
    assert(await zoomReset.isVisible());
    await canvas.press("0");
    assert(!(await zoomReset.isVisible()));

    await look("east", 90);
    await canvas.press("ArrowRight");
    await page.waitForFunction(() => document.getElementById("view-bearing").textContent !== "90°");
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
    const beforeSelection = await currentView();
    await query.dispatchEvent("compositionstart");
    await query.fill("ミザール");
    await query.press("Enter");
    assert.deepEqual(await currentView(), beforeSelection);
    assert(await page.isVisible("#observation-panel"));
    await query.dispatchEvent("compositionend");
    await query.press("Enter");
    await page.waitForFunction(() => document.querySelector("#target-description").textContent.startsWith("ミザール"));

    for (const [name, kind] of [["月", "太陽・月"], ["木星", "惑星"]]) {
      await look("east", 90);
      await showPanel("#panel-explore");
      await query.fill(name);
      const rings = await page.evaluate(() => window.targetRings);
      await page.getByRole("button", { name: name + "（" + kind + "）", exact: true }).click();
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
        await look("east", 90);
        const previous = await page.evaluate(() => window.targetRings);
        await select(text);
        await page.waitForFunction(label => document.querySelector("#target-description").textContent.startsWith(label + "（代表方向）"), name);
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
      await look("east", 90);
      await showPanel("#panel-travel");
      await page.locator('[data-event="leonids-2001"]').click();
      await page.click("#travel-confirm:enabled");
      assert.match(await page.locator("#trip-caption").textContent(), /しし座流星嵐/);
      assert(await page.isVisible("#direction-controls"));
    }
    assert.deepEqual(await page.evaluate(() => window.sensorActivity), []);
    assert.deepEqual(sensorAssets, []);
    assert.deepEqual(outside, []);
    assert.deepEqual(errors, []);
    console.log("PASS", width, height, "manual orientation, zoom, search, local guidance, and no sensor activity");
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
