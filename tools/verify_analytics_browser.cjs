"use strict";

// Optional real-browser check. Intercept every browser request; never contact GA or GitHub.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { chromium, firefox } = require("playwright-core");
const useFirefox = process.env.HOSHIZORA_BROWSER === "firefox";

const live = "https://gen-works.github.io/hoshizora/";
const development = "http://localhost:8000/hoshizora/";
const measurement = "G-MS0MQBBWB9";
const tagURL = `https://www.googletagmanager.com/gtag/js?id=${measurement}`;
const collector = "https://www.google-analytics.com/g/collect";
const docs = path.join(__dirname, "../docs");
const testReferrer = "https://example.invalid:8443/private/source?token=not-for-analytics#secret";
const safeOrigin = "https://example.invalid:8443";
const fakeTag = `
(() => {
  const id = "${measurement}";
  const layer = window.dataLayer;
  let options = {};
  let granted = false;
  function send(name, fields = {}) {
    const safe = { ...options, ...fields };
    const query = new URLSearchParams({ en: name, dl: safe.page_location ?? location.href,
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
      options = { ...options, ...params };
      for (const name of ["_ga", "_ga_" + id.slice(2)]) {
        document.cookie = options.cookie_prefix + name + "=fixture; Path=" + options.cookie_path + "; Secure";
      }
      if (options.send_page_view !== false) throw new Error("Automatic page view");
      // Exercise the DOM default that an automatically collected event can use.
      send("user_engagement", { page_referrer: document.referrer });
    }
    if (command === "event") send(name, params);
  }
  for (const entry of layer) handle(entry);
  layer.push = (...entries) => {
    entries.forEach(handle);
    return Array.prototype.push.apply(layer, entries);
  };
})();
`;

