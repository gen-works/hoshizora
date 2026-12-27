"use strict";

// Optional real-browser check. Intercept every browser request; never contact GA or GitHub.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { chromium, firefox } = require("playwright-core");
const { buildPreview } = require("./build_netlify_preview.cjs");
const { buildFixture, env: previewEnv } = require("./verify_netlify_preview.cjs");
const useFirefox = process.env.HOSHIZORA_BROWSER === "firefox";

const production = "https://gen-works.github.io/hoshizora/";
const development = "http://localhost:8000/hoshizora/";
const collector = "https://www.google-analytics.com/g/collect";
const docs = path.join(__dirname, "../docs");
const testReferrer = "https://example.invalid:8443/private/source?token=not-for-analytics#secret";
const safeOrigin = "https://example.invalid:8443";
const fakeTagFor = (measurement) => `
(() => {
  const id = "${measurement}";
  const layer = window.dataLayer;
  let options = {};
  let granted = false;
  function send(name, fields = {}) {
    const safe = { ...options, ...fields };
    const query = new URLSearchParams({ en: name, tid: id, dl: safe.page_location ?? location.href,
      dt: safe.page_title ?? document.title });
    const referrer = safe.page_referrer ?? document.referrer;
    if (referrer) query.set("dr", referrer);
    for (const field of ["campaign_source", "campaign_medium", "campaign_name"]) {
      if (safe[field]) query.set(field, safe[field]);
    }
    // Model an automatic event reading both URL APIs directly.
    query.set("actual", location.href);
    query.set("navigation", performance.getEntriesByType("navigation")[0].name);
    fetch("${collector}?" + query).catch(() => {});
  }
  function handle([command, name, params]) {
    if (command === "set") options = { ...options, ...name };
    if (command === "consent") {
      granted = params.analytics_storage === "granted";
      if (params.ad_storage !== "denied" || params.ad_user_data !== "denied" ||
          params.ad_personalization !== "denied") throw new Error("Ad consent was enabled");
    }
    if (!granted || window["ga-disable-" + id]) return;
    if (command === "config") {
      if (name !== id) throw new Error("Wrong measurement configuration");
      options = { ...options, ...params };
      for (const name of ["_ga", "_ga_" + id.slice(2)]) {
        document.cookie = options.cookie_prefix + name + "=fixture; Path=" + options.cookie_path + "; Secure";
      }
      if (options.send_page_view !== true) throw new Error("Expected one configured page view");
      send("page_view", options);
      // Exercise the DOM default that an automatically collected event can use.
      send("user_engagement", { page_referrer: document.referrer });
    }
    if (command === "event") {
      if (params.send_to !== id) throw new Error("Wrong measurement destination");
      send(name, params);
    }
  }
  for (const entry of layer) handle(entry);
  layer.push = (...entries) => {
    entries.forEach(handle);
    return Array.prototype.push.apply(layer, entries);
  };
})();
`;

