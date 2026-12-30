"use strict";

const fs = require("node:fs");
const path = require("node:path");

function addDiagnostics(staging, canonical, replaceOne) {
  const patch = (name, transform) => {
    const file = path.join(staging, "assets", name);
    fs.writeFileSync(file, transform(fs.readFileSync(file, "utf8")));
  };
  fs.copyFileSync(path.join(__dirname, "sky-hold-diagnostics.js"),
    path.join(staging, "assets", "sky-hold-diagnostics.js"));
  patch("sky-hold.js", source => {
    // Instrument the actual branches in the generated copy, so reporting
    // follows the decision without evaluating a second set of thresholds.
    const changes = [
      ["function absoluteSight(event, previous)", "function absoluteSight(event, previous, reject = () => null)"],
      ["if (hasAccuracy && !goodAccuracy) return null;", 'if (hasAccuracy && !goodAccuracy) return reject("磁気精度が 0〜25° の範囲外");'],
      ["!goodAccuracy) return null;", '!goodAccuracy) return reject(event.absolute === true ? "地球基準の姿勢を計算できず、有効な磁気方位もなし" : "磁気方位または磁気精度が欠損・無効（相対方位は採用しない）");'],
      ["Math.abs(Math.cos(beta * rad)) < .25) return null;", 'Math.abs(Math.cos(beta * rad)) < .25) return reject("端末が垂直に近い、または beta が欠損");'],
      ["if (!bore) return null;", 'if (!bore) return reject("端末姿勢を計算できない");'],
      ['source: "magnetic" } : null;', 'source: "magnetic" } : reject("視線が天頂・足元方向で方位を確定できない");'],
      ['    let state = "off",', '    const diagnostic = globalThis.SkyHoldDiagnostics;\n    const report = (state, message, source) => {\n      diagnostic?.state(state, message, source);\n      status(state, message, source);\n    };\n    let state = "off",'],
      ["setTimeout(() => stop(unavailable), delay)", 'setTimeout(() => {\n        diagnostic?.stop(delay === startupGrace ? "取得・復帰待ちタイムアウト（3.5秒）" : "追従中の信号低下（1.6秒）");\n        stop(unavailable);\n      }, delay)'],
      ["const point = absoluteSight(event, accepted);", 'diagnostic?.receive(event, now);\n      const point = absoluteSight(event, accepted, diagnostic?.reject);'],
      ['if (point.source === "magnetic"', 'diagnostic?.calculated(point);\n      if (point.source === "magnetic"'],
      ["now - sample.time < sampleWindow)) return;", 'now - sample.time < sampleWindow)) {\n        diagnostic?.reject("直近の地球基準イベントを優先");\n        return;\n      }'],
      ["candidate = { ...point, time: now };", 'diagnostic?.reject("同じ基準で向きが近い次のサンプルを待機");\n        candidate = { ...point, time: now };'],
      ["accepted = { ...point, time: now };", "accepted = { ...point, time: now };\n      diagnostic?.accepted(point, confirmed);"],
      ['status(state, "", point.source);', 'report(state, "", point.source);'],
      ["status(state, message);", "report(state, message);"],
      ['if (state !== "off") return stop("手動で見回せます。");', 'if (state !== "off") {\n        diagnostic?.stop("コンパスで明示的に停止");\n        return stop("手動で見回せます。");\n      }\n      diagnostic?.begin();'],
      ['status("off", unavailable);', 'diagnostic?.permission("取得不可（センサー API なし、または非セキュア）");\n        report("off", unavailable);'],
      ['status(state, "端末の方角の利用を確認しています。");', 'diagnostic?.permission("確認中");\n      report(state, "端末の方角の利用を確認しています。");'],
      ['if (sensor.requestPermission && await sensor.requestPermission(true) !== "granted") {\n          throw new Error("Permission denied");\n        }', 'if (sensor.requestPermission) {\n          const result = await sensor.requestPermission(true);\n          if (id === revision) diagnostic?.permission(result === "granted" ? "許可済み" : "拒否");\n          if (result !== "granted") throw new Error("Permission denied");\n        } else diagnostic?.permission("許可要求 API なし（イベント待ち）");'],
      ['if (id === revision) stop("端末の方角の利用が許可されませんでした。手動で見回せます。");', 'if (id === revision) {\n          diagnostic?.permissionError();\n          stop("端末の方角の利用が許可されませんでした。手動で見回せます。");\n        }'],
      ['status(state, "端末の方角を確認中です。端末を少し傾けてください。");', 'report(state, "端末の方角を確認中です。端末を少し傾けてください。");'],
    ];
    for (const [before, after] of changes) source = replaceOne(source, before, after);
    return source;
  });
  patch("app.js", source => replaceOne(source,
    "    guideTarget(milliseconds, bodies, camera, light);",
    "    guideTarget(milliseconds, bodies, camera, light);\n    globalThis.SkyHoldDiagnostics?.painted(orientation);"));
  const html = `<details id="sky-hold-diagnostics" data-origin="${new URL(canonical).origin}" hidden>
    <summary>方位センサー診断</summary>
    <p>再試行すると記録を消去します。値はこのページだけで保持されます。</p>
    <pre id="sky-hold-reading"></pre>
    <button type="button" id="sky-hold-clear">診断をクリア</button>
  </details>`;
  return html;
}

module.exports = { addDiagnostics };
