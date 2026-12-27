"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const code = fs.readFileSync(path.join(__dirname, "../docs/assets/analytics.js"), "utf8");
const live = "https://gen-works.github.io/hoshizora/";
const measurement = "G-MS0MQBBWB9";
const key = "hoshizora.analytics-consent.v1";
const disabled = "ga-disable-" + measurement;
const resetCookies = ["hoshizora_ga", "hoshizora_ga_MS0MQBBWB9"];
const originalReferrer = "https://member:password@outside.invalid:8443/path?referrer_private=example#unused";
const safeOrigin = "https://outside.invalid:8443";
const names = [
  "date_change", "time_change", "location_change", "direction_change", "speed_change",
  "guide_toggle", "now_sky_select", "tonight_sky_select",
  "astronomy_event_list_open", "astronomy_event_select",
];

const readme = fs.readFileSync(path.join(__dirname, "../README.md"), "utf8");
const spec = readme.split("### GA4の計測仕様")[1].split("### 公開後にGA4を確認する")[0];
const documented = [...spec.matchAll(/^\| `([a-z_]+)` \|/gm)].map(row => row[1]);
assert.deepEqual(documented, names);
assert.match(spec, /`immersive_mode_enter` は段階D1のモード統合で終了/);
const emitters = ["app.js", "event-travel.js"].flatMap(file =>
  [...fs.readFileSync(path.join(__dirname, "../docs/assets", file), "utf8")
    .matchAll(/\brecord\("([a-z_]+)"\)/g)].map(row => row[1]));
assert.deepEqual([...new Set(emitters)].sort(), [...names].sort());

function browser({ href = live, shared = new Map(), tab = new Map(), referrer = safeOrigin + "/",
  lockedReferrer = false, readError = false, writeError = false, removeError = false,
  sessionError = false, navigationName = href, pending = false } = {}) {
  const attempted = [];
  const sent = [];
  const replacements = [];
  const cookies = new Map([...resetCookies.map((name) => [name, "v"]), ["_ga", "other-app"]]);
  let reloads = 0;
  const handlers = new Map();
  const makeButton = () => ({
    hidden: true,
    textContent: "",
    focus() {},
    setAttribute(name, value) { this[name] = value; },
    addEventListener(type, callback) { this[type] = callback; },
  });
  const nodes = new Map(["analytics-consent", "analytics-settings", "analytics-accept", "analytics-reject",
    "analytics-message"].map((id) => [id, makeButton()]));
  const document = {
    referrer,
    title: "Unsafe caller-controlled title",
    getElementById: (name) => nodes.get(name),
    set cookie(value) {
      const name = value.split("=")[0];
      assert(value.includes("Max-Age=0") && value.includes("Path=/hoshizora/"));
      cookies.delete(name);
    },
    createElement(tagName) {
      assert.equal(tagName, "script");
      return {
        addEventListener(type, callback) { this[type] = callback; },
        remove() { this.removed = true; },
      };
    },
    head: { append(script) {
      assert.equal(script.referrerPolicy, "no-referrer");
      script.documentReferrerAtLoad = document.referrer;
      attempted.push(script);
    } },
  };
  if (lockedReferrer) Object.defineProperty(document, "referrer", { value: referrer, writable: false, configurable: false });
  const context = vm.createContext({
    URL,
    location: { href, reload() { reloads += 1; }, replace(target) { replacements.push(target); } },
    performance: { getEntriesByType: () => [{ name: navigationName }] },
    localStorage: {
      getItem(name) {
        if (readError) throw Error("Storage disabled");
        return shared.get(name) ?? null;
      },
      setItem(name, value) {
        if (writeError) throw Error("Storage is read-only");
        shared.set(name, value);
      },
      removeItem(name) {
        if (removeError) throw Error("Storage is read-only");
        shared.delete(name);
      },
    },
    sessionStorage: {
      getItem(name) {
        if (sessionError) throw new Error("Cannot access session storage");
        return tab.get(name) ?? null;
      },
      setItem: (name, value) => tab.set(name, value),
      removeItem: (name) => tab.delete(name),
    },
    document,
    addEventListener(name, callback) { handlers.set(name, callback); },
  });
  context.window = context;
  vm.runInContext(code, context, { filename: "analytics.js" });

  function load() {
    const tag = attempted.at(-1);
    const original = context.dataLayer.push;
    context.dataLayer.push = function (entry) {
      const args = JSON.parse(JSON.stringify(Array.from(entry)));
      if (!context[disabled]) {
        if (args[0] === "event") sent.push(args);
        if (args[0] === "config" && args[2].send_page_view === true) {
          const page = Object.fromEntries(Object.entries(args[2]).filter(([key]) => /^(page|campaign)_/.test(key)));
          sent.push(["event", "page_view", { ...page, send_to: args[1] }]);
        }
      }
      return original.call(this, entry);
    };
    tag.load();
  }

  return {
    context, shared, tab, attempted, sent, cookies, load, handlers, nodes, replacements,
    panel: () => nodes.get("analytics-consent"),
    settings: () => nodes.get("analytics-settings"),
    record: (...args) => context.HoshizoraAnalytics.record(...args),
    accept() {
      nodes.get("analytics-accept").click();
      if (!pending && attempted.length && !attempted[0].loaded) {
        attempted[0].loaded = true;
        load();
      }
    },
    reject() { nodes.get("analytics-reject").click(); },
    reloads: () => reloads,
  };
}

