"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { addDiagnostics } = require("./preview/sky-hold-diagnostics.cjs");

const projectRoot = path.resolve(__dirname, "..");
const productionMeasurement = "G-MS0MQBBWB9";
const previewMeasurement = "G-HBPGF5HYFC";
const productionPage = "https://gen-works.github.io/hoshizora/";
const productionOrigin = new URL(productionPage).origin;
const repoURLs = new Set([
  "https://github.com/gen-works/hoshizora",
  "https://github.com/gen-works/hoshizora.git",
  "git@github.com:gen-works/hoshizora.git",
]);
const siteName = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/;
const siteId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const commitId = /^[a-f0-9]{40}$/;
const deployId = /^[a-f0-9]{24}$/;
const prNumber = /^[1-9][0-9]{0,9}$/;
const robots = '<meta name="robots" content="noindex, nofollow">';
const noScriptPolicy = "default-src 'none'; base-uri 'none'; form-action 'none'";
const headers = "/*\n  X-Robots-Tag: noindex, nofollow\n  Referrer-Policy: no-referrer\n  X-Content-Type-Options: nosniff\n  X-Frame-Options: DENY\n";
const discReview = `<section id="disc-review" aria-label="太陽・月の確認条件">
      <select id="disc-case" aria-label="東京で対象を中央に表示して一時停止">
        <option value="">東京で確認する ▸ 条件を選択</option>
        <option data-body="Moon" value="2026-09-27T01:49:32+09:00">満月</option>
        <option data-body="Moon" value="2026-03-21T18:30:00+09:00">三日月</option>
        <option data-body="Moon" value="2026-10-29T03:04:11+09:00">近地点</option>
        <option data-body="Moon" value="2025-03-18T01:38:00+09:00">遠地点</option>
        <option data-body="Sun" value="2026-01-04T12:00:00+09:00">太陽（1月）</option>
        <option data-body="Sun" value="2026-07-07T12:00:00+09:00">太陽（7月）</option>
      </select>
      <small>太陽・月は3倍表示 · 条件を選ぶと一時停止</small>
    </section>`;
const meteorReview = `<section id="meteor-review" aria-label="流星群の確認条件">
      <select id="meteor-case" aria-label="東京の流星群を選んで120倍速で再生">
        <option value="">流星群を確認する ▸ 条件を選択</option>
        <option value="2026-11-18T03:25:00+09:00">通常年のしし座（2026年）</option>
        <option value="2001-11-19T03:25:00+09:00">2001年のしし座流星嵐</option>
        <option value="2001-11-18T18:25:00Z" data-hold>2001年の流星嵐（極大時刻を固定）</option>
      </select>
      <small>東京・120倍で開始 · 一時停止で軌跡を消去</small>
      <small id="meteor-review-status" hidden>極大時刻を固定中 · 再生速度は流星の頻度に反映</small>
      <small class="meteor-reduced-motion">端末の動きを減らす設定により、流星の軌跡を省いています。</small>
    </section>`;
const cometReview = `<section id="comet-review" aria-label="彗星の確認条件">
      <select id="comet-case" aria-label="彗星の観測条件">
        <option value="">彗星を確認する ▸ 条件を選択</option>
        <option value="1910-05-28T12:00:00Z" data-site="tokyo" data-comet="halley-1910">ハレー1910年・東京</option>
        <option value="1986-04-07T12:00:00Z" data-site="tekapo" data-comet="halley-1986">ハレー1986年・テカポ</option>
        <option value="1986-04-07T12:00:00.000Z" data-site="tokyo" data-comet="halley-1986">ハレー1986年・東京（同時刻）</option>
        <option value="2061-08-06T10:45:00Z" data-site="tokyo" data-comet="halley-2061">ハレー2061年・東京（予測）</option>
        <option value="1996-03-25T18:00:00Z" data-site="sapporo" data-comet="hyakutake-1996">百武・札幌</option>
        <option value="1997-04-05T11:10:00Z" data-site="sapporo" data-comet="hale-bopp-1997">ヘール・ボップ・札幌</option>
        <option value="2007-01-20T09:00:00Z" data-site="tekapo" data-comet="mcnaught-2007">マックノート・テカポ</option>
        <option value="2020-07-18T11:40:00Z" data-site="sapporo" data-comet="neowise-2020">ネオワイズ・札幌</option>
        <option value="2024-10-14T09:00:00Z" data-site="tokyo" data-comet="tsuchinshan-atlas-2024">紫金山・アトラス・東京</option>
      </select>
      <small>観測地点と日時を選んで一時停止</small>
    </section>`;
