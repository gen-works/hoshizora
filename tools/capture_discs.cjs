"use strict";

// Run with a separate Playwright installation. All requests stay local.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { firefox } = require("playwright-core");
const { buildFixture, env } = require("./verify_netlify_preview.cjs");
const { buildPreview } = require("./build_netlify_preview.cjs");

function observeRendering() {
  const project = SolarSystem.discGeometry;
  SolarSystem.discGeometry = (body, camera) => {
    const disc = project(body, camera);
    const { x, y, z } = body.vector;
    const { depth } = SkyView.toCamera(x, y, z, camera);
    window.lastDisc = {
      key: body.key, w: camera.width, h: camera.height, diameter: 2 * disc.radius,
      factor: disc.radius * depth / (camera.focal * Math.tan(body.angularRadius)),
      degrees: body.angularRadius * 360 / Math.PI, illuminated: body.illuminated, altitude: body.altitude,
    };
    return disc;
  };

  const halos = new WeakSet();
  const addColorStop = CanvasGradient.prototype.addColorStop;
  CanvasGradient.prototype.addColorStop = function (offset, color) {
    if (offset === 0 && color.startsWith("rgba(108, 150, 198, ")) halos.add(this);
    return addColorStop.call(this, offset, color);
  };
  const fillRect = CanvasRenderingContext2D.prototype.fillRect;
  CanvasRenderingContext2D.prototype.fillRect = function (x, y, width, height) {
    if (halos.has(this.fillStyle)) {
      window.haloRect = { x, y, width, height };
      if (window.skipMoonHalo) return;
    }
    return fillRect.call(this, x, y, width, height);
  };
}

async function chooseDisc(page, option) {
  if (!(await page.isVisible("#observation-panel"))) await page.click("#toggle-panel");
  await page.click("#panel-review");
  await page.selectOption("#disc-case", option);
}

async function checkOrientation(page) {
  await chooseDisc(page, { label: "満月" });
  const instant = await page.locator("#clock-time").getAttribute("datetime");
  async function verify(width, height, immersive) {
    const viewport = page.viewportSize();
    if (viewport.width !== width || viewport.height !== height) await page.setViewportSize({ width, height });
    await page.waitForFunction(immersive => {
      const { width, height } = document.querySelector("#sky").getBoundingClientRect();
      const last = window.lastDisc;
      return last?.key === "Moon" && last.w === width && last.h === height &&
        Math.abs(last.factor - 3) < 1e-9 &&
        document.body.classList.contains("is-immersive") === immersive &&
        (!immersive || (width === innerWidth && height === innerHeight));
    }, immersive, { timeout: 5000 });
    assert.equal(await page.locator("#clock-time").getAttribute("datetime"), instant);
    assert(!(await page.isVisible("#observation-panel")));
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert(await page.evaluate(() => {
      const rect = document.querySelector("#toggle-immersive").getBoundingClientRect();
      return rect.left >= 0 && rect.right <= innerWidth && rect.height > 0;
    }));
  }
  // Firefox exits native fullscreen when Playwright resizes its viewport.
  await page.click("#toggle-immersive");
  await verify(390, 844, true);
  console.log("Native fullscreen:", await page.evaluate(() => Boolean(document.fullscreenElement)));
  await page.click("#toggle-immersive");
  await verify(390, 844, false);
  await page.evaluate(() => Object.defineProperty(document, "fullscreenEnabled", { value: false }));
  await verify(844, 390, false);
  await page.click("#toggle-immersive");
  await verify(844, 390, true);
  await verify(390, 844, true);
  await page.click("#toggle-immersive");
  await verify(390, 844, false);
  await verify(320, 568, false);
  await verify(820, 1180, false);
  await verify(1280, 850, false);
  await verify(390, 900, false);
  await page.selectOption("#speed", "120");
  await page.click("#toggle-play");
  await page.locator("#sky").press("ArrowUp");
  await page.waitForFunction(t => Date.parse(document.querySelector("#clock-time").dateTime) - Date.parse(t) >= 30000, instant);
  await page.click("#toggle-play");
  assert(Math.abs((await page.evaluate(() => window.lastDisc.factor)) - 3) < 1e-9);
  console.log("PASS: 3× through rotation, immersion, resizing, and panning at 120× playback.");
}