const first = browser({ referrer: originalReferrer });
assert.equal(first.panel().hidden, false);
assert.equal(first.settings().hidden, false);
assert.equal(first.context[disabled], true);
first.record("date_change");
assert.equal(first.context.dataLayer, undefined);
assert.equal(first.context.document.referrer, originalReferrer);
assert.equal(first.attempted.length, 0);
assert.deepEqual([...first.cookies.keys()], ["_ga"]);
first.reject();
assert.equal(first.shared.get(key), "denied");
assert.equal(first.panel().hidden, true);
assert.equal(first.reloads(), 0);
assert.equal(first.attempted.length, 0);
const denied = browser({ shared: first.shared });
assert.equal(denied.panel().hidden, true);
denied.record("guide_toggle");
assert.equal(denied.attempted.length, 0);
denied.settings().click();
assert.equal(denied.panel().hidden, false);
denied.settings().click();
assert.equal(denied.panel().hidden, true);

const granted = browser({ pending: true });
granted.record("location_change");
granted.accept();
assert.equal(granted.shared.get(key), "granted");
assert.equal(granted.attempted.length, 1);
assert.equal(granted.attempted[0].src, "https://www.googletagmanager.com/gtag/js?id=" + measurement);
assert.equal(granted.attempted[0].referrerPolicy, "no-referrer");
assert.equal(granted.attempted[0].documentReferrerAtLoad, safeOrigin);
assert.equal(granted.context.document.referrer, safeOrigin);
assert.equal(granted.context[disabled], false);
granted.record("speed_change"); // Even after consent, actions during tag loading are discarded.
granted.accept();
assert.equal(granted.attempted.length, 1);
granted.load();
assert.deepEqual(granted.sent.map((event) => event[1]), ["page_view"]);
const commands = JSON.parse(JSON.stringify(granted.context.dataLayer.map((entry) => Array.from(entry))));
const [defaults, update, set, js, config] = commands;
assert.deepEqual(defaults, ["consent", "default", {
  analytics_storage: "denied", ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied",
}]);
assert.deepEqual(update, ["consent", "update", { ...defaults[2], analytics_storage: "granted" }]);
assert.equal(set[0], "set");
assert.equal(set[1].page_referrer, safeOrigin);
assert(!Object.hasOwn(set[1], "ignore_referrer"));
assert.equal(config[2].page_referrer, safeOrigin);
assert.equal(js[0], "js");
assert.equal(config[0], "config");
assert.equal(config[2].send_page_view, true);
assert.equal(granted.reloads(), 0);
assert(!commands.some(([command, name]) => command === "event" && name === "page_view"));
assert.equal(config[2].allow_google_signals, false);
assert.equal(config[2].allow_ad_personalization_signals, false);
assert.equal(config[2].cookie_domain, "none");
assert.equal(config[2].cookie_prefix, "hoshizora");
assert.equal(config[2].cookie_expires, 60 * 86400);
assert.equal(config[2].cookie_path, "/hoshizora/");

for (const name of names) granted.record(name, { forbidden: "private-date-time-city" });
granted.record("drag");
granted.record("immersive_mode_enter"); // The unified view no longer emits or accepts the retired event.
granted.record("page_view");
granted.record("form_submit");
assert.deepEqual(granted.sent.map((message) => message[1]), ["page_view", ...names]);
for (const command of granted.sent) {
  assert.deepEqual(command[2], {
    page_location: live, page_referrer: safeOrigin, page_title: "あの日の星空",
    send_to: measurement,
  });
}
const dataLayer = JSON.stringify(granted.context.dataLayer);
for (const secret of ["referrer_private", "/path", "member:", "password@", "#unused"]) {
  assert(!dataLayer.includes(secret));
}
assert(!JSON.stringify(granted.context.dataLayer).includes("private-date-time-city"));