async function test(browser, viewport, mobile, query, campaign = {}, preview) {
  const live = preview ? previewEnv.DEPLOY_PRIME_URL + "/" : production;
  const measurement = preview ? "G-HBPGF5HYFC" : "G-MS0MQBBWB9";
  const cookiePrefix = preview ? "hoshizora_preview" : "hoshizora";
  const tagURL = `https://www.googletagmanager.com/gtag/js?id=${measurement}`;
  const origins = new Map();
  const previewHeaders = preview ? Object.fromEntries(
    fs.readFileSync(path.join(preview, "_headers"), "utf8").split("\n").slice(1).filter(Boolean)
      .map((line) => line.trim().split(/: (.*)/, 2)),
  ) : undefined;
  const inactiveAliases = preview ? [
    previewEnv.URL, previewEnv.DEPLOY_URL,
    "https://deploy-preview-43--hoshizora-fixture.netlify.app",
    "https://deploy-preview-42--other-site.netlify.app",
    previewEnv.DEPLOY_PRIME_URL.replace("https:", "http:"),
  ] : [];
  for (const [entry, root] of [[live, preview || docs], [development, docs],
    ...inactiveAliases.map((entry) => [entry, preview])]) {
    const url = new URL(entry);
    origins.set(url.origin, { base: url.pathname, root });
  }

  const decorated = live + "?" + query;
  const context = await browser.newContext({
    viewport, hasTouch: mobile, serviceWorkers: "block", ...(useFirefox ? {} : { isMobile: mobile }),
  });
  const messages = [];
  await context.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.href === tagURL) {
      messages.push({ kind: "tag", headers: route.request().headers() });
      return route.fulfill({ contentType: "application/javascript", body: fakeTagFor(measurement) });
    }
    if (url.origin + url.pathname === collector) {
      messages.push({ kind: "hit", ...Object.fromEntries(url.searchParams) });
      return route.fulfill({ status: 204, headers: { "access-control-allow-origin": "*" } });
    }
    const server = origins.get(url.origin);
    if (server && url.pathname === "/favicon.ico") return route.fulfill({ status: 204 });
    if (!server || !url.pathname.startsWith(server.base)) {
      messages.push({ kind: "unexpected", url: url.href });
      return route.abort();
    }
    const suffix = url.pathname.slice(server.base.length);
    const relative = suffix.endsWith("/") || !suffix ? suffix + "index.html" : suffix;
    const file = path.resolve(server.root, relative);
    if (!file.startsWith(server.root + path.sep) || !fs.existsSync(file)) return route.fulfill({ status: 404 });
    const contentType = relative.endsWith(".png") ? "image/png" :
      relative.endsWith(".svg") ? "image/svg+xml" : undefined;
    return route.fulfill({ path: file, contentType, headers: server.root === preview ? previewHeaders : undefined });
  });
  try {
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const hit = (name) => page.waitForResponse((response) => {
      const url = new URL(response.url());
      return url.origin + url.pathname === collector && url.searchParams.get("en") === name;
    });
    const openTab = async name => {
      const button = page.locator("#panel-" + name);
      if (await button.getAttribute("aria-expanded") !== "true") await button.click();
    };
    const selectPreset = async (selector, label) => {
      await openTab("review");
      await page.selectOption(selector, { label });
    };
    const load = async (url, referrer) => {
      const response = url === page.url()
        ? await page.reload({ waitUntil: "load" })
        : await page.goto(url, { referer: referrer, waitUntil: "load" });
      await page.locator("#toggle-play:enabled").waitFor({ state: "attached" });
      if (origins.get(new URL(url).origin)?.root === preview && preview) {
        assert.match(await response.headerValue("x-robots-tag"), /noindex/);
      }
    };
    await page.addInitScript((raw) => {
      if (location.search) Object.defineProperty(document, "referrer", { value: raw, configurable: true });
    }, testReferrer);
    await load(decorated);
    assert.equal(await page.evaluate(() => document.referrer), testReferrer);
    const panel = page.locator("#analytics-consent");
    assert(await panel.isVisible());
    if (preview) {
      assert.match(await page.locator(".development-preview").textContent(), /開発プレビュー.*PR #42/);
      assert.match(await page.locator('meta[name="robots"]').getAttribute("content"), /noindex/);
    } else {
      assert.equal(await page.locator('meta[name="robots"]').count(), 0);
    }
    assert.deepEqual(messages, []);
    const csp = await page.evaluate(async () => {
      const denied = [];
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("Missing CSP violation events")), 3000);
        document.addEventListener("securitypolicyviolation", (event) => {
          denied.push(event.effectiveDirective);
          if (denied.includes("script-src-elem") && denied.includes("connect-src")) {
            clearTimeout(timer);
            resolve();
          }
        });
        const resource = document.createElement("script");
        resource.src = "https://csp-probe.invalid/script.js";
        document.head.append(resource);
        fetch("https://csp-probe.invalid/connection").catch(() => {});
      });
      return denied;
    });
    assert(csp.includes("script-src-elem") && csp.includes("connect-src"));
    assert.deepEqual(messages, []);
    const agree = page.locator("#analytics-accept");
    const reject = page.locator("#analytics-reject");
    const [acceptRect, rejectRect] = await Promise.all([agree.boundingBox(), reject.boundingBox()]);
    assert(Math.abs(acceptRect.width - rejectRect.width) <= 1 &&
      Math.abs(acceptRect.height - rejectRect.height) <= 1, JSON.stringify({ viewport, acceptRect, rejectRect }));
    assert(acceptRect.x >= 0 && rejectRect.x + rejectRect.width <= viewport.width);

    await openTab("travel");
    await page.keyboard.press("Escape");
    assert(!(await page.isVisible("#observation-panel")));
    assert.deepEqual(messages, []);
    await reject.click();
    await load(decorated);
    assert(!(await panel.isVisible()));
    assert.deepEqual(messages, []);
    await openTab("info");
    await page.locator("#analytics-settings").click();
    await Promise.all([hit("page_view"), hit("user_engagement"), agree.click()]);
    assert.equal(page.url(), live);
    assert.equal(await page.evaluate(() => document.referrer), safeOrigin);
    assert.equal(await page.evaluate(() => sessionStorage.length), 0);
    if (preview) {
      await selectPreset("#disc-case", "三日月");
      await selectPreset("#disc-case", "満月");
    }
    await Promise.all([hit("speed_change"), page.locator("#speed").selectOption("120")]);
    await page.locator("#speed").selectOption("120");
    await openTab("date");
    await Promise.all([hit("date_change"), page.locator("#date").fill("2030-03-20")]);
    await Promise.all([hit("time_change"), page.locator("#local-time").fill("07:35")]);
    const beforeSlider = messages.length;
    const slider = page.locator("#day-time");
    await slider.evaluate(input => {
      for (const value of [480, 500]) {
        input.value = String(value);
        input.dispatchEvent(new Event("input"));
      }
    });
    await page.waitForFunction(() => document.querySelector("#clock-minutes").textContent === "08:20");
    assert.equal(messages.length, beforeSlider);
    await Promise.all([hit("time_change"), slider.dispatchEvent("change")]);
    await openTab("place");
    await Promise.all([hit("location_change"), page.locator("#region").selectOption("europe")]);
    assert.equal(await page.locator("#city").inputValue(), "london");
    assert.equal(await page.locator("#city option").count(), 3);
    await page.locator("#region").selectOption("europe");
    await Promise.all([hit("direction_change"), page.locator("#look-north").click()]);
    await openTab("guide");
    await Promise.all([hit("guide_toggle"), page.locator("#show-lines").uncheck()]);
    await openTab("date");
    await Promise.all([hit("now_sky_select"), page.locator("#now-sky").click()]);
    await Promise.all([hit("tonight_sky_select"), page.locator("#tonight-sky").click()]);

    assert(await page.locator("#clock-seconds").isVisible());
    await page.click("#close-panel");
    assert.equal(await page.locator("#toggle-immersive").count(), 0);
    assert(await page.locator("#clock-seconds").isVisible());
    const [canvas, deck, play] = await Promise.all(
      ["#sky", "#command-deck", "#toggle-play"].map(selector => page.locator(selector).boundingBox()),
    );
    assert.equal(canvas.height, viewport.height);
    assert(deck.height <= 55 && play.height >= 44);
    await page.locator("#toggle-play").click();
    await checkIcons(page);
    await Promise.all([hit("astronomy_event_list_open"), openTab("travel")]);
    await page.locator('[data-event="leonids-2001"]').click();
    const guideHits = () => messages.filter(({ en }) => en === "guide_toggle").length;
    const beforeJourney = guideHits();
    await Promise.all([hit("astronomy_event_select"), page.click("#travel-confirm")]);
    assert(await page.locator("#show-radiants").isChecked());
    assert.equal(guideHits(), beforeJourney);
    await openTab("guide");
    await Promise.all([hit("guide_toggle"), page.locator("#show-radiants").uncheck()]);
    await page.locator("#close-panel").click();

    if (preview) {
      await page.evaluate(() => {
        window.meteorLines = 0;
        window.radiantLabel = null;
        const fillText = CanvasRenderingContext2D.prototype.fillText;
        CanvasRenderingContext2D.prototype.fillText = function (label, ...args) {
          if (this.canvas.id === "sky" && label === "しし座流星群") window.radiantLabel = this.font;
          return fillText.call(this, label, ...args);
        };
        const gradient = CanvasRenderingContext2D.prototype.createLinearGradient;
        CanvasRenderingContext2D.prototype.createLinearGradient = function (...args) {
          if (this.canvas.id === "sky") window.meteorLines++;
          return gradient.apply(this, args);
        };
      });
      await selectPreset("#meteor-case", "通常年のしし座（2026年）");
      assert.doesNotMatch(await page.locator("#meteor-status").textContent(), /流星嵐/);
      await selectPreset("#meteor-case", "2001年のしし座流星嵐");
      assert.match(await page.locator("#meteor-status").textContent(), /2001年しし座流星嵐.*極大付近/);
      assert.equal(await page.locator("#speed").inputValue(), "120");
      assert(!(await page.isChecked("#show-radiants")));
      assert.notEqual(await page.locator("#meteor-review-status").getAttribute("hidden"), null);
      await selectPreset("#meteor-case", "2001年の流星嵐（極大時刻を固定）");
      assert.equal(await page.locator("#meteor-review-status").getAttribute("hidden"), null);
      const peakClock = "2001-11-18T18:25:00.000Z";
      await page.evaluate(() => {
        window.meteorLines = 0;
        document.querySelector("#show-radiants").checked = true;
      });
      await page.waitForFunction(() => window.meteorLines > 0 && window.radiantLabel, null, { timeout: 15000 });
      assert.match(await page.evaluate(() => window.radiantLabel), /12px/);
      assert.equal(await page.locator("#clock-time").getAttribute("datetime"), peakClock);
      await page.locator("#toggle-play").click();
      const pausedLines = await page.evaluate(() => window.meteorLines);
      await page.locator("#sky").press("ArrowUp");
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      assert.equal(await page.evaluate(() => window.meteorLines), pausedLines);
      await page.locator("#toggle-play").click();
      await page.waitForFunction(count => window.meteorLines > count, pausedLines, { timeout: 15000 });
      assert.equal(await page.locator("#clock-time").getAttribute("datetime"), peakClock);
      await selectPreset("#meteor-case", "2001年のしし座流星嵐");
      assert.notEqual(await page.locator("#meteor-review-status").getAttribute("hidden"), null);
      await page.waitForFunction(peak => document.querySelector("#clock-time").dateTime !== peak, peakClock);
      await page.locator("#toggle-play").click();
      await page.evaluate(() => {
        window.cometLabel = null;
        const text = CanvasRenderingContext2D.prototype.fillText;
        CanvasRenderingContext2D.prototype.fillText = function (label, ...args) {
          if (this.canvas.id === "sky" && label.includes("彗星")) window.cometLabel = label;
          return text.call(this, label, ...args);
        };
      });
      await selectPreset("#comet-case", "ハレー2061年・東京（予測）");
      assert.equal(await page.evaluate(() => window.cometLabel), "ハレー彗星（予測）");
      await selectPreset("#comet-case", "ヘール・ボップ・札幌");
      assert.equal(await page.evaluate(() => window.cometLabel), "ヘール・ボップ彗星");
      await page.evaluate(() => {
        window.cometFanFills = 0;
        const gradient = CanvasRenderingContext2D.prototype.createLinearGradient;
        const fill = CanvasRenderingContext2D.prototype.fill;
        const fanGradients = new WeakSet();
        CanvasRenderingContext2D.prototype.createLinearGradient = function (...args) {
          const result = gradient.apply(this, args);
          if (this.canvas.id === "sky") fanGradients.add(result);
          return result;
        };
        CanvasRenderingContext2D.prototype.fill = function (...args) {
          if (fanGradients.has(this.fillStyle)) window.cometFanFills++;
          return fill.apply(this, args);
        };
      });
      await selectPreset("#comet-case", "マックノート・テカポ");
      assert.equal(await page.evaluate(() => window.cometLabel), "マックノート彗星");
      assert(await page.evaluate(() => window.cometFanFills >= 4));
      await selectPreset("#comet-case", "ハレー1986年・テカポ");
      const southernClock = await page.locator("#clock-time").getAttribute("datetime");
      assert.equal(await page.evaluate(() => window.cometLabel), "ハレー彗星");
      await selectPreset("#comet-case", "ハレー1986年・東京（同時刻）");
      assert.equal(await page.locator("#clock-time").getAttribute("datetime"), southernClock);
      assert.match(await page.locator("#observation-notice").textContent(), /地平線より下/);
    }

    assert.equal(messages.filter(({ kind }) => kind === "tag").length, 1);
    assert(!messages.find(({ kind }) => kind === "tag").headers.referer);
    const hits = messages.filter(({ kind }) => kind === "hit");
    assert.deepEqual(hits.map(({ en }) => en).sort(), [
      "page_view", "user_engagement", "speed_change", "date_change", "time_change", "time_change", "location_change",
      "now_sky_select", "tonight_sky_select", "direction_change", "guide_toggle", "guide_toggle",
      "astronomy_event_list_open", "astronomy_event_select",
    ].sort());
    assert(hits.every(({ dl, dr, dt, tid }) => dl === live && dr === safeOrigin && dt === "あの日の星空" && tid === measurement));
    assert(hits.every(({ actual, navigation, campaign_source, campaign_medium, campaign_name }) =>
      actual === live && navigation === live && campaign_source === campaign.source &&
      campaign_medium === campaign.medium && campaign_name === campaign.name));
    assert(!/private|%40|2030-03-20|07:35|08:20|london|europe|leonids-2001|2001-11|しし座/.test(JSON.stringify(hits)));
    assert(messages.every(({ kind }) => kind !== "unexpected"));
    assert((await context.cookies(live)).some(({ name }) => name === `${cookiePrefix}_ga`));

    // A revisit with a saved grant produces one page view for the new document.
    await Promise.all([hit("page_view"), hit("user_engagement"), load(live)]);
    assert.equal(await page.locator("#city").inputValue(), "london");
    assert.equal(await page.locator("#region").inputValue(), "europe");
    assert.equal(messages.filter(({ en }) => en === "location_change").length, 1);
    assert.equal(messages.filter(({ kind, en }) => kind === "hit" && en === "page_view").length, 2);
    await openTab("info");
    await page.locator("#analytics-settings").click();
    await Promise.all([page.waitForNavigation({ waitUntil: "load" }), reject.click()]);
    assert(!(await panel.isVisible()));
    assert.equal(await page.locator("#city").inputValue(), "london");
    assert.equal(await page.evaluate((id) => window["ga-disable-" + id], measurement), true);
    assert(!(await context.cookies(live)).some(({ name }) => name.startsWith(`${cookiePrefix}_ga`)));
    const after = messages.length;
    await page.locator("#speed").selectOption("10");
    for (const alias of inactiveAliases) {
      await load(alias + "/?utm_source=note");
      assert(!(await panel.isVisible()));
      assert(!(await page.locator("#analytics-settings").isVisible()));
      await page.locator("#speed").selectOption("1");
      assert.equal(messages.length, after);
    }
    await load(development);
    assert(!(await page.locator("#analytics-settings").isVisible()));
    await openTab("place");
    const regionPicker = page.locator("#region");
    await regionPicker.press("Home");
    await regionPicker.press("ArrowDown");
    await regionPicker.press("Tab");
    assert.equal(await regionPicker.inputValue(), "asia");
    assert.equal(await page.locator("#city").inputValue(), "seoul");
    assert.equal(messages.length, after);
    assert.deepEqual(errors, []);

    const failed = await context.newPage();
    await failed.route("**/assets/app.js", (route) => route.abort());
    await failed.goto(development);
    await failed.evaluate(() => {
      document.querySelector("#observation-fields").disabled = false;
      document.querySelector("#observation-panel").hidden = false;
      document.querySelector("#place-controls").hidden = false;
    });
    await failed.locator("#city").selectOption("tokyo");
    await failed.locator("#date").fill("2030-03-20");
    await failed.locator("#local-time").fill("07:35");
    await failed.locator("#date").press("Enter");
    assert.equal(failed.url(), development);
    assert.equal(await failed.locator("form").count(), 0);
    assert.equal(messages.length, after);
    await failed.close();

    const policy = await context.newPage();
    await policy.goto(live + "privacy.html");
    await checkIcons(policy);
    const about = await context.newPage();
    await about.goto(live + "about/");
    await checkIcons(about);
    assert.equal(await about.locator("script").count(), 0);
    assert(await about.getByRole("heading", { name: "世界の星空を旅する" }).isVisible());
    assert(await about.locator("a[href='../index.html']").first().isVisible());
    assert.equal(await about.locator("body").evaluate((body) => body.scrollWidth <= innerWidth), true);
    if (preview) {
      await about.locator("a[href='../index.html']").first().click();
      assert.equal(about.url(), live + "index.html");
      await about.locator('#toggle-play:enabled').waitFor({ state: "attached" });
      await about.click("#panel-info");
      await about.locator("#site-controls a[href='about/index.html']").click();
      assert.equal(about.url(), live + "about/index.html");
    }
    assert.equal(messages.length, after);
  } finally {
    await context.close();
  }
}

