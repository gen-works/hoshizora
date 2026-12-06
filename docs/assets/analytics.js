"use strict";

(() => {
  const measurement = "G-MS0MQBBWB9";
  const canonical = "https://gen-works.github.io/hoshizora/";
  const preferenceKey = "hoshizora.analytics-consent.v1";
  const disableKey = `ga-disable-${measurement}`;
  const cookiePrefix = "hoshizora";
  const cookiePath = "/hoshizora/";
  const cookieLifetime = 60 * 24 * 60 * 60;
  const denied = Object.freeze({
    analytics_storage: "denied", ad_storage: "denied",
    ad_user_data: "denied", ad_personalization: "denied",
  });
  let safePage;
  const eventNames = new Set([
    "date_change", "time_change", "location_change", "direction_change",
    "speed_change", "immersive_mode_enter", "guide_toggle",
  ]);
  const panel = document.getElementById("analytics-consent");
  const settings = document.getElementById("analytics-settings");
  const accept = document.getElementById("analytics-accept");
  const reject = document.getElementById("analytics-reject");
  const notice = document.getElementById("analytics-message");

  let choice = null;
  let script = null;
  let tagAttempted = false;
  let ready = false;
  let pageViewSent = false;
  window[disableKey] = true;
  window.HoshizoraAnalytics = Object.freeze({ record });

  function onProduction() {
    return location.href === canonical || location.href === canonical + "index.html";
  }

  function validChoice(value) {
    return value === "granted" || value === "denied";
  }

  function deniedInTab() {
    try {
      return window.sessionStorage.getItem(preferenceKey) === "denied";
    } catch {
      return false;
    }
  }

  function readChoice() {
    if (deniedInTab()) return "denied";
    try {
      const value = localStorage.getItem(preferenceKey);
      return validChoice(value) ? value : null;
    } catch {
      return null;
    }
  }

  function saveChoice(value) {
    try {
      localStorage.setItem(preferenceKey, value);
      if (localStorage.getItem(preferenceKey) !== value) return false;
      if (value === "granted" && deniedInTab()) {
        window.sessionStorage.removeItem(preferenceKey);
        if (deniedInTab()) return false;
      }
      return true;
    } catch {
      return false;
    }
  }

  function pageForAnalytics() {
    const raw = document.referrer;
    let origin = "";
    if (raw) {
      try {
        const referrer = new URL(raw);
        if (referrer.protocol === "https:" || referrer.protocol === "http:") {
          origin = referrer.origin;
        }
      } catch {
        // An absent or invalid HTTP(S) referrer remains empty.
      }
    }

    // Google can fall back to document.referrer for automatic events and empty fields.
    // Replace the ordinary DOM property before third-party code starts. A failed write
    // prevents the tag from starting, rather than letting it see the original URL.
    Object.defineProperty(document, "referrer", {
      value: origin, writable: false, configurable: false,
    });
    if (document.referrer !== origin) throw new Error("Cannot limit the document referrer");

    return Object.freeze({
      page_location: canonical,
      page_title: "あの日の星空",
      ...(origin ? { page_referrer: origin } : {}),
    });
  }

  function gtag() {
    window.dataLayer.push(arguments);
  }

  function clearAnalyticsCookies() {
    // This prefix and host-only path are set below. Leave other site's cookies alone.
    for (const name of [`${cookiePrefix}_ga`, `${cookiePrefix}_ga_${measurement.slice(2)}`]) {
      try {
        document.cookie = `${name}=; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; Path=${cookiePath}; Secure; SameSite=Lax`;
      } catch {
        // Some browsers block all cookie writes, including deletion.
      }
    }
  }

  function stop() {
    window[disableKey] = true;
    ready = false;
    const hadTag = script !== null;
    if (script) {
      script.remove();
      script = null;
    }
    clearAnalyticsCookies();
    return hadTag;
  }

  function loadTag() {
    if (tagAttempted || !onProduction() || choice !== "granted" || readChoice() !== "granted") return;
    tagAttempted = true;
    try {
      safePage = pageForAnalytics();
      window.dataLayer ??= [];
      window[disableKey] = false;
      gtag("consent", "default", { ...denied });
      gtag("consent", "update", { ...denied, analytics_storage: "granted" });
      gtag("set", {
        ...safePage,
        allow_google_signals: false,
        allow_ad_personalization_signals: false,
        ads_data_redaction: true,
        url_passthrough: false,
      });

      const tag = document.createElement("script");
      tag.async = true;
      tag.referrerPolicy = "no-referrer";
      tag.src = `https://www.googletagmanager.com/gtag/js?id=${measurement}`;
      tag.addEventListener("load", () => {
        if (tag !== script || !canMeasure()) return;
        try {
          gtag("js", new Date());
          gtag("config", measurement, {
            ...safePage,
            send_page_view: false,
            allow_google_signals: false,
            allow_ad_personalization_signals: false,
            cookie_prefix: cookiePrefix,
            cookie_path: cookiePath,
            cookie_domain: "none",
            cookie_flags: "SameSite=Lax;Secure",
            cookie_expires: cookieLifetime,
            cookie_update: false,
          });
          if (!pageViewSent) {
            gtag("event", "page_view", { ...safePage, send_to: measurement });
            pageViewSent = true;
          }
          ready = true;
        } catch {
          stop();
        }
      }, { once: true });
      tag.addEventListener("error", () => {
        if (tag === script) stop();
      }, { once: true });
      script = tag;
      document.head.append(tag);
    } catch {
      stop();
    }
  }

  function canMeasure() {
    return onProduction() && !window[disableKey] && choice === "granted" && readChoice() === "granted";
  }

  function record(eventName) {
    if (!ready || !eventNames.has(eventName)) return;
    if (!canMeasure()) {
      recheck();
      return;
    }
    try {
      // The name is the only app-supplied value. No form values or past interactions are kept.
      gtag("event", eventName, { ...safePage, send_to: measurement });
    } catch {
      stop();
    }
  }

  function showPanel(open, focus = false) {
    panel.hidden = !open;
    settings.setAttribute("aria-expanded", String(open));
    if (open && focus) panel.focus();
  }

  function choose(value) {
    // Disable the loaded tag before writing a refusal. A Consent Mode update could itself send a ping.
    const hadTag = value === "denied" && stop();
    const saved = saveChoice(value);
    choice = saved ? value : null;

    if (saved && value === "granted") {
      loadTag();
      notice.textContent = "アクセス解析への同意を保存しました。";
    } else if (saved) {
      notice.textContent = "アクセス解析をオフにしました。";
    } else {
      if (value === "granted") stop();
      if (value === "denied") {
        try { localStorage.removeItem(preferenceKey); } catch { /* Preserve the refusal below. */ }
        try { window.sessionStorage.setItem(preferenceKey, "denied"); } catch { /* Keep this document disabled. */ }
      }
      notice.textContent = "設定を保存できないため、この画面のアクセス解析を停止しました。";
    }
    showPanel(false);
    settings.focus({ preventScroll: true });

    // If a tag has executed, discard its listeners and transport state. Avoid resuming an old grant
    // when a storage error prevents us from clearing it.
    if (hadTag && readChoice() !== "granted") location.reload();
  }

  function recheck() {
    if (choice !== "granted" || (onProduction() && readChoice() === "granted")) return;
    choice = readChoice() === "denied" ? "denied" : null;
    if (stop()) location.reload();
  }

  if (!onProduction()) return;
  settings.hidden = false;
  choice = readChoice();
  if (choice === "granted" && !saveChoice(choice)) choice = null;
  if (choice !== "granted") clearAnalyticsCookies();
  if (choice === "granted") loadTag();
  if (!choice) showPanel(true);

  accept.addEventListener("click", () => choose("granted"));
  reject.addEventListener("click", () => choose("denied"));
  settings.addEventListener("click", () => showPanel(panel.hidden, panel.hidden));
  window.addEventListener("storage", (event) => {
    if (event.key === preferenceKey || event.key === null) recheck();
  });
  window.addEventListener("pageshow", recheck);
  window.addEventListener("hashchange", recheck);
  window.addEventListener("popstate", recheck);
})();
