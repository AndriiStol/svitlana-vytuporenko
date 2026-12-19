(function () {
  "use strict";

  /* ======================================================================
     Booking quiz: "З чим ви хочете працювати?"
     Pure helpers (buildMessage / buildLinks) are exposed for isolated tests;
     all DOM work is skipped when #quiz is absent.
     ====================================================================== */

  var TG_BASE = "https://t.me/VSV977";
  var WA_BASE = "https://wa.me/380965565431";

  // topic ids (order matches the chips in booking.html)
  var TOPIC_IDS = [
    "anxiety", "depression", "trauma", "burnout", "stress", "inter", "intra",
    "parents", "family", "career", "teen", "cognitive", "personal"
  ];
  var WHO_IDS = ["self", "teen", "family"];
  var CHANNEL_IDS = ["tg", "wa", "call"];

  function fill(tpl, vars) {
    return String(tpl === undefined || tpl === null ? "" : tpl).replace(/\{(\w+)\}/g, function (m, k) {
      return vars && vars[k] !== undefined ? String(vars[k]) : m;
    });
  }

  /**
   * Build the ready-to-send message in the chosen language.
   * @param {"uk"|"he"} lang
   * @param {Object} dict  I18N dictionary for that language
   * @param {{topics?: string[], who?: string, channel?: string, name?: string}} answers
   */
  function buildMessage(lang, dict, answers) {
    dict = dict || {};
    answers = answers || {};
    var name = String(answers.name || "").replace(/\s+/g, " ").trim();
    var raw = Array.isArray(answers.topics) ? answers.topics : [];
    var picked = raw.filter(function (id) { return TOPIC_IDS.indexOf(id) !== -1; });
    var just = raw.indexOf("just") !== -1 || picked.length === 0;
    var topicText = just
      ? dict.msg_just
      : picked.map(function (id) { return dict["mt_" + id]; }).join(", ");
    var who = WHO_IDS.indexOf(answers.who) !== -1 ? answers.who : "self";
    var channel = CHANNEL_IDS.indexOf(answers.channel) !== -1 ? answers.channel : "tg";

    var parts = [dict.msg_greeting];
    if (name) parts.push(fill(dict.msg_name, { name: name }));
    parts.push(dict.msg_intro);
    parts.push(fill(dict.msg_topics, { topics: topicText }));
    parts.push(fill(dict.msg_for, { who: dict["mw_" + who] }));
    parts.push(fill(dict.msg_channel, { channel: dict["mc_" + channel] }));
    parts.push(dict.msg_closing);
    return parts.join(" ");
  }

  /** Build messenger links with the exact message prefilled. */
  function buildLinks(message) {
    var encoded = encodeURIComponent(message || "");
    return {
      telegram: TG_BASE + "?text=" + encoded,
      whatsapp: WA_BASE + "?text=" + encoded
    };
  }

  var api = {
    buildMessage: buildMessage,
    buildLinks: buildLinks,
    TOPIC_IDS: TOPIC_IDS.slice(),
    WHO_IDS: WHO_IDS.slice(),
    CHANNEL_IDS: CHANNEL_IDS.slice()
  };
  if (typeof window !== "undefined") window.SvitlanaBooking = api;

  if (typeof document === "undefined") return;
  var quiz = document.getElementById("quiz");
  if (!quiz) return;

  var site = window.SvitlanaSite || {};
  function t(key) {
    if (typeof site.t === "function") return site.t(key);
    var dict = typeof site.getDict === "function" ? site.getDict("uk") : {};
    return dict[key] || "";
  }

  var reduceMotion = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);

  var state = {
    step: 1,
    topics: ["just"],
    who: "self",
    channel: "tg",
    name: "",
    message: ""
  };

  var els = {
    steps: Array.prototype.slice.call(quiz.querySelectorAll(".qz-steps__item")),
    panels: Array.prototype.slice.call(quiz.querySelectorAll(".qz-step")),
    topics: Array.prototype.slice.call(quiz.querySelectorAll(".topic")),
    whoInputs: Array.prototype.slice.call(quiz.querySelectorAll('input[name="qz-who"]')),
    channelInputs: Array.prototype.slice.call(quiz.querySelectorAll('input[name="qz-channel"]')),
    name: document.getElementById("qzName"),
    error: document.getElementById("qzError"),
    preview: document.getElementById("quizPreview"),
    tg: document.getElementById("quizTg"),
    wa: document.getElementById("quizWa"),
    call: document.getElementById("quizCall"),
    copy: document.getElementById("quizCopy"),
    copyLabel: document.getElementById("quizCopyLabel"),
    edit: document.getElementById("quizEdit"),
    reset: document.getElementById("quizReset"),
    live: document.getElementById("quizLive")
  };

  var copyTimer = null;

  /* ---------- steps & panels ---------- */
  function panelFor(step) {
    for (var i = 0; i < els.panels.length; i++) {
      if (Number(els.panels[i].getAttribute("data-step")) === step) return els.panels[i];
    }
    return null;
  }

  function showStep(step, moveFocus) {
    state.step = step;
    els.panels.forEach(function (p) {
      var active = Number(p.getAttribute("data-step")) === step;
      if (active) p.removeAttribute("hidden");
      else p.setAttribute("hidden", "");
    });
    els.steps.forEach(function (item) {
      var n = Number(item.getAttribute("data-step"));
      item.classList.toggle("is-current", n === step);
      item.classList.toggle("is-done", n < step);
    });
    if (step === 4) buildAndRender();
    if (moveFocus) {
      var panel = panelFor(step);
      var title = panel ? panel.querySelector(".qz-step__title") : null;
      if (title) {
        try { title.focus({ preventScroll: false }); } catch (e) { title.focus(); }
      }
    }
  }

  /* ---------- topics (multi-select, "just" is exclusive) ---------- */
  function syncTopicsUI() {
    els.topics.forEach(function (btn) {
      var id = btn.getAttribute("data-topic");
      var pressed = state.topics.indexOf(id) !== -1;
      btn.setAttribute("aria-pressed", pressed ? "true" : "false");
      btn.classList.toggle("is-selected", pressed);
    });
    if (state.topics.length && els.error) els.error.setAttribute("hidden", "");
  }

  function toggleTopic(id) {
    if (id === "just") {
      state.topics = ["just"];
    } else {
      var next = state.topics.filter(function (x) { return x !== "just"; });
      var idx = next.indexOf(id);
      if (idx === -1) next.push(id);
      else next.splice(idx, 1);
      state.topics = next;
    }
    syncTopicsUI();
  }

  function showTopicError() {
    if (!els.error) return;
    els.error.removeAttribute("hidden");
    var first = els.topics[0];
    if (first) first.focus();
  }

  /* ---------- radio reads ---------- */
  function readRadios(name, fallback) {
    var input = quiz.querySelector('input[name="' + name + '"]:checked');
    return input ? input.value : fallback;
  }

  /* ---------- result ---------- */
  function setCopyLabel(key, copied) {
    if (!els.copyLabel) return;
    els.copyLabel.setAttribute("data-i18n", key);
    els.copyLabel.textContent = t(key);
    if (els.copy) els.copy.classList.toggle("is-copied", !!copied);
  }

  function applyPreferred() {
    var map = [["tg", els.tg], ["wa", els.wa], ["call", els.call]];
    map.forEach(function (pair) {
      var el = pair[1];
      if (!el) return;
      var preferred = pair[0] === state.channel;
      el.classList.toggle("is-preferred", preferred);
      // messenger buttons that are not the chosen channel become quiet outlines
      el.classList.toggle("is-muted", !preferred && pair[0] !== "call");
    });
  }

  function buildAndRender() {
    state.who = readRadios("qz-who", "self");
    state.channel = readRadios("qz-channel", "tg");
    state.name = els.name ? els.name.value : "";
    var lang = typeof site.getLang === "function" ? site.getLang() : "uk";
    var dict = typeof site.getDict === "function" ? site.getDict(lang) : null;
    if (!dict) return;
    state.message = buildMessage(lang, dict, state);
    var links = buildLinks(state.message);
    if (els.preview) els.preview.textContent = state.message;
    if (els.tg) els.tg.setAttribute("href", links.telegram);
    if (els.wa) els.wa.setAttribute("href", links.whatsapp);
    if (els.call) els.call.setAttribute("href", "tel:+380965565431");
    applyPreferred();
    if (els.copy) els.copy.classList.remove("is-copied");
    if (els.copyLabel) {
      els.copyLabel.setAttribute("data-i18n", "quiz_copy");
      els.copyLabel.textContent = t("quiz_copy");
    }
    if (copyTimer) { clearTimeout(copyTimer); copyTimer = null; }
  }

  /* ---------- clipboard ---------- */
  function announce(key) {
    if (!els.live) return;
    els.live.textContent = "";
    els.live.textContent = t(key);
  }

  function copyOk() {
    setCopyLabel("quiz_copied", true);
    announce("quiz_copied");
    if (copyTimer) clearTimeout(copyTimer);
    copyTimer = setTimeout(function () {
      setCopyLabel("quiz_copy", false);
      copyTimer = null;
    }, 2400);
  }

  function copyFail() {
    setCopyLabel("quiz_copy", false);
    announce("quiz_copy_fail");
  }

  function fallbackCopy(text) {
    var ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.top = "-1000px";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    var ok = false;
    try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
    document.body.removeChild(ta);
    if (ok) copyOk(); else copyFail();
  }

  function copyMessage() {
    if (!state.message) return;
    var text = state.message;
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      navigator.clipboard.writeText(text).then(copyOk, function () { fallbackCopy(text); });
    } else {
      fallbackCopy(text);
    }
  }

  /* ---------- reset ---------- */
  function restart(silent) {
    state.topics = ["just"];
    state.who = "self";
    state.channel = "tg";
    state.name = "";
    state.message = "";
    els.whoInputs.forEach(function (inp) { inp.checked = inp.value === "self"; });
    els.channelInputs.forEach(function (inp) { inp.checked = inp.value === "tg"; });
    if (els.name) els.name.value = "";
    if (els.error) els.error.setAttribute("hidden", "");
    if (els.live) els.live.textContent = "";
    if (copyTimer) { clearTimeout(copyTimer); copyTimer = null; }
    syncTopicsUI();
    showStep(1, !silent);
  }

  /* ---------- events ---------- */
  els.topics.forEach(function (btn) {
    btn.addEventListener("click", function () {
      toggleTopic(btn.getAttribute("data-topic"));
    });
  });

  quiz.querySelectorAll("[data-next]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var from = Number(btn.getAttribute("data-next"));
      if (from === 1 && state.topics.length === 0) { showTopicError(); return; }
      showStep(from + 1, true);
    });
  });

  quiz.querySelectorAll("[data-back]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var from = Number(btn.getAttribute("data-back"));
      if (els.error) els.error.setAttribute("hidden", "");
      showStep(Math.max(1, from - 1), true);
    });
  });

  quiz.querySelectorAll("[data-build]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      if (state.topics.length === 0) { showStep(1, true); showTopicError(); return; }
      showStep(4, true);
    });
  });

  if (els.name) {
    els.name.addEventListener("keydown", function (e) {
      if (e.key === "Enter") {
        e.preventDefault();
        if (state.topics.length === 0) { showStep(1, true); showTopicError(); return; }
        showStep(4, true);
      }
    });
  }

  if (els.copy) els.copy.addEventListener("click", copyMessage);

  if (els.edit) {
    els.edit.addEventListener("click", function () {
      showStep(1, true);
    });
  }

  if (els.reset) {
    els.reset.addEventListener("click", function () {
      restart(false);
    });
  }

  document.addEventListener("site:langchange", function () {
    if (state.step === 4) {
      buildAndRender();
    } else {
      if (copyTimer) { clearTimeout(copyTimer); copyTimer = null; }
      if (els.copy) els.copy.classList.remove("is-copied");
      if (els.copyLabel) {
        els.copyLabel.setAttribute("data-i18n", "quiz_copy");
        els.copyLabel.textContent = t("quiz_copy");
      }
    }
    if (els.live) els.live.textContent = "";
  });

  // initial paint
  restart(true);
})();
