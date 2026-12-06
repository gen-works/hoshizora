"use strict";

// Optional Chromium check. Intercept every browser request; never contact GA or GitHub.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { chromium } = require("playwright-core");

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

async function test(browser, viewport, mobile) {
  const context = await browser.newContext({ viewport, hasTouch: mobile, isMobile: mobile, serviceWorkers: "block" });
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
    const relative = url.pathname.slice("/hoshizora/".length) || "index.html";
    const file = path.resolve(docs, relative);
    if (!file.startsWith(docs + path.sep) || !fs.existsSync(file)) return route.fulfill({ status: 404 });
    return route.fulfill({ path: file });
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
      Object.defineProperty(document, "referrer", { value: raw, configurable: true });
    }, testReferrer);
    await load(live);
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
    assert(acceptRect.width === rejectRect.width && acceptRect.height === rejectRect.height);
    assert(acceptRect.x >= 0 && rejectRect.x + rejectRect.width <= viewport.width);

    await reject.click();
    await load(live);
    assert(!(await panel.isVisible()));
    assert.deepEqual(messages, []);
    await page.locator("#analytics-settings").click();
    await Promise.all([hit("page_view"), hit("user_engagement"), agree.click()]);
    assert.equal(await page.evaluate(() => document.referrer), safeOrigin);
    await Promise.all([hit("speed_change"), page.locator("#speed").selectOption("120")]);
    await page.locator("#speed").selectOption("120");
    await page.locator("#date").fill("2030-03-20");
    await page.locator("#local-time").fill("07:35");
    await page.locator("#city").selectOption("sapporo");
    await Promise.all([hit("date_change"), hit("time_change"), hit("location_change"), page.locator(".apply").click()]);
    await page.locator(".apply").click();

    assert.equal(messages.filter(({ kind }) => kind === "tag").length, 1);
    assert(!messages.find(({ kind }) => kind === "tag").headers.referer);
    const hits = messages.filter(({ kind }) => kind === "hit");
    assert.deepEqual(hits.map(({ en }) => en).sort(), [
      "page_view", "user_engagement", "speed_change", "date_change", "time_change", "location_change",
    ].sort());
    assert(hits.every(({ dl, dr, dt }) => dl === live && dr === safeOrigin && dt === "あの日の星空"));
    assert(messages.every(({ kind }) => kind !== "unexpected"));
    assert((await context.cookies(live)).some(({ name }) => name === "hoshizora_ga"));

    // A revisit with a saved grant produces one page view for the new document.
    await Promise.all([hit("page_view"), hit("user_engagement"), load(live)]);
    assert.equal(messages.filter(({ kind, en }) => kind === "hit" && en === "page_view").length, 2);
    await page.locator("#analytics-settings").click();
    await Promise.all([page.waitForNavigation({ waitUntil: "load" }), reject.click()]);
    assert(!(await panel.isVisible()));
    assert(!(await context.cookies(live)).some(({ name }) => name.startsWith("hoshizora_ga")));
    const after = messages.length;
    await page.locator("#speed").selectOption("10");
    await load(development);
    assert(!(await page.locator("#analytics-settings").isVisible()));
    assert.equal(messages.length, after);
    assert.deepEqual(errors, []);

    const failed = await context.newPage();
    await failed.route("**/assets/app.js", (route) => route.abort());
    await failed.goto(development);
    await failed.evaluate(() => {
      document.querySelector("#observation-fields").disabled = false;
    });
    await failed.locator("#city").selectOption("sapporo");
    await failed.locator("#date").fill("2030-03-20");
    await failed.locator("#local-time").fill("07:35");
    await failed.locator(".apply").click();
    await failed.locator("#date").press("Enter");
    assert.equal(failed.url(), development);
    assert.equal(await failed.locator("form").count(), 0);
    assert.equal(messages.length, after);
    await failed.close();
  } finally {
    await context.close();
  }
}

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined, headless: true, chromiumSandbox: true,
  });
  try {
    await test(browser, { width: 1280, height: 850 }, false);
    await test(browser, { width: 390, height: 844 }, true);
    await test(browser, { width: 768, height: 1024 }, true);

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
    console.log("PASS: Chromium desktop/mobile/tablet, local file, CSP and intercepted Google-tag transport.");
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
