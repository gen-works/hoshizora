"use strict";

const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { firefox } = require("playwright-core");

async function verify(page, width, height, side) {
  await page.setViewportSize({ width, height });
  const state = await page.evaluate(() => {
    const rect = id => document.getElementById(id).getBoundingClientRect().toJSON();
    return { canvas: rect("sky"), panel: rect("observation-panel"), bar: rect("command-deck"),
      controls: document.querySelector(".controls").getBoundingClientRect().toJSON(),
      toggle: rect("panel-date"), play: rect("toggle-play"), scroll: document.documentElement.scrollWidth };
  });
  assert.equal(state.canvas.width, width);
  assert.equal(state.canvas.height, height);
  assert(state.scroll <= width);
  assert(state.toggle.width > 0 && state.toggle.height >= 44 && state.play.height >= 44);
  assert(state.panel.top < state.controls.top && state.panel.bottom <= state.controls.top);
  if (!side) assert(state.panel.height <= height * .4);
  if (side) assert(Math.abs(state.panel.right - state.bar.right) <= 1);
  else assert(Math.abs((state.panel.left + state.panel.right) / 2 - width / 2) <= 1);
  console.log(width + "×" + height, side ? "side panel" : "bottom sheet");
}

(async () => {
  const browser = await firefox.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const errors = [], requests = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.route(/^https?:/, route => { requests.push(route.request().url()); return route.abort(); });
    await page.goto(pathToFileURL(path.join(__dirname, "../docs/index.html")).href);
    await page.locator("#panel-date:enabled").waitFor();
    assert(!(await page.isVisible("#observation-panel")));
    assert.equal(await page.locator("#toggle-immersive").count(), 0);
    await page.locator("#panel-guide").press("Enter");
    assert(await page.isVisible("#guide-fields"));
    assert(!(await page.isVisible("#date-controls")));
    assert.equal(await page.evaluate(() => document.activeElement.id), "close-panel");
    await page.click("#close-panel");
    assert.equal(await page.evaluate(() => document.activeElement.id), "panel-guide");
    await page.click("#panel-date");
    await page.click("#close-panel");
    await page.click("#toggle-play");
    const heading = await page.locator("#view-bearing").textContent();
    const before = await page.locator("#clock-time").getAttribute("datetime");
    await page.mouse.click(195, 245);
    assert(await page.isVisible("#observation-panel"));
    assert.equal(await page.locator("#clock-time").getAttribute("datetime"), before);
    assert.equal(await page.locator("#view-bearing").textContent(), heading);
    await page.keyboard.press("Escape");
    assert(!(await page.isVisible("#observation-panel")));
    await page.mouse.move(195, 245);
    await page.mouse.down();
    await page.mouse.move(124, 264, { steps: 5 });
    await page.mouse.up();
    assert(!(await page.isVisible("#observation-panel")));
    await page.waitForFunction(previous => document.querySelector("#view-bearing").textContent !== previous, heading);
    await page.locator("#sky").press("Enter");
    await page.waitForSelector("#day-time");
    await page.evaluate(() => {
      const sheet = document.styleSheets[document.styleSheets.length - 1];
      sheet.insertRule(".sky-app .layout { --top: 40px; --right: 25px; --bottom-safe: 30px; --left: 25px; }",
        sheet.cssRules.length);
    });
    for (const [w, h, side] of [[1280, 850, true], [820, 1180, false], [1180, 820, true],
      [768, 1024, false], [390, 844, false], [390, 675, false], [568, 320, true]]) {
      await verify(page, w, h, side);
    }
    assert((await page.locator("#command-deck").boundingBox()).y > 0);
    const play = await page.locator("#toggle-play").boundingBox();
    assert(play.y + play.height <= 320 - 30);
    const direction = await page.locator("#view-bearing").textContent();
    await page.locator(".observation-panel-content").hover();
    await page.mouse.wheel(0, 125);
    await page.waitForFunction(() => document.querySelector(".observation-panel-content").scrollTop > 0);
    assert.equal(await page.locator("#view-bearing").textContent(), direction);
    assert(await page.isVisible("#observation-panel"));
    await page.setViewportSize({ width: 390, height: 844 });
    await page.click("#panel-place");
    await page.selectOption("#region", "north_america");
    await page.selectOption("#city", "new_york");
    await page.click("#panel-date");
    await page.locator("#local-time").focus();
    await page.evaluate(() => {
      Object.defineProperty(visualViewport, "height", { configurable: true, value: 500 });
      visualViewport.dispatchEvent(new Event("resize"));
    });
    await page.waitForFunction(() => document.querySelector("#observation-panel").classList.contains("keyboard-open"));
    const composing = await page.locator("#observation-panel").boundingBox();
    assert(composing.y >= 0 && composing.y + composing.height <= 500, JSON.stringify(composing));
    await page.evaluate(() => {
      delete visualViewport.height;
      visualViewport.dispatchEvent(new Event("resize"));
    });
    await page.fill("#date", "2025-03-09");
    await page.waitForFunction(() => document.querySelector("#day-time").max === "1379");
    await page.fill("#date", "2025-11-02");
    await page.waitForFunction(() => document.querySelector("#day-time").max === "1499");
    const changed = await page.evaluate(() => {
      const slider = document.querySelector("#day-time");
      // The two occurrences of 01:30 on the fall DST transition are an hour apart.
      const seek = value => {
        slider.value = String(value);
        slider.dispatchEvent(new Event("input"));
        slider.dispatchEvent(new Event("change"));
        return [document.querySelector("#clock-time").dateTime, slider.getAttribute("aria-valuetext")];
      };
      return [seek(90), seek(150)];
    });
    assert.equal(Date.parse(changed[1][0]) - Date.parse(changed[0][0]), 3600000);
    assert(changed.every(([, text]) => text.startsWith("01:30")));
    assert.notEqual(changed[0][1], changed[1][1]);
    await page.click("#panel-info");
    assert(await page.locator("#site-controls a[href='about/index.html']").isVisible());
    assert(await page.locator("#site-controls a[href='privacy.html']").isVisible());
    await page.click("#toggle-play");
    const ticking = await page.locator("#clock-time").getAttribute("datetime");
    await page.click("#panel-date");
    await page.waitForFunction(t => Date.parse(document.querySelector("#clock-time").dateTime) > Date.parse(t), ticking);
    assert.equal(await page.locator("#play-label").textContent(), "一時停止");
    assert.deepEqual(requests, []);
    assert.deepEqual(errors, []);
    console.log("PASS: viewport, touch targets, simulated safe areas, rotate/resize, tap versus drag, keyboard, DST time slider and playback.");
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