const newTab = browser({ shared: granted.shared, pending: true });
assert.equal(newTab.panel().hidden, true);
assert.equal(newTab.attempted.length, 1);
newTab.load();
assert.deepEqual(newTab.sent.map((message) => message[1]), ["page_view"]);
granted.reject();
assert.equal(granted.context[disabled], true);
assert.equal(granted.attempted[0].removed, true);
assert.equal(granted.shared.get(key), "denied");
assert.deepEqual([...granted.cookies.keys()], ["_ga"]);
assert.equal(granted.reloads(), 1);
granted.record("date_change");
assert.equal(granted.sent.length, names.length + 1);
newTab.handlers.get("storage")({ key });
assert.equal(newTab.context[disabled], true);
assert.equal(newTab.reloads(), 1);
assert.deepEqual([...newTab.cookies.keys()], ["_ga"]);

for (const href of [
  "file:///tmp/hoshizora/index.html", "http://localhost:8000/hoshizora/", "http://192.168.0.5/hoshizora/",
  "https://stage.example/hoshizora/", "https://gen-works.github.io/experiment/hoshizora/",
  live + "privacy.html", "http://gen-works.github.io/hoshizora/?utm_source=github",
]) {
  const off = browser({ href, shared: new Map([[key, "granted"]]) });
  assert(off.panel().hidden && off.settings().hidden && off.context[disabled]);
  off.record("date_change");
  assert.equal(off.context.dataLayer, undefined);
  assert.equal(off.attempted.length, 0);
}
const index = browser({ href: live + "index.html", shared: new Map([[key, "granted"]]), pending: true });
assert.equal(index.attempted.length, 1);
index.load();
index.context.location.href = live + "#tracked_fragment";
index.handlers.get("hashchange")();
assert.equal(index.context[disabled], true);
assert.equal(index.reloads(), 0);

for (const option of [{ readError: true }, { writeError: true }]) {
  const unavailable = browser({ ...option, shared: new Map([[key, "granted"]]) });
  unavailable.accept();
  assert.equal(unavailable.attempted.length, 0);
  assert.equal(unavailable.context[disabled], true);
  assert.match(unavailable.nodes.get("analytics-message").textContent, /保存できない/);
}
const blocked = browser({ pending: true });
blocked.accept();
blocked.attempted[0].error();
assert.equal(blocked.context[disabled], true);
blocked.record("date_change");
assert.equal(blocked.sent.length, 0);
blocked.accept();
assert.equal(blocked.attempted.length, 1);

const revokedBeforeLoad = browser({ pending: true });
revokedBeforeLoad.accept();
revokedBeforeLoad.reject();
revokedBeforeLoad.load();
assert.equal(revokedBeforeLoad.sent.length, 0);
assert.equal(revokedBeforeLoad.context[disabled], true);

for (const referrer of ["", "not-a-url", "file:///tmp/local/private", "data:text/plain,private"]) {
  const start = browser({ referrer });
  start.accept();
  const direct = referrer ? afterNavigation(start) : start;
  assert.equal(direct.attempted[0].documentReferrerAtLoad, "");
  assert.equal(direct.context.document.referrer, "");
  assert(!direct.context.dataLayer.some((entry) =>
    Array.from(entry).some((value) => value && typeof value === "object" && Object.hasOwn(value, "page_referrer"))));
  assert(!Object.hasOwn(direct.sent[0][2], "page_referrer"));
}
for (const [referrer, expected] of [
  ["http://outside.invalid:8080/private?hidden=1", "http://outside.invalid:8080"],
  ["https://outside.invalid:443/source#anchor", "https://outside.invalid"],
]) {
  const start = browser({ referrer });
  start.accept();
  const normal = afterNavigation(start);
  assert.equal(normal.context.document.referrer, expected);
  assert.equal(normal.sent[0][2].page_referrer, expected);
}

function afterNavigation(start) {
  assert.equal(start.attempted.length, 0);
  assert.equal(start.replacements.length, 1);
  const page = browser({ href: start.replacements[0], shared: start.shared, tab: start.tab, referrer: "" });
  page.load();
  return page;
}

const dirtyURL = live + "index.html?utm_source=newsletter&utm_medium=email&utm_campaign=private%40example.com" +
  "&utm_content=notes&email=private%40example.com#sensitive";
