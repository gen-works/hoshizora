"use strict";

// Run with a separate Playwright installation. All requests stay local.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { firefox } = require("playwright-core");
const { buildFixture, env } = require("./verify_netlify_preview.cjs");
const { buildPreview } = require("./build_netlify_preview.cjs");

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
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      const cases = await page.locator("#disc-case option[data-body]").evaluateAll(items =>
        items.map(o => ({ name: o.textContent, instant: o.value, key: o.dataset.body })));
      assert.equal(cases.length, 6);
      // Keep labels and lines out of phase comparisons.
      for (const input of await page.locator("#guide-fields input").all()) await input.uncheck();
      for (const [index, sample] of cases.entries()) {
        await page.selectOption("#disc-case", sample.instant);
        let before;
        for (const mode of ["legacy", "1", "3", "4"]) {
          await page.click('[data-scale="' + mode + '"]');
          const result = await page.evaluate(({ sample, mode }) => {
            const canvas = document.querySelector("#sky");
            const { width: w, height: h } = canvas.getBoundingClientRect();
            const { latitude, longitude } = Observation.locations.tokyo;
            const t = Date.parse(sample.instant);
            const body = SolarSystem.create()(t, NightSky.createObserver(latitude, longitude)).find(b => b.key === sample.key);
            const camera = SkyView.camera(NightSky.horizontalCoordinates(body.vector), w, h);
            const disc = SolarSystem.discGeometry(body, camera, mode === "legacy" ? mode : Number(mode));
            const { width, height } = canvas;
            const pixels = canvas.getContext("2d").getImageData(0, 0, width, height).data;
            const margin = Math.ceil(16 * width / w);
            let changes = 0, outside = 0;
            if (mode !== "legacy" && sample.key === "Moon") {
              for (let i = 0; i < pixels.length; i += 4) {
                if (pixels[i] === window.reference[i] && pixels[i+1] === window.reference[i+1] &&
                    pixels[i+2] === window.reference[i+2]) continue;
                changes++;
                if (Math.abs(i/4 % width - width/2) > margin ||
                    Math.abs(Math.floor(i/4 / width) - height/2) > margin) outside++;
              }
            } else window.reference = pixels;
            return { w, h, changes, outside, diameter: 2 * disc.radius, degrees: body.angularRadius * 360 / Math.PI,
              illuminated: body.illuminated, altitude: body.altitude, instant: document.querySelector("#clock-time").dateTime,
              active: document.querySelector('#disc-review [aria-pressed="true"]').dataset.scale,
              view: document.querySelector("#view-direction").textContent };
          }, { sample, mode });
          assert.equal(result.active, mode);
          assert.equal(Date.parse(result.instant), Date.parse(sample.instant));
          assert(result.altitude > 0);
          const framing = [result.w, result.h, result.view];
          if (before) assert.deepEqual(framing, before);
          before = framing;
          if (mode !== "legacy" && sample.key === "Moon") {
            assert(result.changes > 0);
            assert.equal(result.outside, 0, "Pixels outside the Moon changed");
          }
          const file = width + "-" + index + "-" + mode + ".png";
          await page.locator("#sky").screenshot({ path: path.join(destination, file), animations: "disabled" });
          records.push({ width, height, dpr, file, mode, ...sample, ...result });
        }
      }
      await page.close();
      console.log(width, "px: 24 captures");
    }
    assert.deepEqual(errors, []);
    fs.writeFileSync(path.join(destination, "captures.json"), JSON.stringify({ firefox: browser.version(), records }, null, 2));
    console.log("PASS: 72 screenshots, fixed framing and time, invariant lunar background, no network or page errors.");
  } finally {
    await browser?.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
}
capture(process.argv[2]).catch(error => { console.error(error); process.exitCode = 1; });
