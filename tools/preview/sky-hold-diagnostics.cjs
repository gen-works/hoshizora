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
      ["function absoluteSight(event, previous, useMagnetic = initialMagneticSight)", "function absoluteSight(event, previous, useMagnetic = initialMagneticSight, reject = () => null)"],
      ["if (Number.isFinite(accuracy) && !validAccuracy(accuracy)) return null;", 'if (Number.isFinite(accuracy) && !validAccuracy(accuracy)) return reject("磁気精度が 0〜25° の範囲外");'],
      ['    let state = "off",', '    const diagnostic = globalThis.SkyHoldDiagnostics;\n    const report = (state, message, source) => {\n      diagnostic?.state(state, message, source);\n      status(state, message, source);\n    };\n    let state = "off",'],
      ["        stop(unavailable);", '        diagnostic?.stop(delay === startupGrace ? "取得・復帰待ちタイムアウト（3.5秒）" : "追従中の有効信号の途絶（1.6秒）");\n        stop(unavailable);'],
      ["const point = absoluteSight(event, accepted, sample => useMagnetic(sample, now));", 'diagnostic?.receive(event, now);\n      const point = absoluteSight(event, accepted, sample => useMagnetic(sample, now), diagnostic?.reject);'],
      ["      const confirmed = agrees", "      diagnostic?.calculated(point);\n      const confirmed = agrees"],
      ['if (point === keepEarth) return;', 'if (point === keepEarth) {\n        diagnostic?.reject("直近の地球基準イベントを優先");\n        return;\n      }'],
      ['if (!reading) return null;', 'if (!reading) return diagnostic?.reject("端末姿勢が欠損または無効") ?? null;'],
      ['if (magnetic && !sameStream(magnetic, reading)) return null;', 'if (magnetic && !sameStream(magnetic, reading)) return diagnostic?.reject("別の姿勢系列を無視") ?? null;'],
      ['!continuous(magnetic, reading))) {', '!continuous(magnetic, reading))) {\n        diagnostic?.magneticLoss("姿勢系列の途絶・不連続");'],
      ['now - magnetic.anchorTime >= maxUncalibrated) {', 'now - magnetic.anchorTime >= maxUncalibrated) {\n        diagnostic?.magneticLoss("磁北との照合から30秒経過");'],
      ['Math.abs(difference) > 25) {', 'Math.abs(difference) > 25) {\n        diagnostic?.magneticLoss("磁北とのずれが大きく再取得が必要");'],
      ['if (reading.offset === undefined && (!reading.vertical || !magnetic)) return null;', 'if (reading.offset === undefined && (!reading.vertical || !magnetic)) {\n        return diagnostic?.reject(reading.vertical ? "端末が垂直に近い・磁北基準が未確立" : "磁気方位または磁気精度が欠損・無効") ?? null;\n      }'],
      ["candidate = { ...point, time: now };", 'diagnostic?.reject("同じ基準で向きが近い次のサンプルを待機");\n        candidate = { ...point, time: now };'],
      ["      magnetic = point.reference;", '      if (point.reference) diagnostic?.magnetic(point.reference, magnetic);\n      else if (magnetic) diagnostic?.magneticLoss("地球基準へ切り替え");\n      magnetic = point.reference;\n      diagnostic?.accepted(point, confirmed);'],
      ["      cancelTimeout();\n      loseMagnetic();", '      cancelTimeout();\n      if (magnetic) diagnostic?.magneticLoss(state === "off" ? "追従を停止" : "画面を離れたため再取得");\n      loseMagnetic();'],
      ['status(state, "", point.source);', 'report(state, "", point.source);'],
      ["status(state, message);", "report(state, message);"],
      ['if (state !== "off") return stop("手動で見回せます。");', 'if (state !== "off") {\n        diagnostic?.stop("コンパスで明示的に停止");\n        return stop("手動で見回せます。");\n      }\n      diagnostic?.begin();'],
      ['status("off", unavailable);', 'diagnostic?.permission("取得不可（センサー API なし、または非セキュア）");\n        report("off", unavailable);'],
      ['status(state, "端末の方角の利用を確認しています。");', 'diagnostic?.permission("確認中");\n      report(state, "端末の方角の利用を確認しています。");'],
      ['if (sensor.requestPermission && await sensor.requestPermission(true) !== "granted") {\n          throw new Error("Permission denied");\n        }', 'if (sensor.requestPermission) {\n          const result = await sensor.requestPermission(true);\n          if (id === revision) diagnostic?.permission(result === "granted" ? "許可済み" : "拒否");\n          if (result !== "granted") throw new Error("Permission denied");\n        } else diagnostic?.permission("許可要求 API なし（イベント待ち）");'],
      ['if (id === revision) stop("端末の方角の利用が許可されませんでした。手動で見回せます。");', 'if (id === revision) {\n          diagnostic?.permissionError();\n          stop("端末の方角の利用が許可されませんでした。手動で見回せます。");\n        }'],
      ['status(state, "端末の方角を確認中です。" + placeFlat);', 'report(state, "端末の方角を確認中です。" + placeFlat);'],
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
