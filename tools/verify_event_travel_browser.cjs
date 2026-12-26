"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { firefox } = require("playwright-core");
const screens = [
  ["pc", 1280, 850], ["ipad-portrait", 820, 1180], ["ipad-landscape", 1180, 820],
  ["phone-portrait", 390, 844], ["phone-landscape", 844, 390],
];
const localURL = process.env.HOSHIZORA_TEST_URL;
const root = localURL ?? pathToFileURL(path.join(__dirname, "../docs/index.html")).href;
const origin = localURL && new URL(localURL).origin;
if (origin && !/^http:\/\/127\.0\.0\.1:\d+$/.test(origin)) throw Error("Expected a loopback test server.");
const output = process.argv[2];
const onlyScreen = process.argv[3];
if (onlyScreen && !screens.some(([name]) => name === onlyScreen)) throw Error("Unknown viewport.");
if (output) fs.mkdirSync(output, { recursive: true });

async function setup(browser, width, height) {
  const page = await browser.newPage({ viewport: { width, height }, hasTouch: width === 390 || width === 844 });
  const errors = [], requests = [], photos = [];
  page.on("request", request => {
    if (/\/assets\/(?:comet|meteor)-photos\//.test(new URL(request.url()).pathname)) photos.push(request.url());
  });
  page.on("pageerror", error => errors.push(error.message));
  await page.route(/^https?:/, route => {
    if (new URL(route.request().url()).origin === origin) return route.continue();
    requests.push(route.request().url());
    return route.abort();
  });
  await page.addInitScript(openedAt => {
    Object.defineProperty(performance, "timeOrigin", { value: openedAt });
    Date.now = () => openedAt;
  }, Date.parse("2026-12-20T11:55:00Z"));
  await page.goto(root);
  await page.locator("#toggle-play:enabled").waitFor();
  await page.evaluate(() => document.fonts.ready);
  await page.selectOption("#speed", "30");
  await page.click("#toggle-play");
  return { page, errors, requests, photos };
}

async function enterEvent(page, id) {
  if (!(await page.isVisible("#travel-list"))) await page.click("#panel-travel");
  await page.locator(`[data-event="${id}"]`).click();
}

async function verifyPhoto(page, kind = "comet") {
  const figure = page.locator("#travel-detail .travel-photo");
  await figure.locator(".travel-photo-open img").scrollIntoViewIfNeeded();
  await page.waitForFunction(() => document.querySelector("#travel-detail figure img")?.naturalWidth > 0);
  assert.match(await figure.textContent(), /肉眼.*鑑賞用/);
  assert.match(await figure.locator(".travel-photo-open img").getAttribute("src"), new RegExp(`^assets/${kind}-photos/[a-z0-9-]+\\.webp$`));
}

async function verifyZoom(page, label, width, keyboard, capture) {
  const enlarge = page.getByRole("button", { name: "観測写真を拡大する" });
  if (width === 390 || width === 844) await enlarge.tap();
  else await enlarge.click();
  const dialog = page.getByRole("dialog", { name: label });
  await dialog.waitFor();
  const expanded = await dialog.locator("img").evaluate(image => {
    const bounds = image.getBoundingClientRect();
    return {
      aspect: bounds.width / bounds.height,
      originalAspect: image.naturalWidth / image.naturalHeight,
      width: bounds.width,
      filled: image.complete && image.naturalWidth > 0,
    };
  });
  assert(expanded.filled && expanded.width > 100);
  assert(Math.abs(expanded.aspect - expanded.originalAspect) < 0.01);
  await capture?.();
  if (keyboard) await page.keyboard.press("Escape");
  else await dialog.getByRole("button", { name: "写真を閉じる" }).click();
  await dialog.waitFor({ state: "hidden" });
  await page.waitForFunction(() => document.activeElement?.classList.contains("travel-photo-open"));
}

async function pick(page, capture) {
  const confirm = page.locator("#travel-confirm");
  const chooser = page.locator(".travel-location-menu");
  await page.locator("#travel-confirm:enabled").waitFor();
  assert.match(await page.locator(".travel-destination").textContent(), /おすすめ観測地点.*現地.*UTC/);
  assert.equal(await chooser.getAttribute("open"), null);
  if (capture) {
    await capture("detail");
    const before = await page.locator("#city").inputValue();
    const destination = await page.locator(".travel-destination").textContent();
    await chooser.locator("summary").click();
    const radios = chooser.getByRole("radio");
    const selected = chooser.locator("input:checked");
    assert((await radios.count()) <= 4);
    assert.equal(await selected.count(), 1);
    const initialIndex = await selected.evaluate(el => [...el.closest("ul").querySelectorAll("input")].indexOf(el));
    const unselected = chooser.locator("input:not(:checked)").first();
    await unselected.check();
    assert.match(await page.locator(".travel-destination").textContent(), /選択した観測地点/);
    assert.equal(await page.locator("#city").inputValue(), before);
    await capture("conditions");
    await radios.nth(initialIndex).check();
    assert.equal(await page.locator(".travel-destination").textContent(), destination);
    await chooser.locator("summary").click();
  }
  await confirm.click();
  assert(!(await page.isVisible("#observation-panel")));
  assert.equal(await page.locator("#speed").inputValue(), "30");
}

(async () => {
  const browser = await firefox.launch();
  try {
    for (const [name, width, height] of screens) {
      if (onlyScreen && name !== onlyScreen) continue;
      const { page, errors, requests, photos } = await setup(browser, width, height);
      const capture = state => output && page.screenshot({ path: path.join(output, name + "-" + state + ".png") });
      await page.click("#panel-travel");
      assert.equal(await page.locator("#settings-title").textContent(), "時間を旅する");
      assert.equal(await page.locator("#travel-events li").count(), 10);
      const panel = await page.locator("#observation-panel").boundingBox();
      if (width < height) assert(panel.height >= height * 0.60 && panel.height <= height * 0.75);
      else assert(panel.width >= 360 && panel.width <= 420);
      await capture("list");
      assert.deepEqual(photos, []);
      await enterEvent(page, "leonids-2001");
      assert.match(await page.locator("#travel-detail").textContent(), /1,000個超/);
      await verifyPhoto(page, "meteor");
      assert.match(await page.locator(".travel-photo > figcaption").textContent(), /2001年11月19日.*Alpsdake.*CC BY-SA 3.0.*10秒露光/);
      await verifyZoom(page, "流星の観測写真", width, name === "pc");
      if (origin) assert.equal(photos.length, 1);
      assert.equal(await page.locator(".travel-notes").getAttribute("open"), null);
      await pick(page, output ? capture : undefined);
      assert(await page.locator("#show-radiants").isChecked());
      assert.equal(await page.locator("#play-label").textContent(), "一時停止");
      assert.match(await page.locator("#trip-caption").textContent(), /2001年/);
      await page.click("#toggle-play");
      await capture("arrival");
      if (origin) assert.equal(photos.length, 1);
      await enterEvent(page, "hale-bopp-1997");
      await verifyPhoto(page);
      if (origin) {
        assert.equal(photos.length, 2);
        const photoMs = await page.evaluate(() => {
          const url = document.querySelector("#travel-detail figure img").currentSrc;
          return performance.getEntriesByName(url).at(-1)?.duration;
        });
        assert(Number.isFinite(photoMs));
        console.log(name, "single image transfer:", photoMs.toFixed(1), "ms (loopback)");
      }
      await capture("comet-photo");
      await verifyZoom(page, "彗星の観測写真", width, name === "pc", () => capture("comet-zoom"));
      if (origin) assert.equal(photos.length, 2);
      const confirm = page.locator("#travel-confirm:enabled");
      await confirm.scrollIntoViewIfNeeded();
      const button = await confirm.boundingBox();
      assert(button.y >= panel.y && button.y + button.height <= panel.y + panel.height);
      await capture("comet-action");
      await pick(page);
      assert.deepEqual(requests, []);
      assert.deepEqual(errors, []);
      console.log("PASS:", name, "listing, detail, explicit observer choice and meteor arrival");
      await page.close();
    }
    if (onlyScreen) return;
    const { page, errors, requests } = await setup(browser, 1280, 850);
    await page.click("#panel-travel");
    await enterEvent(page, "ikeya-seki-1965");
    assert.match(await page.locator("#travel-detail").textContent(), /光度資料が揃わない/);
    assert.equal(await page.locator("#travel-confirm").count(), 0);
    await verifyPhoto(page);
    await page.getByRole("button", { name: "‹ 一覧へ" }).click();
    await enterEvent(page, "halley-2061");
    assert.match(await page.locator("#travel-detail h3").textContent(), /予測/);
    assert.match(await page.locator("#travel-detail .travel-photo > figcaption").textContent(), /1986年.*2061年/);
    await pick(page);
    assert.equal(await page.locator("#play-label").textContent(), "再生");
    assert.match(await page.locator("#trip-caption").textContent(), /2061年/);

    await page.click("#panel-travel");
    await page.getByRole("button", { name: "彗星", exact: true }).click();
    await page.click("#travel-annual");
    assert(await page.getByRole("button", { name: "彗星", exact: true }).isDisabled());
    assert.equal(await page.locator("#travel-events li").count(), 11);
    const yearField = page.locator("#travel-year");
    const currentInstant = () => page.locator("#clock-time").getAttribute("datetime");
    assert.equal(await yearField.inputValue(), "2061");
    const beforeYearEdit = await currentInstant();
    await yearField.fill("1977");
    await yearField.press("Tab");
    await page.click("#close-panel");
    await page.click("#panel-travel");
    assert.equal(await yearField.inputValue(), "1977");
    assert.equal(await currentInstant(), beforeYearEdit);
    for (const year of ["1900", "2100"]) {
      await page.click("#panel-date");
      await page.locator("#date").fill(year + "-01-02");
      await page.locator("#date").press("Tab");
      await page.click("#panel-travel");
      assert.equal(await yearField.inputValue(), year);
      assert.match(await page.locator('#travel-events [data-event="qua"] time').textContent(), new RegExp(year));
    }
    await page.click("#panel-date");
    await page.locator("#date").fill("1900-12-31");
    await page.locator("#local-time").fill("23:59");
    await page.locator("#local-time").press("Tab");
    await page.click("#panel-travel");
    assert.equal(await yearField.inputValue(), "1900");
    await page.selectOption("#speed", "120");
    await page.click("#toggle-play");
    await page.waitForFunction(() => document.getElementById("travel-year").value === "1901");
    await page.click("#toggle-play");
    await page.selectOption("#speed", "30");
    for (const year of ["1900", "2100", "1899", "2001"]) {
      await page.fill("#travel-year", year);
      await page.locator("#travel-year").press("Tab");
      assert.equal(await page.locator("#travel-year").getAttribute("aria-invalid"), String(year === "1899"));
      if (year !== "1899") assert.match(await page.locator('#travel-events [data-event="qua"] time').textContent(), new RegExp(year));
    }
    await page.locator("#travel-events [data-event='gem']").scrollIntoViewIfNeeded();
    const scroll = () => page.locator(".observation-panel-content").evaluate(element => element.scrollTop);
    const previous = await scroll();
    assert(previous > 0);
    await page.click("#travel-events [data-event='gem']");
    await page.getByRole("button", { name: "‹ 一覧へ" }).click();
    assert(Math.abs(await scroll() - previous) < 20);
    assert.equal(await page.locator("#travel-year").inputValue(), "2001");

    const ids = await page.evaluate(() => AstronomyEventCatalog.events.filter(e => !e.hold).map(e => [e.eventId, e.kind, e.phenomenon]));
    for (const [id, kind, phenomenon] of ids) {
      if (!(await page.isVisible("#travel-list"))) await page.click("#panel-travel");
      await page.click("#travel-" + kind);
      await enterEvent(page, id);
      if (phenomenon === "comet") await verifyPhoto(page);
      else {
        const guide = await page.locator(".travel-meteor-guide").textContent();
        assert.match(guide, /1時間あたり.*個.*(?:ZHR|HR).*km\/s/);
        assert.match(guide, /120倍速で実時間1分あたり平均約.*年・地点/);
      }
      await pick(page);
      assert.equal(await page.locator("#play-label").textContent(), phenomenon === "meteor" ? "一時停止" : "再生");
      assert(await page.isVisible("#trip-caption"), id);
    }
    assert.deepEqual(requests, []);
    assert.deepEqual(errors, []);
    console.log("PASS: all 20 UI arrivals, year boundaries, return scroll, held comet and prediction.");
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