const previewStyle = `
#disc-review, #meteor-review, #comet-review { display:flex; flex-wrap:wrap; align-items:center; margin:0 0 14px; gap:8px 15px; }
#disc-review small, #meteor-review small, #comet-review small { color:#b6c9df; font-size:.75rem; }
#disc-review select, #meteor-review select, #comet-review select {
  color:#deebff; border:1px solid #385575; background:#122137; border-radius:8px;
  min-height:44px; padding:5px 10px; font-size:.875rem; cursor:pointer;
}
#meteor-review-status { color:#9ee4db; }
#meteor-review .meteor-reduced-motion { display:none; }
@media (prefers-reduced-motion: reduce) {
  #meteor-review .meteor-reduced-motion { display:block; }
}
#preview-controls[hidden] { display:none; }
@container sky-layout (max-width: 420px) {
  .sky-app .controls:has(#panel-review) { width: 100%; gap: 2px; }
  .sky-app .controls:has(#panel-review) .speed-control { position: relative; }
  .sky-app .controls:has(#panel-review) .speed-control::after {
    content: ""; position: absolute; right: 4px; top: calc(50% - 2px);
    width: 4px; height: 4px; border: solid currentColor; border-width: 0 1px 1px 0;
    transform: rotate(45deg); pointer-events: none;
  }
  .sky-app .controls:has(#panel-review) #speed { appearance: none; width: 49px; padding-inline: 2px 10px; font-size: .68rem; }
  .sky-app .observation-nav:has(#panel-review) button { flex: 1 0 44px; padding-inline: 0; font-size: .65rem; }
}
.development-preview {
  margin: 0;
  padding: 8px 16px;
  background: #24314b;
  color: #fff;
  font: .8125rem/1.4 system-ui, sans-serif;
  overflow-wrap: anywhere;
}
.development-preview code { margin-inline-start: .5em; }
.sky-app .clock .development-preview {
  position: static; max-width: 100%; margin-block-start: 3px; padding: 2px 4px;
  border-radius: 4px; background: #24314b; font-size: .61rem;
}
#sky-hold-diagnostics { margin-block-end: 12px; }
#sky-hold-diagnostics summary { padding-block: 9px; cursor: pointer; }
#sky-hold-diagnostics p, #sky-hold-reading { font-size: .72rem; }
#sky-hold-reading { white-space: pre-wrap; overflow-wrap: anywhere; }
#sky-hold-clear { min-height: 44px; }
`;

function exactSiteURL(value, hostname) {
  if (hostname.split(".")[0].length > 63) return false;
  const origin = `https://${hostname}`;
  // Compare the raw value as well: URL normalization can hide credentials,
  // default ports, dot segments, and empty queries or fragments.
  if (value !== origin && value !== origin + "/") return false;
  const url = new URL(value);
  return url.protocol === "https:" && url.hostname === hostname;
}

function previewProfile(env) {
  const { NETLIFY, SITE_NAME, SITE_ID, CONTEXT, PULL_REQUEST, REVIEW_ID, REPOSITORY_URL } = env;
  if (NETLIFY !== "true" || CONTEXT !== "deploy-preview" || PULL_REQUEST !== "true" ||
      !repoURLs.has(REPOSITORY_URL) || !siteName.test(SITE_NAME ?? "") || !siteId.test(SITE_ID ?? "") ||
      SITE_NAME !== env.HOSHIZORA_NETLIFY_SITE_NAME || SITE_ID !== env.HOSHIZORA_NETLIFY_SITE_ID ||
      !prNumber.test(REVIEW_ID ?? "") || !commitId.test(env.COMMIT_REF ?? "") ||
      !deployId.test(env.DEPLOY_ID ?? "")) {
    throw new Error("Deploy Preview metadata or configured Netlify project does not match.");
  }

  const site = SITE_NAME + ".netlify.app";
  const hostname = `deploy-preview-${REVIEW_ID}--${site}`;
  if (!exactSiteURL(env.URL, site) || !exactSiteURL(env.DEPLOY_PRIME_URL, hostname) ||
      !exactSiteURL(env.DEPLOY_URL, `${env.DEPLOY_ID}--${site}`)) {
    throw new Error("Deploy Preview URLs do not match the configured project and PR.");
  }
  return { canonical: `https://${hostname}/`, pr: REVIEW_ID, commit: env.COMMIT_REF };
}