async function checkHalo(page, sample) {
  await page.evaluate(() => {
    const canvas = document.querySelector("#sky");
    window.withHalo = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height);
    window.skipMoonHalo = true;
  });
  await chooseDisc(page, sample.instant);
  const result = await page.evaluate(() => {
    const canvas = document.querySelector("#sky");
    const { width, height } = canvas;
    const { width: cssWidth, height: cssHeight } = canvas.getBoundingClientRect();
    const { x, y, width: haloWidth, height: haloHeight } = window.haloRect;
    const without = canvas.getContext("2d").getImageData(0, 0, width, height).data;
    const withHalo = window.withHalo.data;
    const rx = width / cssWidth, ry = height / cssHeight;
    const left = Math.floor(x * rx), right = Math.ceil((x + haloWidth) * rx);
    const top = Math.floor(y * ry), bottom = Math.ceil((y + haloHeight) * ry);
    let changed = 0, outside = 0, outsideDisc = 0;
    for (let i = 0; i < withHalo.length; i += 4) {
      if (withHalo[i] === without[i] && withHalo[i + 1] === without[i + 1] && withHalo[i + 2] === without[i + 2]) continue;
      changed++;
      const px = (i / 4) % width, py = Math.floor(i / 4 / width);
      if (px < left || px >= right || py < top || py >= bottom) outside++;
      if (Math.hypot((px - width / 2) / rx, (py - height / 2) / ry) > window.lastDisc.diameter / 2 + 1) outsideDisc++;
    }
    window.skipMoonHalo = false;
    delete window.withHalo;
    return { changed, outside, outsideDisc };
  });
  assert(result.changed > 0 && result.outsideDisc > 0, "Halo must extend beyond the disc");
  assert.equal(result.outside, 0, "Pixels outside the halo changed");
  return result;
}

async function capture(destination) {
  assert(destination, "Specify a new output directory outside the repository.");
  fs.mkdirSync(destination);
  const { root } = buildFixture();
  const errors = [], records = [];
  let browser;
  try {
    const dir = buildPreview(env, root);
    browser = await firefox.launch();
    for (const [width, height, dpr] of [[390, 844, 2], [820, 1180, 2], [1280, 850, 1]]) {
      const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: dpr, locale: "ja-JP" });
      page.on("pageerror", e => errors.push(String(e)));
      await page.route(/^https?:/, route => { errors.push(route.request().url()); return route.abort(); });
      await page.goto(pathToFileURL(path.join(dir, "index.html")).href);
      await page.evaluate(() => document.fonts.ready);
      assert(await page.isChecked("#show-poles"));
      assert.equal(await page.locator("[data-scale]").count(), 0);
      await page.evaluate(observeRendering);
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      const cases = await page.locator("#disc-case option[data-body]").evaluateAll(items =>
        items.map(o => ({ name: o.textContent, instant: o.value, key: o.dataset.body })));
      assert.equal(cases.length, 6);
      await page.click("#toggle-panel");
      await page.click("#panel-guide");
      for (const input of await page.locator("#guide-fields input").all()) await input.uncheck();
      for (const [index, sample] of cases.entries()) {
        await chooseDisc(page, sample.instant);
        const result = await page.evaluate(() => window.lastDisc);
        const instant = await page.locator("#clock-time").getAttribute("datetime");
        assert.equal(result.key, sample.key);
        assert.equal(Date.parse(instant), Date.parse(sample.instant));
        assert(result.altitude > 0);
        assert(Math.abs(result.factor - 3) < 1e-9);
        const file = width + "-" + index + ".png";
        await page.locator("#sky").screenshot({ path: path.join(destination, file), animations: "disabled" });
        const halo = sample.name === "満月" ? await checkHalo(page, sample) : undefined;
        records.push({ width, height, dpr, file, ...sample, ...result, halo });
      }
      if (width === 390) await checkOrientation(page);
      await page.close();
      console.log(width, "px:", cases.length, "captures");
    }
    assert.equal(records.length, 18);
    assert.equal(records.filter(record => record.halo).length, 3);
    assert.deepEqual(errors, []);
    fs.writeFileSync(path.join(destination, "captures.json"), JSON.stringify({ firefox: browser.version(), records }, null, 2));
    console.log("PASS:", records.length, "screenshots, localized halo, no network or page errors.");
  } finally {
    await browser?.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
}
capture(process.argv[2]).catch(error => { console.error(error); process.exitCode = 1; });