const decorated = browser({ href: dirtyURL, referrer: originalReferrer });
assert.equal(decorated.panel().hidden, false);
assert.equal(decorated.attempted.length, 0);
assert.equal(decorated.tab.size, 0);
decorated.record("now_sky_select");
decorated.accept();
assert.equal(decorated.context[disabled], true);
assert(!/private|notes|sensitive|password/.test(JSON.stringify([...decorated.tab])));
const sanitized = afterNavigation(decorated);
assert.equal(sanitized.tab.size, 0);
assert.deepEqual(sanitized.sent[0][2], {
  page_location: live, page_title: "あの日の星空", page_referrer: safeOrigin, send_to: measurement,
  campaign_source: "newsletter", campaign_medium: "email",
});
sanitized.record("tonight_sky_select");
assert.deepEqual(sanitized.sent.map((event) => event[1]), ["page_view", "tonight_sky_select"]);
const again = browser({ shared: sanitized.shared, tab: sanitized.tab, referrer: "" });
again.load();
assert(!Object.hasOwn(again.sent[0][2], "campaign_source"));
assert(!Object.hasOwn(again.sent[0][2], "page_referrer"));
const refuseDecorated = browser({ href: dirtyURL });
refuseDecorated.reject();
assert.equal(refuseDecorated.replacements.length, 0);
assert.equal(refuseDecorated.attempted.length, 0);
assert(browser({ href: dirtyURL, shared: refuseDecorated.shared }).panel().hidden);

for (const [query, expected] of [
  ["utm_source=note&utm_medium=referral&utm_campaign=launch",
    { campaign_source: "note", campaign_medium: "referral", campaign_name: "launch" }],
  ["utm_source=chatgpt.com", { campaign_source: "chatgpt.com" }],
  ["utm_source=chatgpt.com.evil.invalid&utm_medium=user%40example.invalid&utm_campaign=private&email=user%40example.invalid", {}],
  ["utm_source=note&utm_source=chatgpt.com&utm_medium=referral&utm_medium=referral&utm_campaign=launch&utm_campaign=launch", {}],
  ["utm_source=note&utm_source=note&utm_medium=referral", { campaign_medium: "referral" }],
]) {
  const landing = browser({ href: live + "?" + query, referrer: originalReferrer });
  assert(!landing.panel().hidden);
  assert.equal(landing.attempted.length, 0);
  assert.equal(landing.tab.size, 0);
  landing.accept();
  assert.deepEqual(landing.replacements, [live]);
  const measured = afterNavigation(landing);
  assert.equal(measured.tab.size, 0);
  assert.deepEqual(measured.sent, [["event", "page_view", {
    page_location: live, page_title: "あの日の星空", page_referrer: safeOrigin,
    send_to: measurement, ...expected,
  }]]);
}

const autoGrant = browser({
  href: live + "?utm_source=x&utm_source=github&utm_medium=EMAIL&utm_campaign=ver_1_0_1#private",
  shared: new Map([[key, "granted"]]), referrer: "",
});
const allowed = afterNavigation(autoGrant);
assert.equal(allowed.sent[0][2].campaign_name, "ver_1_0_1");
assert(!Object.hasOwn(allowed.sent[0][2], "campaign_medium"));
assert(!Object.hasOwn(allowed.sent[0][2], "campaign_source"));
for (const suffix of ["#", "?"]) {
  const dirty = browser({ href: live + suffix });
  assert(!dirty.panel().hidden);
  dirty.accept();
  assert.equal(dirty.attempted.length, 0);
  assert.equal(afterNavigation(dirty).sent.length, 1);
}
for (const controls of [{ navigationName: dirtyURL }, { sessionError: true }, { referrer: safeOrigin + "/", lockedReferrer: true }]) {
  const stop = browser(controls);
  stop.accept();
  assert.equal(stop.attempted.length, 0);
  assert.equal(stop.context[disabled], true);
}
const cannotNavigate = browser({ href: dirtyURL, sessionError: true });
cannotNavigate.accept();
assert.deepEqual(cannotNavigate.replacements, []);
assert.equal(cannotNavigate.attempted.length, 0);

const locked = browser({ lockedReferrer: true });
locked.accept();
assert.equal(locked.attempted.length, 0);
assert.equal(locked.context[disabled], true);
assert.equal(locked.context.dataLayer, undefined);

const limited = browser({ removeError: true });
limited.accept();
limited.context.localStorage.setItem = () => { throw new Error("Can no longer write"); };
limited.reject();
assert.equal(limited.shared.get(key), "granted");
assert.equal(limited.tab.get(key), "denied");
assert.equal(limited.reloads(), 1);
const limitedAgain = browser({ shared: limited.shared, tab: limited.tab, writeError: true });
assert.equal(limitedAgain.attempted.length, 0);
assert(limitedAgain.panel().hidden);
limitedAgain.record("date_change");
assert.equal(limitedAgain.sent.length, 0);

console.log("PASS: Basic consent, persisted and storage-failure refusal, no pre-consent tag, origin-only referrer and empty fallback, event allowlist, clean navigation, UTM limits, and cookie cleanup.");