function replaceOne(source, before, after) {
  const first = source.indexOf(before);
  if (first < 0 || source.indexOf(before, first + before.length) >= 0) {
    throw new Error(`Expected exactly one preview build marker: ${before}`);
  }
  return source.slice(0, first) + after + source.slice(first + before.length);
}

function previewAnalytics(source, canonical) {
  // Keep the production implementation and its consent rules shared. Replace
  // only these exact declarations in the generated copy and fail on source drift.
  const values = [
    ["measurement", productionMeasurement, previewMeasurement],
    ["canonical", productionPage, canonical],
    ["cookiePrefix", "hoshizora", "hoshizora_preview"],
    ["cookiePath", "/hoshizora/", "/"],
    ["preferenceKey", "hoshizora.analytics-consent.v1", "hoshizora.preview.analytics-consent.v1"],
    ["handoffKey", "hoshizora.analytics-navigation.v1", "hoshizora.preview.analytics-navigation.v1"],
  ];
  for (const [key, before, after] of values) {
    source = replaceOne(source, `  const ${key} = ${JSON.stringify(before)};`,
      `  const ${key} = ${JSON.stringify(after)};`);
  }
  const urls = source.matchAll(/https?:\/\/[^\s"'`]+/g);
  if (source.includes(productionMeasurement) ||
      Array.from(urls).some(([url]) => new URL(url).origin === productionOrigin)) {
    throw new Error("A production analytics destination remains in the preview bundle.");
  }
  return source;
}

function banner(pr, commit) {
  return `<aside class="development-preview" aria-label="開発プレビュー"><strong>開発プレビュー</strong> · ${pr ? `PR #${pr}` : "PR 対象外"} · commit <code>${commit || "取得なし"}</code></aside>`;
}

function previewHTML(source, buildBanner) {
  // These three documents have line-oriented metadata and hidden schema blocks.
  // Remove production discovery metadata without rewriting their content links.
  source = source
    .replace(/^[ \t]*<div itemprop="(?:publisher|offers)" [^>\n]+>\n(?:[^\n]*\n)*?^[ \t]*<\/div>\n/gm, "")
    .replace(/^[ \t]*<(?:link rel="canonical"|link itemprop="[^"]+"|meta itemprop="[^"]+"|meta name="(?:google-site-verification|robots|twitter:[^"]+)"|meta property="og:[^"]+")[^>\n]*>\n/gm, "")
    .replace(/<(?:body|main)\b[^>]*>/g, (tag) => tag.replace(/ (?:itemprop|itemtype)="[^"]*"| itemscope\b/g, ""));
  if (/(?:google-site-verification\b|\brel=["']canonical|\bproperty=["']og:|\bitemscope\b|\bitemprop=|\bitemtype=)/i.test(source)) {
    throw new Error("Production discovery metadata remains in preview HTML.");
  }
  source = replaceOne(source, '  <meta name="referrer" content="no-referrer">',
    `  <meta name="referrer" content="no-referrer">\n  ${robots}`);
  source = replaceOne(source, "<title>", "<title>開発プレビュー | ");
  // Keep the build badge with the left-side clock, clear of the view controls.
  if (source.includes('class="clock"')) {
    const state = '      <div class="sky-state" id="sky-state"></div>';
    return replaceOne(source, state, `${state}\n      ${buildBanner}`);
  }
  const body = source.match(/<body(?: [^>]+)?>/)?.[0];
  if (!body) throw new Error("Missing preview body.");
  return replaceOne(source, body, `${body}\n  ${buildBanner}`);
}

function previewPrivacy(source) {
  const first = source.indexOf("    <h2>GitHub Pagesによる記録</h2>");
  const last = source.indexOf("    <h2>Cookieとブラウザへの保存</h2>");
  if (first < 0 || last <= first) throw new Error("Cannot locate the preview privacy notice.");
  source = source.slice(0, first) +
    '    <h2>Netlifyによる配信</h2>\n' +
    '    <p>この開発プレビューはNetlifyが配信しています。Netlifyは通信の提供やセキュリティのため、IPアドレスやリクエストに関する情報を処理する場合があります。 <a href="https://www.netlify.com/privacy/" rel="noreferrer">Netlifyのプライバシーポリシー</a></p>\n\n' +
    source.slice(last);
  return replaceOne(source, "利用状況を把握してサービスを改善するため、ご同意いただいた場合にGoogle LLCのGoogle Analytics 4を利用します。",
    `計測の動作検証のため、指定したDeploy Preview URLで同意いただいた場合に、Google LLCの検証用Google Analytics 4（${previewMeasurement}）を利用します。本番サイトの計測データとは分離しています。`);
}

function holdingPage(buildBanner, message) {
  return `<!doctype html>
<html lang="ja">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="${noScriptPolicy}">
  <meta name="referrer" content="no-referrer">
  ${robots}
  <title>開発プレビュー | あの日の星空</title>
</head>
<body>
  ${buildBanner}
  <main><h1>あの日の星空</h1><p>${message}</p></main>
</body>
</html>
`;
}

function buildPreview(env = process.env, root = projectRoot) {
  const output = path.join(root, ".netlify-preview");
  const docs = path.join(root, "docs");
  fs.rmSync(output, { recursive: true, force: true });

  const profile = env.CONTEXT === "deploy-preview" ? previewProfile(env) : null;
  const commit = commitId.test(env.COMMIT_REF ?? "") ? env.COMMIT_REF : "";
  const buildBanner = banner(profile?.pr, commit);
  const staging = fs.mkdtempSync(path.join(root, ".netlify-preview-"));
  try {
    let policy = noScriptPolicy;
    if (profile) {
      fs.cpSync(path.join(docs, "assets"), path.join(staging, "assets"), { recursive: true });
      fs.cpSync(path.join(docs, "licenses"), path.join(staging, "licenses"), { recursive: true });
      const analytics = path.join(staging, "assets/analytics.js");
      fs.writeFileSync(analytics, previewAnalytics(fs.readFileSync(analytics, "utf8"), profile.canonical));
      fs.appendFileSync(path.join(staging, "assets/style.css"), previewStyle);
      const diagnostics = profile.pr === "9" ? addDiagnostics(staging, profile.canonical, replaceOne) : "";
      fs.mkdirSync(path.join(staging, "about"));
      for (const file of ["index.html", "about/index.html", "privacy.html"]) {
        let source = fs.readFileSync(path.join(docs, file), "utf8");
        if (file === "index.html") {
          source = replaceOne(source, "<!-- preview-panel-tab -->",
            '<button type="button" id="panel-review" data-panel="preview-controls" aria-expanded="false" aria-controls="observation-panel" disabled><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6-6 6 6 6m6-12 6 6-6 6"/></svg><span>開発用</span></button>');
          source = replaceOne(source, "<!-- preview-panel-content -->",
            '<div id="preview-controls" hidden>' + diagnostics + discReview + "\n" + meteorReview + "\n" + cometReview + "</div>");
          if (diagnostics) {
            const script = '  <script defer src="assets/sky-hold.js"></script>';
            source = replaceOne(source, script, '  <script defer src="assets/sky-hold-diagnostics.js"></script>\n' + script);
          }
          const csp = source.match(/<meta http-equiv="Content-Security-Policy" content="([^"\r\n]+)">/);
          if (!csp) throw new Error("Cannot preserve the application Content Security Policy.");
          // Send the app policy before HTML to cover injected markup preceding the meta policy.
          policy = csp[1];
        }
        if (file === "privacy.html") source = previewPrivacy(source);
        fs.writeFileSync(path.join(staging, file), previewHTML(source, buildBanner));
      }
    } else {
      fs.writeFileSync(path.join(staging, "index.html"),
        holdingPage(buildBanner, "確認するPull RequestのDeploy Preview URLを開いてください。"));
    }
    fs.writeFileSync(path.join(staging, "404.html"), holdingPage(buildBanner, "ページが見つかりません。"));
    fs.writeFileSync(path.join(staging, "_headers"), headers + `  Content-Security-Policy: ${policy}\n`);
    fs.renameSync(staging, output);
    return output;
  } finally {
    fs.rmSync(staging, { recursive: true, force: true });
  }
}

module.exports = { buildPreview };

if (require.main === module) {
  console.log(`Netlify publish directory: ${buildPreview()}`);
}
