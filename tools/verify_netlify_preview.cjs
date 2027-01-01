"use strict";

const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { buildPreview } = require("./build_netlify_preview.cjs");

const sourceDocs = path.join(__dirname, "../docs");
const env = {
  NETLIFY: "true",
  CONTEXT: "deploy-preview",
  PULL_REQUEST: "true",
  REPOSITORY_URL: "https://github.com/gen-works/hoshizora",
  SITE_NAME: "hoshizora-fixture",
  SITE_ID: "1d01c0c0-4554-4747-93b8-34ce3448ab95",
  HOSHIZORA_NETLIFY_SITE_NAME: "hoshizora-fixture",
  HOSHIZORA_NETLIFY_SITE_ID: "1d01c0c0-4554-4747-93b8-34ce3448ab95",
  URL: "https://hoshizora-fixture.netlify.app",
  DEPLOY_PRIME_URL: "https://deploy-preview-42--hoshizora-fixture.netlify.app",
  DEPLOY_URL: "https://5b243e66dd6a547b4fee73ae--hoshizora-fixture.netlify.app",
  DEPLOY_ID: "5b243e66dd6a547b4fee73ae",
  REVIEW_ID: "42",
  COMMIT_REF: "0123456789abcdef0123456789abcdef01234567",
};

function buildFixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "hoshizora-netlify-"));
  const docs = path.join(root, "docs");
  fs.cpSync(sourceDocs, docs, { recursive: true });
  return { root, docs, output: path.join(root, ".netlify-preview") };
}

