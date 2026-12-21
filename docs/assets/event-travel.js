"use strict";

globalThis.EventTravel = (() => {
  const { events, sources } = globalThis.AstronomyEventCatalog;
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
  function create({ current, travel, record }) {
    const get = id => document.getElementById(id);
    const list = get("travel-list"), detailPane = get("travel-detail"), conditions = get("travel-conditions");
    const scrolling = list.closest(".observation-panel-content");
    const yearInput = get("travel-year");
    const recommend = calculate.create();
    const dates = new Map();
    let timeClass = "special", kind = null, year, selected, scroll = 0, returnFocus;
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
      for (const element of [list, detailPane, conditions]) element.hidden = element !== pane;
      scrolling.scrollTop = pane === list ? scroll : 0;
      if (pane !== list) pane.querySelector("h3")?.focus({ preventScroll: true });
    }

    function renderList() {
      get("travel-special").setAttribute("aria-pressed", String(timeClass === "special"));
      get("travel-annual").setAttribute("aria-pressed", String(timeClass === "annual"));
      get("travel-year-row").hidden = timeClass !== "annual";
      for (const [index, option] of [...get("travel-filters").children].entries()) {
        option.setAttribute("aria-pressed", String(categories[index][0] === kind));
      }
      const rows = events.filter(event => event.kind === timeClass && (!kind || event.phenomenon === kind)).map(getDetail);
      if (timeClass === "annual") rows.sort((a, b) => a.peak - b.peak);
      else rows.sort((a, b) => Number(Boolean(b.storm)) - Number(Boolean(a.storm)) || a.start - b.start);
      get("travel-empty").hidden = Boolean(rows.length);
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
        open.append(node("strong", d.title), node("time", timing), node("p", d.event.description),
          node("p", d.event.highlight), node("span", proven(d), "travel-option-meta"));
        li.append(open);
        return li;
      }));
    }

    function detail() {
      request++;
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
      detailPane.replaceChildren(button("‹ 一覧へ", () => { screen(list); returnFocus?.focus({ preventScroll: true }); }),
        heading, node("p", d.event.description), node("p", d.event.highlight), facts, node("h4", "出典"), links, localSource);
      if (!d.event.hold) {
        const choose = button("観測条件を選ぶ", chooseSite, "travel-action travel-confirm");
        choose.id = "travel-choose";
        heading.after(choose);
      }
      screen(detailPane);
    }

    async function chooseSite() {
      const id = ++request;
      const d = selected;
      const heading = node("h3", d.title);
      heading.tabIndex = -1;
      const status = node("p", "23地点の空を比較しています…");
      status.setAttribute("role", "status");
      conditions.replaceChildren(button("‹ 詳細へ", detail), heading, status);
      screen(conditions);
      let choices;
      try {
        choices = await recommend(d);
      } catch {
        if (id === request) status.textContent = "観測条件を計算できませんでした。詳細へ戻って再度お試しください。";
        return;
      }
      if (id !== request) return;
      const site = current().site;
      const here = choices.get(site.id);
      const alternatives = [...choices.values()].map(result => result.best)
        .filter(candidate => candidate && candidate.site.id !== site.id).sort((a,b) => b.score - a.score).slice(0, 3);
      status.textContent = "天候・光害は評価に含みません。実際の見え方は現地の状況によって変わります。";
      const group = node("fieldset");
      group.append(node("legend", "観測地点を選ぶ"));
      const options = node("ul", undefined, "travel-options");
      let selection;
      const confirm = button("この空を見に行く", () => {
        if (selection && travel(d, selection)) {
          confirm.disabled = true;
          request++;
          record("astronomy_event_select");
        }
      }, "travel-action travel-confirm");
      confirm.id = "travel-confirm";
      confirm.disabled = true;
      if (!here.best) group.append(node("p", `現在地（${siteName(site)}）では条件を満たしません。${here.reason}`));
      function option(candidate, isCurrent) {
        const li = node("li");
        const label = node("label", undefined, "travel-option");
        const radio = node("input");
        radio.type = "radio";
        radio.name = "travel-place";
        radio.addEventListener("change", () => {
          if (radio.checked) { selection = candidate; confirm.disabled = false; }
        });
        const body = node("span");
        const prefix = isCurrent ? "現在地" : "おすすめ";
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
      if (here.best) option(here.best, true);
      for (const candidate of alternatives) option(candidate, false);
      group.append(options);
      if (!options.childElementCount) group.append(node("p", "条件を満たす地点が見つかりませんでした。"));
      conditions.append(group, confirm);
    }

    function selectClass(next) {
      timeClass = next;
      if (next === "annual" && kind === "comet") kind = null;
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

    function open(explicit) {
      if (explicit) record("astronomy_event_list_open");
      request++;
      if (!year) {
        const state = current();
        year = Number(observation.fieldValues(state.instant, state.site.timeZone).date.slice(0, 4));
        yearInput.value = String(year);
      }
      renderList();
      screen(list);
    }
    return { open };
  }

  return { create };
})();
