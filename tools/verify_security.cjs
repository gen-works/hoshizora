"use strict";

const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const docs = path.join(__dirname, "../docs");
const read = (...parts) => fs.readFileSync(path.join(docs, ...parts), "utf8");
const index = read("index.html");
const policy = read("privacy.html");
const csp = (source) => {
  const match = source.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)">/);
  assert(match, "CSP meta is required");
  const blocks = match[1].split(";").map((line) => line.trim().split(/\s+/));
  const directives = new Map(blocks.map(([name, ...sources]) => [name, sources]));
  assert.equal(directives.size, blocks.length);
  assert(!match[1].includes("'unsafe-inline'") && !match[1].includes("'unsafe-eval'"));
  assert(!directives.has("frame-ancestors"), "meta does not enforce frame-ancestors");
  for (const directive of ["default-src", "object-src", "base-uri", "form-action", "frame-src", "worker-src"]) {
    assert.deepEqual(directives.get(directive), ["'none'"]);
  }
  assert.deepEqual(directives.get("style-src"), ["'self'", "file:"]);
  return match;
};

const indexCsp = csp(index);
assert(indexCsp.index < index.indexOf('<link rel="stylesheet"'));
assert(indexCsp.index < index.indexOf("<script"));
assert.match(indexCsp[1], /script-src 'self' file: https:\/\/www\.googletagmanager\.com\/gtag\/;/);
assert.match(indexCsp[1], /connect-src https:\/\/www\.googletagmanager\.com https:\/\/\*\.google-analytics\.com https:\/\/analytics\.google\.com https:\/\/\*\.analytics\.google\.com;/);
assert.match(csp(policy)[1], /script-src 'none';/);
assert.match(csp(policy)[1], /connect-src 'none';/);
assert(!/<(?:script|iframe|form)\b/i.test(policy));

for (const page of [index, policy]) {
  assert.match(page, /<meta name="referrer" content="no-referrer">/);
  assert(!/<(?:base|object|iframe|form)\b/i.test(page));
  assert(!/<[^>]*\son[a-z]+\s*=/i.test(page));
  for (const resource of page.matchAll(/(?:src|href)="([^"]+)"/g)) {
    const [whole, value] = resource;
    if (value.startsWith("https://") || value.startsWith("mailto:")) {
      assert(whole.startsWith("href=")); // The HTML never auto-loads a remote URL.
      continue;
    }
    const [local, fragment] = value.split("#");
    assert(!value.startsWith("/") && fs.existsSync(path.join(docs, local)), value);
    if (fragment) assert(read(local).includes('id="' + fragment + '"'), value);
  }
}
for (const id of ["city", "date", "local-time"]) {
  const control = index.match(new RegExp(`<(?:select|input)\\b[^>]+id="${id}"[^>]*>`));
  assert(control);
  assert(!/\b(?:name|form|formaction)\s*=/.test(control[0]));
}
assert.doesNotMatch(index, /apply-observation/);
for (const page of [index, policy]) {
  assert.match(page, /rel="icon" href="assets\/favicon\.svg"/);
  assert.match(page, /rel="icon" href="assets\/favicon\.png"/);
  assert.match(csp(page)[1], /img-src 'self' file:/);
}
const icon = read("assets", "favicon.svg");
assert.doesNotMatch(icon, /<script\b|\b(?:href|src|onload)=/i);
assert.deepEqual([...fs.readFileSync(path.join(docs, "assets", "favicon.png")).subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
assert.match(index, /<fieldset id="observation-fields"[^>]+disabled/);
assert.match(policy, /mailto:gen_works@icloud\.com/);
assert.match(policy, /ユーザーレベル・イベントレベルのデータ保持期間は2か月/);

for (const script of ["app", "analytics", "view", "observation", "sky", "sky-frames", "sky-conditions", "guides", "atmosphere", "terrain", "solar-system", "meteors", "meteor-catalog", "comets", "comet-catalog", "comet-photometry-cobs", "observation-panel", "event-travel", "event-observations", "event-catalog"]) {
  const source = read("assets", script + ".js");
  assert(!/\b(?:innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval)\b/.test(source), script);
}
const astronomy = fs.readFileSync(path.join(docs, "assets", "astronomy-engine-2.1.19.min.js"));
assert.equal(crypto.createHash("sha256").update(astronomy).digest("hex"),
  "f41139a87941ea017ab902b954c9389fa27ea72083d7fab4971756d7769d14e6");

console.log("PASS: CSP source limits, Referrer Policy, no native form submission, safe DOM audit, local assets, and Astronomy Engine hash.");