function snapshot(directory) {
  return Object.fromEntries(fs.readdirSync(directory, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => {
      const file = path.join(entry.parentPath, entry.name);
      return [path.relative(directory, file), crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex")];
    }));
}

function assertNoSensors(directory) {
  const sensor = /sky-hold|SkyHold|deviceorientation|devicemotion|webkitCompass|requestPermission|OrientationSensor|方位センサー診断/i;
  for (const file of fs.readdirSync(directory, { recursive: true, withFileTypes: true })) {
    if (!file.isFile()) continue;
    assert.doesNotMatch(file.name, sensor);
    if (/\.(?:js|css|html)$/.test(file.name)) {
      const source = path.join(file.parentPath, file.name);
      assert.doesNotMatch(fs.readFileSync(source, "utf8"), sensor, source);
    }
  }
}

function test() {
  const { root, docs, output } = buildFixture();
  const read = (file) => fs.readFileSync(path.join(output, file), "utf8");
  try {
    const original = snapshot(docs);
    assertNoSensors(docs);
    for (const context of [undefined, "production", "branch-deploy", "dev", "unexpected"]) {
      assert.equal(buildPreview({ ...env, CONTEXT: context }, root), output);
      assert.deepEqual(fs.readdirSync(output).sort(), ["404.html", "_headers", "index.html"]);
      for (const page of ["index.html", "404.html"]) {
        assert.match(read(page), /<meta name="robots" content="noindex, nofollow">/);
        assert.match(read(page), /開発プレビュー.*PR 対象外/);
        assert.match(read(page), new RegExp(env.COMMIT_REF));
        assert.doesNotMatch(read(page), /<(?:script|iframe)|G-MS0MQBBWB9|G-HBPGF5HYFC|canonical|google-site-verification/);
      }
      assert.match(read("_headers"), /^\/\*\n  X-Robots-Tag: noindex, nofollow\n/);
    assert.match(read("_headers"), /X-Content-Type-Options: nosniff\n/);
    assert.match(read("_headers"), /X-Frame-Options: DENY\n/);
      assert.match(read("_headers"), /Content-Security-Policy: default-src 'none'/);
    }

    const top = fs.readFileSync(path.join(docs, "index.html"), "utf8");
    const about = fs.readFileSync(path.join(docs, "about/index.html"), "utf8");
    assert.match(top, /<link rel="canonical" href="https:\/\/gen-works\.github\.io\/hoshizora\/"/);
    assert.match(about, /<link rel="canonical" href="https:\/\/gen-works\.github\.io\/hoshizora\/about\/"/);
    assert.match(top, /<meta name="google-site-verification"/);
    assert.doesNotMatch(top, /disc-review|meteor-review|comet-review/);
    assert.doesNotMatch(top + about, /\bnoindex\b/);
    assert(!fs.existsSync(path.join(docs, "_headers")));
    assert(fs.existsSync(path.join(docs, "sitemap.xml")));
    assert.match(fs.readFileSync(path.join(docs, "assets/analytics.js"), "utf8"), /G-MS0MQBBWB9/);

    assert.equal(buildPreview(env, root), output);
    assert(!fs.existsSync(path.join(output, "sitemap.xml")));
    assert.match(read("_headers"), /^\/\*\n  X-Robots-Tag: noindex, nofollow\n/);
    assert.match(read("_headers"), /X-Content-Type-Options: nosniff\n/);
    assert.match(read("_headers"), /X-Frame-Options: DENY\n/);
    const [applicationPolicy] = top.match(/<meta http-equiv="Content-Security-Policy" content="[^"]+">/);
    assert(read("_headers").includes(`Content-Security-Policy: ${applicationPolicy.split('"')[3]}\n`));
    for (const page of ["index.html", "about/index.html", "privacy.html", "404.html"]) {
      const html = read(page);
      assert.equal(html.includes('id="disc-review"'), page === "index.html");
      assert.equal(html.includes('id="meteor-case"'), page === "index.html");
      assert.equal(html.includes('id="comet-case"'), page === "index.html");
      assert.equal(html.includes('id="meteor-review-status"'), page === "index.html");
      if (page === "index.html") assert.match(html, /value="2001-11-18T18:25:00Z" data-hold/);
      assert.doesNotMatch(html, /data-scale=/);
      assert.match(html, /<meta name="robots" content="noindex, nofollow">/);
      assert.match(html, /開発プレビュー.*PR #42/);
      assert.match(html, new RegExp(env.COMMIT_REF));
      assert.doesNotMatch(html, /google-site-verification|canonical|property="og:|itemscope|itemprop|G-MS0MQBBWB9/);
      if (page !== "404.html") {
        const before = fs.readFileSync(path.join(docs, page), "utf8");
        const csp = /<meta http-equiv="Content-Security-Policy"[^>]+>/;
        assert.equal(html.match(csp)?.[0], before.match(csp)?.[0]);
      }
    }
    assert.match(read("privacy.html"), /Netlifyが配信/);
    assert.match(read("privacy.html"), /検証用Google Analytics 4（G-HBPGF5HYFC）/);
    assert.doesNotMatch(read("privacy.html"), /このサイトの配信にはGitHub Pages/);
    const analytics = read("assets/analytics.js");
    assert.match(analytics, /const measurement = "G-HBPGF5HYFC";/);
    assert(analytics.includes(`const canonical = "${env.DEPLOY_PRIME_URL}/";`));
    assert.match(analytics, /const cookiePath = "\/";/);
    assert.match(analytics, /const cookiePrefix = "hoshizora_preview";/);
    assert.doesNotMatch(analytics, /G-MS0MQBBWB9|gen-works\.github\.io/);
    for (const asset of ["favicon.png", "ogp.jpg", "app.js", "locations.js"]) {
      assert.deepEqual(fs.readFileSync(path.join(output, "assets", asset)),
        fs.readFileSync(path.join(docs, "assets", asset)));
    }
    assert.equal(buildPreview({
      ...env, REVIEW_ID: "9", DEPLOY_PRIME_URL: env.DEPLOY_PRIME_URL.replace("preview-42--", "preview-9--"),
    }, root), output);
    assert.match(read("index.html"), /開発プレビュー.*PR #9/);
    assertNoSensors(output);

    for (const invalid of [
      { NETLIFY: "false" }, { PULL_REQUEST: "false" }, { REVIEW_ID: "0" }, { REVIEW_ID: "43" },
      { COMMIT_REF: "<invalid>" }, { DEPLOY_ID: "invalid" }, { SITE_NAME: "different" },
      { HOSHIZORA_NETLIFY_SITE_NAME: undefined }, { HOSHIZORA_NETLIFY_SITE_ID: undefined },
      { SITE_ID: "00000000-0000-0000-0000-000000000000" },
      { REPOSITORY_URL: "https://unrelated.example/gen-works/hoshizora" },
      { URL: "https://different.netlify.app" }, { DEPLOY_URL: env.DEPLOY_PRIME_URL },
      { DEPLOY_PRIME_URL: env.URL }, { DEPLOY_PRIME_URL: env.DEPLOY_URL },
      { DEPLOY_PRIME_URL: env.DEPLOY_PRIME_URL + ".example" },
      { DEPLOY_PRIME_URL: env.DEPLOY_PRIME_URL + "/?unsafe=1" },
      { DEPLOY_PRIME_URL: env.DEPLOY_PRIME_URL + "#" },
      { DEPLOY_PRIME_URL: env.DEPLOY_PRIME_URL + ":443" },
      { DEPLOY_PRIME_URL: env.DEPLOY_PRIME_URL.replace("https://", "https://guest@") },
      { DEPLOY_PRIME_URL: env.DEPLOY_PRIME_URL.replace("https:", "http:") },
    ]) {
      assert.throws(() => buildPreview({ ...env, ...invalid }, root), /Deploy Preview/);
      assert(!fs.existsSync(output), "A failed build must not publish stale output");
    }
    assert.equal(buildPreview({ ...env, DEPLOY_PRIME_URL: env.DEPLOY_PRIME_URL + "/" }, root), output);

    // A formatting or configuration drift must stop publication rather than retain production GA.
    const analyticsPath = path.join(docs, "assets/analytics.js");
    const originalAnalytics = fs.readFileSync(analyticsPath, "utf8");
    fs.writeFileSync(analyticsPath, originalAnalytics.replace('const cookiePath = ', 'const cookiePath='));
    assert.throws(() => buildPreview(env, root), /Expected exactly one preview build marker/);
    assert(!fs.existsSync(output));
    fs.writeFileSync(analyticsPath, originalAnalytics + '\nconst extraURL = "https://gen-works.github.io/other";\n');
    assert.throws(() => buildPreview(env, root), /production analytics destination/);
    assert(!fs.existsSync(output));
    fs.writeFileSync(analyticsPath, originalAnalytics);
    assert.deepEqual(snapshot(docs), original);
    console.log("PASS: exact Netlify project, PR and URLs; isolated generated files, SEO, CSP, privacy, GA4 and fail-closed builds.");
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

module.exports = { buildFixture, env };
if (require.main === module) test();