async function checkIcons(page) {
  const icons = await page.evaluate(async () => {
    const links = [...document.querySelectorAll('link[rel="icon"]')];
    return Promise.all(links.map(({ href }) => new Promise((resolve) => {
      const icon = new Image();
      icon.onload = () => resolve({ href, width: icon.naturalWidth });
      icon.onerror = () => resolve({ href, width: 0 });
      icon.src = href;
    })));
  });
  assert.equal(icons.length, 2, page.url());
  assert(icons.every(({ width }) => width > 0), JSON.stringify(icons));
}

(async () => {
  const browser = useFirefox ? await firefox.launch({ headless: true }) : await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined, headless: true, chromiumSandbox: true,
  });
  try {
    await test(browser, { width: 1280, height: 850 }, false,
      "utm_source=note&utm_medium=referral&utm_campaign=launch", { source: "note", medium: "referral", name: "launch" });
    if (process.env.HOSHIZORA_GA4_FOCUSED !== "1") {
      await test(browser, { width: 320, height: 420 }, true, "utm_source=chatgpt.com", { source: "chatgpt.com" });
      await test(browser, { width: 568, height: 320 }, true,
        "utm_source=not-allowed&utm_medium=private&utm_campaign=private%40example.com&email=other%40example.com#private");
      await test(browser, { width: 768, height: 1024 }, true,
        "utm_source=note&utm_source=chatgpt.com&utm_medium=referral", { medium: "referral" });
      console.log("PASS: desktop, 320×420 portrait, 568×320 landscape and tablet viewports, CSP, icons and intercepted transport.");
    }
    console.log("PASS: production event allowlist, consent, CSP, icons and intercepted transport.");

    const fixture = buildFixture();
    try {
      const preview = buildPreview(previewEnv, fixture.root);
      await test(browser, { width: 390, height: 844 }, true,
        "utm_source=chatgpt.com&utm_medium=referral&private=person%40example.com#private",
        { source: "chatgpt.com", medium: "referral" }, preview);
      console.log("PASS: preview analytics, all ten events, meteor review presets, peak hold, pause/resume, radiant label, and inactive aliases.");
    } finally {
      fs.rmSync(fixture.root, { recursive: true, force: true });
    }

    const local = await browser.newContext({ serviceWorkers: "block" });
    try {
      await local.route(/^https?:/, (route) => route.abort());
      const page = await local.newPage();
      await page.goto(pathToFileURL(path.join(docs, "index.html")).href);
      await page.locator("#toggle-play:enabled").waitFor({ state: "attached" });
      assert(!(await page.locator("#analytics-settings").isVisible()));
    } finally {
      await local.close();
    }
    const noScripts = await browser.newContext({ viewport: { width: 320, height: 568 }, javaScriptEnabled: false });
    try {
      await noScripts.route(/^https?:/, (route) => route.abort());
      const page = await noScripts.newPage();
      await page.goto(pathToFileURL(path.join(docs, "about/index.html")).href);
      assert(await page.getByRole("heading", { name: "あの日の星空について" }).isVisible());
      assert(await page.getByRole("heading", { name: "出典・謝辞" }).isVisible());
      await page.getByRole("link", { name: "星空シミュレーターへ戻る" }).click();
      assert.equal(page.url(), pathToFileURL(path.join(docs, "index.html")).href);
    } finally {
      await noScripts.close();
    }
    console.log(`PASS: ${useFirefox ? "Firefox" : "Chromium"} desktop/mobile/tablet viewports, local file, static introduction without JavaScript, CSP, favicons and intercepted Google-tag transport.`);
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
