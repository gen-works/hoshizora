"use strict";

globalThis.EventTravel = (() => {
  const { events, sources, cometPhotos, leonidsPhoto, leonidsIllustration, meteorViewing } = globalThis.AstronomyEventCatalog;
  const calculate = globalThis.EventObservations;
  const observation = globalThis.Observation;
  const jp = globalThis.HoshizoraJapanese;
  const categories = [[null, "すべて"], ["meteor", "流星群"], ["comet", "彗星"]];
  const phases = { day: "昼", civil: "市民薄明", nautical: "航海薄明", astronomical: "天文薄明", night: "夜" };
  const date = instant => new Date(instant).toISOString().slice(0, 10).replaceAll("-", "/");
  const utcTime = instant => new Date(instant).toISOString().slice(11, 16);
  const range = d => d.storm
    ? `${date(d.start)} ${utcTime(d.start)}〜${utcTime(d.end)}（UTC）`
    : `${date(d.start)}〜${date(d.end)}（UTC）`;
  const rounded = n => Math.round(n) + "°";
  function node(tag, content, className) {
    const item = document.createElement(tag);
    if (content !== undefined) item.textContent = content;
    if (className) item.className = className;
    return item;
  }
  function button(label, action, className = "travel-action") {
    const item = node("button", label, className);
    item.type = "button";
    item.addEventListener("click", action);
    return item;
  }
  function siteName(site) {
    return jp.places[site.nameKey]?.[0] ?? site.id;
  }
  function direction(site, azimuth) {
    return site.kind === "pole" ? jp.polarLabel(globalThis.SkyView.polarBearing(azimuth, site.latitude))
      : jp.directions[Math.round(azimuth / 45) % 8] + " " + rounded(azimuth);
  }
  function local(candidate) {
    const { parts, time, offset } = observation.clockParts(candidate.instant, candidate.site.timeZone);
    return jp.date(parts) + " " + time.slice(0, 5) + " " + offset;
  }
  function proven(detail) {
    if (detail.storm) return "実測・日本の主極大";
    if (detail.shower) return "標準近似・IMO 2027";
    if (detail.event.hold) return "描画保留";
    if (detail.comet.predicted) return "予測・JPL Horizons";
    return detail.comet.photometry === "observed" ? "眼視光度の実測・COBS" : "標準近似・JPLモデル光度";
  }
  function appendPhotoCredit(caption, photo) {
    const credit = node("a", photo.author);
    credit.href = photo.source;
    credit.rel = "noreferrer";
    const license = node("a", photo.license);
    license.href = photo.licenseUrl ?? photo.source;
    license.rel = "noreferrer";
    caption.append(photo.date, " · ", photo.location ?? "撮影地未確認", " · ", credit, " · ", license,
      node("span", (photo.note ?? "観測写真です。") +
        " 肉眼や鑑賞用の描画とは見え方が異なります。配信用に縮小・WebP化。"));
  }

  function imageFigure(asset, caption, { directory, label, dialogLabel, zoomName = label }) {
    const figure = node("figure", undefined, "travel-photo");
    const image = node("img");
    image.alt = asset.alt;
    image.width = asset.width;
    image.height = asset.height;
    image.decoding = "async";
    image.loading = "lazy";
    image.src = `assets/${directory}/${asset.file}`;
    const dialog = node("dialog", undefined, "travel-photo-dialog");
    dialog.setAttribute("aria-label", dialogLabel);
    const close = button(label + "を閉じる", () => dialog.close());
    close.autofocus = true;
    const expanded = node("figure");
    expanded.append(caption.cloneNode(true));
    const enlarge = button(undefined, () => {
      dialog.showModal();
      expanded.prepend(image);
    }, "travel-photo-open");
    enlarge.setAttribute("aria-label", zoomName + "を拡大する");
    enlarge.setAttribute("aria-haspopup", "dialog");
    enlarge.append(image, node("span", label + "を拡大"));
    dialog.append(close, expanded);
    dialog.addEventListener("keydown", event => {
      if (event.key === "Escape") event.stopPropagation();
    });
    dialog.addEventListener("close", () => {
      enlarge.prepend(image);
      enlarge.focus({ preventScroll: true });
    });
    figure.append(enlarge, caption, dialog);
    return figure;
  }

  function photoFigure(photo, predicted) {
    const caption = node("figcaption");
    if (predicted) caption.append(node("strong", "1986年の回帰時の写真。2061年の姿は予測です。 "));
    appendPhotoCredit(caption, photo);
    return imageFigure(photo, caption, {
      directory: "comet-photos", label: "写真", dialogLabel: "彗星の観測写真", zoomName: "観測写真",
    });
  }

  function viewingEstimate(d) {
    const { count, site } = meteorViewing.results[d.event.eventId];
    return {
      amount: count.toLocaleString("ja-JP", { maximumFractionDigits: 1 }),
      reference: `${d.storm ? 2001 : meteorViewing.year}年・${siteName(observation.locations[site])}`,
    };
  }

  function meteorOverview(d) {
    const group = node("div", undefined, "travel-meteor-guide");
    const { shower, storm } = d;
    const hourly = storm
      ? `日本の極大付近の観測記録 · 1時間あたり${storm.hr.toLocaleString("ja-JP")}個超（HR）`
      : `標準極大 · 1時間あたり約${shower.zhr}個（ZHR）`;
    const fireballs = storm?.fireballs ? "日本の主極大では火球も報告されています。"
      : shower.fireballs ? "極大後にも明るい流星・火球の報告があります。" : "";
    const meaning = storm ? "HRは当時の観測記録です。通常年のしし座流星群は標準ZHR約" + shower.zhr + "個です。"
      : "ZHRは空が十分暗く、放射点が天頂にある理想条件での目安です。";
    group.append(node("strong", hourly), node("p", `流星の速さは約${shower.speedKmS} km/s。${fireballs}`),
      node("p", meaning + " 画面内の出現数は鑑賞用の演出で、視野や空の明るさなどで変わります。"));
    const { amount, reference } = viewingEstimate(d);
    group.append(node("strong", `鑑賞用の目安 · 120倍速で実時間1分あたり平均約${amount}個`, "travel-viewing-amount"),
      node("p", `${reference}のおすすめ条件をスマートフォン相当の画面で${meteorViewing.trials}回再現した参考値です。年・地点・空の明るさ・視野や出現間隔によって変わり、見えないこともあります。`));
    return group;
  }

  function create({ current, travel, record }) {
    const get = id => document.getElementById(id);
    const list = get("travel-list"), detailPane = get("travel-detail");
    const scrolling = list.closest(".observation-panel-content");
    const yearInput = get("travel-year");
    const recommend = calculate.create();
    const dates = new Map();
    let timeClass = "special", kind = null, year, observationYear, selected, scroll = 0, returnFocus;
    let request = 0;

    function getDetail(event) {
      const key = event.eventId + "/" + (event.kind === "annual" ? year : "");
      if (!dates.has(key)) {
        if (dates.size >= 64) dates.delete(dates.keys().next().value);
        dates.set(key, calculate.describe(event, year));
      }
      return dates.get(key);
    }

    function screen(pane) {
      for (const element of [list, detailPane]) element.hidden = element !== pane;
      scrolling.scrollTop = pane === list ? scroll : 0;
      if (pane !== list) pane.querySelector("h3")?.focus({ preventScroll: true });
    }

    function renderList() {
      const inClass = events.filter(event => event.kind === timeClass);
      const available = new Set(inClass.map(event => event.phenomenon));
      if (kind && !available.has(kind)) kind = null;
      get("travel-special").setAttribute("aria-pressed", String(timeClass === "special"));
      get("travel-annual").setAttribute("aria-pressed", String(timeClass === "annual"));
      get("travel-year-row").hidden = timeClass !== "annual";
      for (const [index, option] of [...get("travel-filters").children].entries()) {
        const type = categories[index][0];
        option.disabled = type !== null && !available.has(type);
        option.setAttribute("aria-pressed", String(type === kind));
      }
      const rows = inClass.filter(event => !kind || event.phenomenon === kind).map(getDetail);
      if (timeClass === "annual") rows.sort((a, b) => a.peak - b.peak);
      else rows.sort((a, b) => Number(Boolean(b.storm)) - Number(Boolean(a.storm)) || a.start - b.start);
      get("travel-empty").hidden = Boolean(rows.length);
      get("travel-viewing-note").hidden = !rows.some(d => d.shower);
      get("travel-events").replaceChildren(...rows.map(d => {
        const li = node("li");
        const open = button(undefined, () => {
          scroll = scrolling.scrollTop;
          returnFocus = open;
          selected = d;
          detail();
        });
        open.dataset.event = d.event.eventId;
        const timing = d.event.kind === "annual" ? date(d.peak) + "ごろの標準極大（UTC）" : range(d);
        open.append(node("strong", d.title), node("time", timing), node("p", d.event.description));
        if (d.shower) {
          const { amount, reference } = viewingEstimate(d);
          open.append(node("strong", `鑑賞用 約${amount}個／分`, "travel-viewing-rate"),
            node("span", `測定条件 ${reference}`, "travel-viewing-reference"));
        }
        if (d.event.highlight) open.append(node("p", d.event.highlight));
        open.append(node("span", proven(d), "travel-option-meta"));
        li.append(open);
        return li;
      }));
    }

    function detail() {
      const id = ++request;
      const d = selected;
      const heading = node("h3", d.title);
      heading.tabIndex = -1;
      const facts = node("dl");
      const fact = (term, value) => facts.append(node("dt", term), node("dd", value));
      fact("情報区分", proven(d));
      fact(d.comet ? "天体暦の収録期間" : "活動期間", range(d));
      if (d.storm) {
        fact("観測記録", "日本では1時間に1,000個超の報告。主極大は2001年11月19日 03:25ごろ（日本時間）。");
      } else if (d.shower) {
        fact("標準極大・活動量", date(d.peak) + "ごろ（UTC） · 標準ZHR " + d.shower.zhr + " · 速度 " + d.shower.speedKmS + " km/s");
        fact("観測資料にある特徴", d.shower.features);
        fact("標準ZHR", "理想的な空で放射点が天頂にあるときの、1時間あたりの指標です。");
      } else if (!d.event.hold) {
        const observed = d.comet.photometry === "observed";
        const samples = observed
          ? (globalThis.COBSCometPhotometry?.[d.comet.apparitionId] ?? []).map(row => row[1])
          : d.comet.samples.map(row => row[5]);
        const magnitudes = samples.filter(Number.isFinite);
        const span = magnitudes.length
          ? `収録値 ${Math.min(...magnitudes).toFixed(1)}〜${Math.max(...magnitudes).toFixed(1)}等。` : "";
        fact("光度", (observed ? "COBS眼視観測の日別中央値。" : "JPL Horizonsのモデル光度。") + span);
      }
      if (!d.event.hold) {
        fact("観測条件", d.shower ? "空の暗さ、放射点の高さ、極大からの時間差、月明かりを評価します。"
          : "天体の高さ、太陽との角距離、薄明、月明かり、光度を評価します。");
        fact("評価の範囲", "天候・光害は評価に含みません。実際の見え方は現地の状況によって変わります。");
        fact("鑑賞用演出", d.shower ? "流星の出現間隔や軌跡は鑑賞用です。" : "尾の形や長さは鑑賞用です。");
      }
      const links = node("ul");
      for (const source of d.event.sources) {
        const { credit, url } = sources[source];
        const link = node("a", credit);
        link.href = url;
        link.rel = "noreferrer";
        link.target = "_blank";
        const li = node("li");
        li.append(link);
        links.append(li);
      }
      if (d.event.sources.includes("imo2027")) {
        const li = node("li"), link = node("a", "International Meteor Organization");
        link.href = "https://www.imo.net/";
        li.append(link);
        links.append(li);
      }
      const localSource = node("a", "位置データ・鑑賞用演出の詳細");
      localSource.href = d.comet ? "about/index.html#comets" : "about/index.html#meteor-showers";
      const notes = node("details", undefined, "travel-notes");
      notes.append(node("summary", "天文データ・出典・詳細説明"), facts, node("h4", "出典"), links, localSource);
      if (d.storm) {
        const original = node("a", "観測写真を見る");
        original.href = "assets/meteor-photos/" + leonidsPhoto.file;
        const credit = node("p");
        appendPhotoCredit(credit, leonidsPhoto);
        notes.append(node("h4", "2001年しし座流星嵐の観測写真"), original, credit);
      }
      const back = button("‹ 一覧へ", () => {
        request++;
        screen(list);
        returnFocus?.focus({ preventScroll: true });
      });
      const observing = node("section");
      observing.setAttribute("aria-label", "観測条件");
      const photo = d.comet && cometPhotos[d.event.target];
      const intro = photo ? [photoFigure(photo, d.comet.predicted)] : [node("p", range(d))];
      if (d.storm) {
        const caption = node("figcaption");
        caption.append(node("strong", leonidsIllustration.caption), node("span", leonidsIllustration.note));
        intro.push(imageFigure(leonidsIllustration, caption, {
          directory: "meteor-photos", label: "イメージ画像", dialogLabel: "しし座流星嵐のAI生成イメージ",
        }));
      }
      detailPane.replaceChildren(back, heading, ...intro, node("p", d.event.description),
        ...(d.event.highlight ? [node("p", d.event.highlight)] : []),
        ...(d.shower ? [meteorOverview(d)] : []), observing, notes);
      screen(detailPane);
      if (d.event.hold) {
        observing.append(node("p", "光度資料が揃うまで、星空への移動はできません。"));
      } else {
        showObserving(d, observing, id);
      }
    }

    async function showObserving(d, observing, id) {
      const status = node("p", "23地点の空を比較しています…");
      status.setAttribute("role", "status");
      const destination = node("div", undefined, "travel-destination");
      destination.setAttribute("aria-live", "polite");
      const chooser = node("details", undefined, "travel-location-menu");
      chooser.append(node("summary", "観測地点を変更する"));
      chooser.hidden = true;
      let selection;
      const confirm = button("この空を見に行く", () => {
        if (id === request && selection && travel(d, selection)) {
          confirm.disabled = true;
          request++;
          record("astronomy_event_select");
        }
      }, "travel-action travel-confirm");
      confirm.id = "travel-confirm";
      confirm.disabled = true;
      observing.append(status, destination, chooser, confirm);
      let choices;
      try {
        choices = await recommend(d);
      } catch {
        if (id === request) status.textContent = "観測条件を計算できませんでした。一覧から開き直してください。";
        return;
      }
      if (id !== request) return;
      const site = current().site;
      const here = choices.get(site.id);
      const ranked = [...choices.values()].map(result => result.best).filter(Boolean)
        .sort((a, b) => b.score - a.score).slice(0, 3);
      if (!ranked.length) {
        status.textContent = "条件を満たす地点が見つかりませんでした。" + here.reason;
        return;
      }
      status.hidden = true;
      const group = node("fieldset");
      group.append(node("legend", "観測地点を選ぶ"));
      if (!here.best) group.append(node("p", `現在地（${siteName(site)}）では条件を満たしません。${here.reason}`));
      const options = node("ul", undefined, "travel-options");

      function select(candidate) {
        selection = candidate;
        confirm.disabled = false;
        const prefix = candidate === ranked[0] ? "おすすめ観測地点" : "選択した観測地点";
        destination.replaceChildren(node("strong", prefix + " · " + siteName(candidate.site)),
          node("span", "現地 " + local(candidate), "travel-option-meta"));
      }

      function option(candidate) {
        const li = node("li");
        const label = node("label", undefined, "travel-option");
        const radio = node("input");
        radio.type = "radio";
        radio.name = "travel-place";
        radio.checked = candidate === ranked[0];
        radio.addEventListener("change", () => {
          if (radio.checked) select(candidate);
        });
        const body = node("span");
        const prefix = candidate.site.id === site.id ? "現在地" : "おすすめ";
        body.append(node("strong", prefix + " · " + siteName(candidate.site)), node("span", local(candidate), "travel-option-meta"));
        const phase = phases[globalThis.SkyConditions.twilight(candidate.sunHeight)];
        const details = [direction(candidate.site, candidate.azimuth), "高度 " + rounded(candidate.altitude), phase,
          candidate.moon < 0.2 ? "月明かりの影響が小さい" : "月明かりの影響あり"];
        if (candidate.historical) details.push("観測記録のある地域");
        if (d.shower) details.push(candidate.nearPeak ? "極大付近" : "活動期間内");
        if (d.comet) details.push("太陽離角 " + rounded(candidate.elongation), "光度 " + candidate.magnitude.toFixed(1) + "等");
        body.append(node("span", details.join(" · "), "travel-option-meta"));
        label.append(radio, body);
        li.append(label);
        options.append(li);
      }
      if (here.best && !ranked.includes(here.best)) option(here.best);
      for (const candidate of ranked) option(candidate);
      group.append(options);
      chooser.append(group);
      chooser.hidden = false;
      select(ranked[0]);
    }

    function selectClass(next) {
      timeClass = next;
      scroll = 0;
      renderList();
      scrolling.scrollTop = 0;
    }
    get("travel-special").addEventListener("click", () => selectClass("special"));
    get("travel-annual").addEventListener("click", () => selectClass("annual"));
    get("travel-filters").replaceChildren(...categories.map(([type, label]) => button(label, () => {
      kind = type;
      scroll = 0;
      renderList();
      scrolling.scrollTop = 0;
    })));
    yearInput.addEventListener("change", () => {
      const value = Number(yearInput.value);
      const valid = calculate.validYear(value);
      get("travel-year-error").textContent = valid ? "" : `1900〜2100年を指定してください。一覧は${year}年のままです。`;
      yearInput.setAttribute("aria-invalid", String(!valid));
      if (!valid) return;
      year = value;
      scroll = 0;
      renderList();
    });

    function syncYear(value, updateList = true) {
      if (!calculate.validYear(value) || value === observationYear) return;
      observationYear = year = value;
      yearInput.value = String(year);
      yearInput.setAttribute("aria-invalid", "false");
      get("travel-year-error").textContent = "";
      if (updateList && timeClass === "annual") renderList();
    }

    function open(explicit) {
      if (explicit) record("astronomy_event_list_open");
      request++;
      const state = current();
      syncYear(Number(observation.fieldValues(state.instant, state.site.timeZone).date.slice(0, 4)), false);
      renderList();
      screen(list);
    }
    return { open, syncYear };
  }

  return { create };
})();
