"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { webkit, firefox } = require("playwright-core");

const devices = [
  ["pc", 1280, 850], ["ipad-portrait", 820, 1180], ["ipad-landscape", 1180, 820],
  ["phone-portrait", 390, 844], ["phone-landscape", 844, 390],
];

(async () => {
  const output = process.argv[2];
  if (!output) throw Error("Pass a screenshot output directory.");
  fs.mkdirSync(output, { recursive: true });
  const browserType = process.env.HOSHIZORA_BROWSER === "webkit" ? webkit : firefox;
  const browser = await browserType.launch();
  try {
    const measurements = [];
    for (const [device, width, height] of devices) {
      const context = await browser.newContext({ viewport: { width, height }, locale: "ja-JP", hasTouch: device !== "pc" });
      try {
        const page = await context.newPage();
        const errors = [];
        page.on("pageerror", error => errors.push(error.message));
        await page.route(/^https?:/, route => route.abort());
        await page.addInitScript(openedAt => {
          Object.defineProperty(performance, "timeOrigin", { value: openedAt });
          Date.now = () => openedAt;
        }, Date.parse("2026-12-20T11:55:00Z"));
        await page.goto(pathToFileURL(path.join(__dirname, "../docs/index.html")).href);
        await page.locator("#toggle-play:enabled").waitFor();
        await page.evaluate(() => document.fonts.ready);
        assert(!(await page.isVisible("#observation-panel")));
        assert.match(await page.locator("#clock-date").textContent(), /2026年12月20日/);
        const shoot = name => page.screenshot({ path: path.join(output, device + "-" + name + ".png") });
        await shoot("initial");
        await page.click("#toggle-play");
        await page.click("#panel-date");
        await page.locator("#day-time").evaluate(slider => {
          slider.value = String(17 * 60 + 25);
          slider.dispatchEvent(new Event("input"));
          slider.dispatchEvent(new Event("change"));
        });
        await page.waitForFunction(() => document.querySelector("#clock-minutes").textContent === "17:25");
        assert(await page.isVisible("#time-band"));
        await shoot("date");
        const measure = async name => {
          const panel = await page.locator("#observation-panel").boundingBox();
          measurements.push({ device, name, ...panel,
            viewportCovered: +(100 * panel.width * panel.height / (width * height)).toFixed(1) });
        };
        await measure("date");
        await page.click("#tonight-sky");
        await page.click("#panel-guide");
        await page.uncheck("#show-lines");
        await shoot("guide");
        await measure("guide");
        assert.deepEqual(errors, []);
      } finally {
        await context.close();
      }
    }
    console.log(JSON.stringify({ browser: browserType.name(), measurements }, null, 2));
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