async function test(browser, viewport, mobile, query, campaign = {}) {
  const decorated = live + "?" + query;
  const context = await browser.newContext({
    viewport, hasTouch: mobile, serviceWorkers: "block", ...(useFirefox ? {} : { isMobile: mobile }),
  });
  const messages = [];
  await context.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.href === tagURL) {
      messages.push({ kind: "tag", headers: route.request().headers() });
      return route.fulfill({ contentType: "application/javascript", body: fakeTag });
    }
    if (url.origin + url.pathname === collector) {
      messages.push({ kind: "hit", ...Object.fromEntries(url.searchParams) });
      return route.fulfill({ status: 204, headers: { "access-control-allow-origin": "*" } });
    }
    const localOrigin = [new URL(live).origin, new URL(development).origin].includes(url.origin);
    if (localOrigin && url.pathname === "/favicon.ico") return route.fulfill({ status: 204 });
    if (!localOrigin || !url.pathname.startsWith("/hoshizora/")) {
      messages.push({ kind: "unexpected", url: url.href });
      return route.abort();
    }
    const suffix = url.pathname.slice("/hoshizora/".length);
    const relative = suffix.endsWith("/") || !suffix ? suffix + "index.html" : suffix;
    const file = path.resolve(docs, relative);
    if (!file.startsWith(docs + path.sep) || !fs.existsSync(file)) return route.fulfill({ status: 404 });
    const contentType = relative.endsWith(".png") ? "image/png" :
      relative.endsWith(".svg") ? "image/svg+xml" : undefined;
    return route.fulfill({ path: file, contentType });
  });
  try {
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const hit = (name) => page.waitForRequest((request) => {
      const url = new URL(request.url());
      return url.origin + url.pathname === collector && url.searchParams.get("en") === name;
    });
    const load = async (url, referrer) => {
      await page.goto(url, { referer: referrer, waitUntil: "load" });
      await page.locator("#toggle-play:enabled").waitFor({ state: "attached" });
    };
    await page.addInitScript((raw) => {
      Object.defineProperty(document, "fullscreenEnabled", { value: false });
      if (location.search) Object.defineProperty(document, "referrer", { value: raw, configurable: true });
    }, testReferrer);
    await load(decorated);
    assert.equal(await page.evaluate(() => document.referrer), testReferrer);
    const panel = page.locator("#analytics-consent");
    assert(await panel.isVisible());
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

    await reject.click();
    await load(decorated);
    assert(!(await panel.isVisible()));
    assert.deepEqual(messages, []);
    await page.locator("#analytics-settings").click();
    await Promise.all([hit("page_view"), hit("user_engagement"), agree.click()]);
    assert.equal(page.url(), live);
    assert.equal(await page.evaluate(() => document.referrer), safeOrigin);
    assert.equal(await page.evaluate(() => sessionStorage.length), 0);
    await Promise.all([hit("speed_change"), page.locator("#speed").selectOption("120")]);
    await page.locator("#speed").selectOption("120");
    await Promise.all([hit("date_change"), page.locator("#date").fill("2030-03-20")]);
    await Promise.all([hit("time_change"), page.locator("#local-time").fill("07:35")]);
    await Promise.all([hit("location_change"), page.locator("#region").selectOption("europe")]);
    assert.equal(await page.locator("#city").inputValue(), "london");
    assert.equal(await page.locator("#city option").count(), 3);
    await page.locator("#region").selectOption("europe");
    await Promise.all([hit("now_sky_select"), page.locator("#now-sky").click()]);
    await Promise.all([hit("tonight_sky_select"), page.locator("#tonight-sky").click()]);

    assert(await page.locator("#clock-seconds").isVisible());
    await Promise.all([hit("immersive_mode_enter"), page.locator("#toggle-immersive").click()]);
    assert(!(await page.locator("#clock-seconds").isVisible()));
    const [canvas, deck, play, exit] = await Promise.all(
      ["#sky", "#command-deck", "#toggle-play", "#toggle-immersive"].map((selector) => page.locator(selector).boundingBox()),
    );
    assert(canvas.height >= viewport.height - 1);
    assert(deck.height <= canvas.height * .45, JSON.stringify({ viewport, canvas, deck, play, exit }));
    assert(play.height >= 40 && exit.height >= 40);
    assert(play.y + play.height <= canvas.height && exit.y >= 0);
    await page.locator("#toggle-play").click();
    await page.locator("#toggle-immersive").click();
    assert(await page.locator("#clock-seconds").isVisible());
    await checkIcons(page);

    assert.equal(messages.filter(({ kind }) => kind === "tag").length, 1);
    assert(!messages.find(({ kind }) => kind === "tag").headers.referer);
    const hits = messages.filter(({ kind }) => kind === "hit");
    assert.deepEqual(hits.map(({ en }) => en).sort(), [
      "page_view", "user_engagement", "speed_change", "date_change", "time_change", "location_change",
      "now_sky_select", "tonight_sky_select", "immersive_mode_enter",
    ].sort());
    assert(hits.every(({ dl, dr, dt }) => dl === live && dr === safeOrigin && dt === "あの日の星空"));
    assert(hits.every(({ actual, navigation, campaign_source, campaign_medium, campaign_name }) =>
      actual === live && navigation === live && campaign_source === campaign.source &&
      campaign_medium === campaign.medium && campaign_name === campaign.name));
    assert(!/private|%40|2030-03-20|07:35|london|europe/.test(JSON.stringify(hits)));
    assert(messages.every(({ kind }) => kind !== "unexpected"));
    assert((await context.cookies(live)).some(({ name }) => name === "hoshizora_ga"));

    // A revisit with a saved grant produces one page view for the new document.
    await Promise.all([hit("page_view"), hit("user_engagement"), load(live)]);
    assert.equal(await page.locator("#city").inputValue(), "london");
    assert.equal(await page.locator("#region").inputValue(), "europe");
    assert.equal(messages.filter(({ en }) => en === "location_change").length, 1);
    assert.equal(messages.filter(({ kind, en }) => kind === "hit" && en === "page_view").length, 2);
    await page.locator("#analytics-settings").click();
    await Promise.all([page.waitForNavigation({ waitUntil: "load" }), reject.click()]);
    assert(!(await panel.isVisible()));
    assert.equal(await page.locator("#city").inputValue(), "london");
    assert(!(await context.cookies(live)).some(({ name }) => name.startsWith("hoshizora_ga")));
    const after = messages.length;
    await page.locator("#speed").selectOption("10");
    await load(development);
    assert(!(await page.locator("#analytics-settings").isVisible()));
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
    assert.equal(await about.locator("script").count(), 0);
    assert(await about.getByRole("heading", { name: "世界の星空を旅する" }).isVisible());
    assert(await about.locator("a[href='../index.html']").first().isVisible());
    assert.equal(await about.locator("body").evaluate((body) => body.scrollWidth <= innerWidth), true);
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
    await test(browser, { width: 320, height: 420 }, true, "utm_source=chatgpt.com", { source: "chatgpt.com" });
    await test(browser, { width: 568, height: 320 }, true,
      "utm_source=not-allowed&utm_medium=private&utm_campaign=private%40example.com&email=other%40example.com#private");
    await test(browser, { width: 768, height: 1024 }, true,
      "utm_source=note&utm_source=chatgpt.com&utm_medium=referral", { medium: "referral" });
    console.log("PASS: desktop, 320×420 portrait, 568×320 landscape and tablet viewports, CSP, icons and intercepted transport.");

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
