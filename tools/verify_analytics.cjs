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
const names = [
  "date_change", "time_change", "location_change", "direction_change", "speed_change",
  "immersive_mode_enter", "guide_toggle",
];

function browser({ href = live, shared = new Map(), readError = false, writeError = false, pending = false } = {}) {
  const attempted = [];
  const sent = [];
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
  const context = vm.createContext({
    location: { href, reload() { reloads += 1; } },
    localStorage: {
      getItem(name) {
        if (readError) throw Error("Storage disabled");
        return shared.get(name) ?? null;
      },
      setItem(name, value) {
        if (writeError) throw Error("Storage is read-only");
        shared.set(name, value);
      },
      removeItem(name) { shared.delete(name); },
    },
    document: {
      referrer: "https://outside.invalid/path?referrer_private=example#unused",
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
        attempted.push(script);
      } },
    },
    addEventListener(name, callback) { handlers.set(name, callback); },
  });
  context.window = context;
  vm.runInContext(code, context, { filename: "analytics.js" });

  function load() {
    const tag = attempted.at(-1);
    const original = context.dataLayer.push;
    context.dataLayer.push = function (entry) {
      const args = JSON.parse(JSON.stringify(Array.from(entry)));
      if (args[0] === "event" && !context[disabled]) sent.push(args);
      return original.call(this, entry);
    };
    tag.load();
  }

  return {
    context, shared, attempted, sent, cookies, load, handlers, nodes,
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

const first = browser();
assert.equal(first.panel().hidden, false);
assert.equal(first.settings().hidden, false);
assert.equal(first.context[disabled], true);
first.record("date_change");
assert.equal(first.context.dataLayer, undefined);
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
assert.equal(js[0], "js");
assert.equal(config[0], "config");
assert.equal(config[2].send_page_view, false);
assert.equal(config[2].allow_google_signals, false);
assert.equal(config[2].allow_ad_personalization_signals, false);
assert.equal(config[2].cookie_domain, "none");
assert.equal(config[2].cookie_prefix, "hoshizora");
assert.equal(config[2].cookie_expires, 60 * 86400);
assert.equal(config[2].cookie_path, "/hoshizora/");

for (const name of names) granted.record(name, { forbidden: "private-date-time-city" });
granted.record("drag");
granted.record("page_view");
granted.record("form_submit");
assert.deepEqual(granted.sent.map((message) => message[1]), ["page_view", ...names]);
for (const command of granted.sent) {
  assert.deepEqual(command[2], {
    page_location: live, page_referrer: live, page_title: "あの日の星空",
    ignore_referrer: true, send_to: measurement,
  });
}
assert(!JSON.stringify(granted.context.dataLayer).includes("referrer_private"));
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
  live + "privacy.html", live + "?email=private%40example.com", live + "#user-session-private",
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
assert.equal(index.reloads(), 1);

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

console.log("PASS: Basic Consent Mode, denied and blocked networks, persistence, revoke/cookies, multi-tab, safe fields, event allowlist, exact production paths, failed storage and tag request.");
