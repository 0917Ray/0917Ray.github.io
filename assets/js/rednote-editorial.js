/* ==========================================================================
   Ray Rednote · Pure Editorial Analytics Controller
   ========================================================================== */

(function () {
  "use strict";

  const I18N = {
    en: {
      pageTitle: "Ray Rednote Analytics",
      brandTitle: "Ray Rednote",
      homeLink: "← Homepage",
      footerHomeLink: "FANG Changrui · Homepage",
      darkOffLabel: "Dark",
      darkOnLabel: "Light",
      heroTitle: "Rednote Follower Thread",
      profileLabel: "Rednote Profile",
      profileTitle: "Open Rednote (Xiaohongshu) profile",
      heroLead:
        "Daily follower statistics, growth velocity, and milestone timeline for my Rednote (Xiaohongshu) account.",
      metricAxis: "Metric",
      periodAxis: "Period",
      metricTotal: "Total Followers",
      metricDaily: "Daily Growth",
      metricRate: "Growth Rate (%)",
      periodAll: "All",
      period30: "Last 30 Days",
      period7: "Last 7 Days",
      kpiTotal: "Total Followers",
      kpiYesterday: "Yesterday",
      kpi7d: "7-Day Growth",
      kpi30d: "30-Day Growth",
      kpiPeak: "Peak Day",
      kpiRate: "7-Day Avg Rate",
      kpiDays: "Days Tracked",
      loadingStatus: "Loading Rednote follower data...",
      sourceLive: "GitHub Auto-Sync",
      sourceSnapshot: "Same-Origin Snapshot",
      loadedStatus: function (date, days, src) {
        return "Last updated: " + date + " · " + days + " days tracked · " + src;
      },
      chartLibError: function (src) {
        return "Data loaded from " + src + ", but Chart.js is unavailable.";
      },
      loadError: function (msg) {
        return "Failed to load Rednote data: " + msg;
      },
      resetBtn: "Reset",
      downloadBtn: "Download CSV ↓",
      milestonesHeading: "Milestone Timeline",
      milestoneFollowers: function (n) {
        return n + " followers";
      },
      milestoneInitial: function (days) {
        return "Day " + days + " of tracking";
      },
      milestoneDelta: function (days) {
        return "+" + days + " days since previous";
      },
      footerNote: "Ray Rednote Analytics",
      footerProfileLink: "Rednote (Xiaohongshu) Profile ↗"
    },
    zh: {
      pageTitle: "Ray 小红书数据看板",
      brandTitle: "Ray 小红书数据",
      homeLink: "← 个人主页",
      footerHomeLink: "方昌瑞 · 个人主页",
      darkOffLabel: "夜读",
      darkOnLabel: "日间",
      heroTitle: "Rednote Follower Thread",
      profileLabel: "小红书主页",
      profileTitle: "前往小红书个人主页",
      heroLead: "记录小红书账号每日粉丝数量、增长速率与关键里程碑节点的长期数据追踪页。",
      metricAxis: "统计视图",
      periodAxis: "时间范围",
      metricTotal: "总粉丝趋势",
      metricDaily: "每日净增",
      metricRate: "日增长率 (%)",
      periodAll: "全部区间",
      period30: "近 30 天",
      period7: "近 7 天",
      kpiTotal: "当前总粉丝",
      kpiYesterday: "昨日净增",
      kpi7d: "近 7 日净增",
      kpi30d: "近 30 日净增",
      kpiPeak: "单日最高净增",
      kpiRate: "近 7 日均增速",
      kpiDays: "累计记录天数",
      loadingStatus: "正在加载小红书粉丝数据...",
      sourceLive: "GitHub 自动同步源",
      sourceSnapshot: "本站同源快照",
      loadedStatus: function (date, days, src) {
        return "最近更新：" + date + " · 累计记录 " + days + " 天 · " + src;
      },
      chartLibError: function (src) {
        return "已从" + src + "加载数据，但图表库未能加载。";
      },
      loadError: function (msg) {
        return "小红书数据加载失败：" + msg;
      },
      resetBtn: "重置",
      downloadBtn: "导出 CSV ↓",
      milestonesHeading: "粉丝里程碑记录",
      milestoneFollowers: function (n) {
        return n + " 粉丝";
      },
      milestoneInitial: function (days) {
        return "起算第 " + days + " 天达成";
      },
      milestoneDelta: function (days) {
        return "距上一里程碑 +" + days + " 天";
      },
      footerNote: "Ray 小红书数据",
      footerProfileLink: "小红书个人主页 ↗"
    }
  };

  const SAME_ORIGIN_CSV_URL = window.REDNOTE_FALLBACK_CSV || "/backup/rednote-followers-latest.csv";
  const GITHUB_MAIN_API_URL =
    "https://api.github.com/repos/0917Ray/0917Ray.github.io/contents/backup/rednote-followers-latest.csv?ref=main";
  const SHEET_CSV_URL =
    "https://docs.google.com/spreadsheets/d/e/2PACX-1vQUX3jbmcxIjz_VyFAy33PJzbYPVKPVXIEOSMdoy7bqRPOl-y1n-lZe8pkZ55WYwkQaqGEAQ0D_idrc/pub?output=csv";
  const DATA_SOURCES = [
    { url: SAME_ORIGIN_CSV_URL, name: "snapshot", timeout: 4000 },
    { url: GITHUB_MAIN_API_URL, name: "live", timeout: 4500, headers: { Accept: "application/vnd.github.raw+json" } },
    { url: SHEET_CSV_URL, name: "live", timeout: 5000 }
  ];

  const REQUEST_TIMEOUT = 4500;
  const LINE_ANIM_MS = 820;
  const MILESTONE_DELAY_MS = 140;
  const MILESTONE_ANIM_MS = 1200;
  const MIN_DPR = 2;
  const MAX_DPR = 4;
  const numberFormatter = new Intl.NumberFormat("en-US");

  const state = {
    lang: "en",
    chartType: "total",
    period: "all", // "all" | "30" | "7" | "year:2025" ...
    dataLoaded: false,
    sourceKind: "snapshot",
    errorMsg: ""
  };

  let chart = null;
  let chartPixelRatioFrame = null;
  let rawCsvText = "";
  let labels = [];
  let totalData = [];
  let dailyData = [];
  let rateData = [];
  let milestones = [];
  let availableYears = [];

  const htmlEl = document.documentElement;
  const brandTitleEl = document.getElementById("brand-title");
  const homeLinkEl = document.getElementById("home-link");
  const darkBtn = document.getElementById("dark-mode-btn");
  const langBtns = document.querySelectorAll("[data-lang-btn]");

  const heroTitleEl = document.getElementById("hero-title");
  const heroLeadEl = document.getElementById("hero-lead");
  const profileLinkEl = document.getElementById("profile-stat-link");
  const profileLabelEl = document.getElementById("profile-stat-label");
  const profileCountEl = document.getElementById("profile-stat-count");

  const metricAxisLabelEl = document.getElementById("metric-axis-label");
  const periodAxisLabelEl = document.getElementById("period-axis-label");
  const metricOptionsEl = document.getElementById("metric-options");
  const periodOptionsEl = document.getElementById("period-options");

  const statusEl = document.getElementById("rednote-status");
  const resetBtn = document.getElementById("reset-filters-btn");
  const downloadBtn = document.getElementById("download-csv");
  const metricsLedgerEl = document.getElementById("metrics-ledger");
  const milestonesSectionEl = document.getElementById("milestones-section");
  const milestonesHeadingEl = document.getElementById("milestones-heading");
  const milestonesListEl = document.getElementById("milestones-list");

  const footerNoteEl = document.getElementById("footer-note");
  const footerHomeLinkEl = document.getElementById("footer-home-link");
  const footerProfileLinkEl = document.getElementById("footer-profile-link");

  function t() {
    return I18N[state.lang] || I18N.en;
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function prefersReducedMotion() {
    return Boolean(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }

  function clamp(val, min, max) {
    return Math.min(max, Math.max(min, val));
  }

  function easeOutCubic(val) {
    return 1 - Math.pow(1 - val, 3);
  }

  function cssVar(name, fallback) {
    const val = getComputedStyle(htmlEl).getPropertyValue(name).trim();
    return val || fallback;
  }

  function updateDarkLabel() {
    const dict = t();
    const isDark = htmlEl.getAttribute("data-theme") === "dark";
    darkBtn.textContent = isDark ? dict.darkOnLabel : dict.darkOffLabel;
  }

  function hasNonDefaultControls() {
    return state.chartType !== "total" || state.period !== "all";
  }

  function renderStatusLine() {
    const dict = t();
    statusEl.classList.remove("results-status--error");
    if (state.errorMsg) {
      statusEl.textContent = state.errorMsg;
      statusEl.classList.add("results-status--error");
      return;
    }
    if (!state.dataLoaded) {
      statusEl.textContent = dict.loadingStatus;
      return;
    }
    const srcLabel = state.sourceKind === "live" ? dict.sourceLive : dict.sourceSnapshot;
    statusEl.textContent = dict.loadedStatus(labels[labels.length - 1], numberFormatter.format(labels.length), srcLabel);
  }

  function applyLangChrome() {
    const dict = t();
    htmlEl.setAttribute("lang", state.lang === "zh" ? "zh-CN" : "en");
    htmlEl.setAttribute("data-lang", state.lang);
    document.title = dict.pageTitle;
    brandTitleEl.textContent = dict.brandTitle;
    homeLinkEl.textContent = dict.homeLink;
    heroTitleEl.textContent = dict.heroTitle;
    heroLeadEl.textContent = dict.heroLead;
    profileLabelEl.textContent = dict.profileLabel;
    profileLinkEl.title = dict.profileTitle;

    metricAxisLabelEl.textContent = dict.metricAxis;
    periodAxisLabelEl.textContent = dict.periodAxis;
    resetBtn.textContent = dict.resetBtn;
    downloadBtn.textContent = dict.downloadBtn;
    milestonesHeadingEl.textContent = dict.milestonesHeading;

    footerNoteEl.textContent = dict.footerNote;
    footerHomeLinkEl.textContent = dict.footerHomeLink;
    footerProfileLinkEl.textContent = dict.footerProfileLink;

    langBtns.forEach((btn) => {
      btn.classList.toggle("is-active", btn.getAttribute("data-lang-btn") === state.lang);
    });

    updateDarkLabel();
    renderStatusLine();
  }

  function setLang(nextLang) {
    if (nextLang !== "en" && nextLang !== "zh") return;
    state.lang = nextLang;
    try {
      localStorage.setItem("ray-site-lang", nextLang);
    } catch (e) {}
    applyLangChrome();
    renderFilterAxes();
    if (state.dataLoaded) {
      renderMetricsLedger();
      renderMilestonesList();
      drawChart(false);
    }
  }

  function initPreferences() {
    try {
      const savedLang = localStorage.getItem("ray-site-lang");
      if (savedLang === "en" || savedLang === "zh") {
        state.lang = savedLang;
      }

      const savedTheme = localStorage.getItem("theme") || localStorage.getItem("ray-theme-mode");
      const initialTheme = savedTheme === "dark" ? "dark" : "light";
      htmlEl.setAttribute("data-theme", initialTheme);
      localStorage.setItem("theme", initialTheme);
      localStorage.setItem("ray-theme-mode", initialTheme);
    } catch (e) {}

    langBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        setLang(btn.getAttribute("data-lang-btn"));
      });
    });

    darkBtn.addEventListener("click", () => {
      const isDark = htmlEl.getAttribute("data-theme") === "dark";
      const next = isDark ? "light" : "dark";
      htmlEl.setAttribute("data-theme", next);
      try {
        localStorage.setItem("theme", next);
        localStorage.setItem("ray-theme-mode", next);
      } catch (e) {}
      updateDarkLabel();
      if (state.dataLoaded) drawChart(false);
    });

    window.addEventListener("storage", (e) => {
      if ((e.key === "theme" || e.key === "ray-theme-mode") && (e.newValue === "dark" || e.newValue === "light")) {
        htmlEl.setAttribute("data-theme", e.newValue);
        updateDarkLabel();
        if (state.dataLoaded) drawChart(false);
      }
      if (e.key === "ray-site-lang" && (e.newValue === "en" || e.newValue === "zh")) {
        state.lang = e.newValue;
        applyLangChrome();
        renderFilterAxes();
        if (state.dataLoaded) {
          renderMetricsLedger();
          renderMilestonesList();
          drawChart(false);
        }
      }
    });
  }

  function renderFilterAxes() {
    const dict = t();

    const metricItems = [
      { id: "total", label: dict.metricTotal },
      { id: "daily", label: dict.metricDaily },
      { id: "rate", label: dict.metricRate }
    ];
    metricOptionsEl.innerHTML = metricItems
      .map(
        (m) => `
        <button
          type="button"
          role="tab"
          class="axis-tab"
          data-metric="${escapeHtml(m.id)}"
          aria-selected="${state.chartType === m.id ? "true" : "false"}"
        >${escapeHtml(m.label)}</button>
      `
      )
      .join("");

    metricOptionsEl.querySelectorAll("[data-metric]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const chosen = btn.getAttribute("data-metric");
        if (chosen === state.chartType) return;
        state.chartType = chosen;
        renderFilterAxes();
        if (state.dataLoaded) drawChart(true);
      });
    });

    const periodItems = [
      { id: "all", label: dict.periodAll },
      { id: "30", label: dict.period30 },
      { id: "7", label: dict.period7 },
      ...availableYears.map((yr) => ({
        id: "year:" + yr,
        label: state.lang === "zh" ? yr + " 年" : yr
      }))
    ];
    periodOptionsEl.innerHTML = periodItems
      .map(
        (p) => `
        <button
          type="button"
          role="tab"
          class="axis-tab"
          data-period="${escapeHtml(p.id)}"
          aria-selected="${state.period === p.id ? "true" : "false"}"
        >${escapeHtml(p.label)}</button>
      `
      )
      .join("");

    periodOptionsEl.querySelectorAll("[data-period]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const chosen = btn.getAttribute("data-period");
        state.period = chosen === state.period && chosen !== "all" ? "all" : chosen;
        renderFilterAxes();
        if (state.dataLoaded) drawChart(true);
      });
    });

    resetBtn.hidden = !hasNonDefaultControls();
  }

  /* CSV Parsing & Computations */
  function parseCsv(text) {
    const rows = [];
    let row = [];
    let cell = "";
    let inQuotes = false;

    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      const next = text[i + 1];

      if (ch === '"' && inQuotes && next === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (ch === "," && !inQuotes) {
        row.push(cell);
        cell = "";
      } else if ((ch === "\n" || ch === "\r") && !inQuotes) {
        if (ch === "\r" && next === "\n") i += 1;
        row.push(cell);
        rows.push(row);
        row = [];
        cell = "";
      } else {
        cell += ch;
      }
    }
    if (cell || row.length) {
      row.push(cell);
      rows.push(row);
    }
    return rows.filter((r) => r.some((c) => c.trim()));
  }

  function parseFollowerRows(rows) {
    const head = rows[0] || [];
    const dateIdx = head.findIndex((h) => h.trim().toLowerCase() === "date");
    const countIdx = head.findIndex((h) => h.trim().toLowerCase() === "count");
    if (dateIdx === -1 || countIdx === -1) return [];

    return rows
      .slice(1)
      .map((r) => {
        const date = r[dateIdx] ? r[dateIdx].trim() : "";
        const count = parseInt(String(r[countIdx] || "").replace(/,/g, "").trim(), 10);
        return { date, count };
      })
      .filter((item) => item.date && Number.isFinite(item.count));
  }

  function buildMilestones(counts, dates) {
    const maxCount = Math.max(...counts);
    const result = [];
    let prevIndex = 0;

    for (let threshold = 500; threshold <= maxCount; threshold += 500) {
      const idx = counts.findIndex((c) => c >= threshold);
      if (idx !== -1) {
        result.push({
          threshold,
          index: idx,
          date: dates[idx],
          count: counts[idx],
          isFirst: result.length === 0,
          daysSpan: result.length === 0 ? idx + 1 : idx - prevIndex
        });
        prevIndex = idx;
      }
    }
    return result;
  }

  function getYearFromLabel(label) {
    const m = String(label || "").match(/^(\d{4})/);
    return m ? m[1] : "";
  }

  function formatSigned(num) {
    const formatted = numberFormatter.format(Math.abs(num));
    if (num > 0) return "+" + formatted;
    if (num < 0) return "-" + formatted;
    return "0";
  }

  function renderMetricsLedger() {
    const dict = t();
    const latest = totalData[totalData.length - 1];
    const yesterday = totalData.length > 1 ? totalData[totalData.length - 2] : latest;
    const diffYesterday = latest - yesterday;

    const last7 = totalData.slice(-7);
    const last30 = totalData.slice(-30);
    const sum7 = last7.length > 1 ? last7[last7.length - 1] - last7[0] : 0;
    const sum30 = last30.length > 1 ? last30[last30.length - 1] - last30[0] : 0;

    const recentRates = rateData.slice(-Math.min(7, rateData.length)).filter(Number.isFinite);
    const avgRate7 = recentRates.length
      ? recentRates.reduce((a, b) => a + b, 0) / recentRates.length
      : 0;

    const growthOnly = dailyData.slice(1);
    const maxGrowth = growthOnly.length ? Math.max(...growthOnly) : 0;
    const maxIndex = dailyData.findIndex((v, idx) => idx > 0 && v === maxGrowth);
    const maxDate = labels[maxIndex] || labels[labels.length - 1];

    if (profileCountEl) {
      profileCountEl.textContent = numberFormatter.format(latest);
    }

    const cells = [
      { label: dict.kpiTotal, value: numberFormatter.format(latest), primary: true },
      { label: dict.kpiYesterday, value: formatSigned(diffYesterday) },
      { label: dict.kpi7d, value: formatSigned(sum7) },
      { label: dict.kpi30d, value: formatSigned(sum30) },
      { label: dict.kpiPeak, value: "+" + numberFormatter.format(maxGrowth), sub: maxDate },
      { label: dict.kpiRate, value: avgRate7.toFixed(2) + "%" },
      { label: dict.kpiDays, value: numberFormatter.format(labels.length) }
    ];

    metricsLedgerEl.innerHTML = cells
      .map(
        (c) => `
        <div class="metric-cell${c.primary ? " is-primary" : ""}">
          <dt>${escapeHtml(c.label)}</dt>
          <dd>${escapeHtml(c.value)}${c.sub ? `<span class="metric-sub">${escapeHtml(c.sub)}</span>` : ""}</dd>
        </div>
      `
      )
      .join("");
  }

  function renderMilestonesList() {
    const dict = t();
    if (!milestones.length) {
      milestonesSectionEl.hidden = true;
      return;
    }
    milestonesSectionEl.hidden = false;

    const ordered = milestones.slice().reverse();
    milestonesListEl.innerHTML = ordered
      .map((m) => {
        const spanText = m.isFirst ? dict.milestoneInitial(m.daysSpan) : dict.milestoneDelta(m.daysSpan);
        return `
          <li class="milestone-item">
            <span class="milestone-threshold">${escapeHtml(dict.milestoneFollowers(numberFormatter.format(m.threshold)))}</span>
            <span class="milestone-date">${escapeHtml(m.date)}</span>
            <span class="milestone-span">${escapeHtml(spanText)}</span>
          </li>
        `;
      })
      .join("");
  }

  /* Custom Canvas Milestone Plugin */
  function drawMilestoneStem(ctx, x, topY, bottomY, color) {
    const height = bottomY - topY;
    if (height <= 0) return;

    const topHalf = 1.2;
    const bottomHalf = 4.1;

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(x - topHalf, topY);
    ctx.bezierCurveTo(
      x - topHalf * 0.72,
      topY + height * 0.28,
      x - bottomHalf * 0.62,
      topY + height * 0.74,
      x - bottomHalf,
      bottomY
    );
    ctx.lineTo(x + bottomHalf, bottomY);
    ctx.bezierCurveTo(
      x + bottomHalf * 0.62,
      topY + height * 0.74,
      x + topHalf * 0.72,
      topY + height * 0.28,
      x + topHalf,
      topY
    );
    ctx.lineTo(x - topHalf, topY);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    ctx.restore();
  }

  function drawStar(ctx, x, y, radius, color) {
    ctx.save();
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const angle = -Math.PI / 2 + (i * Math.PI) / 5;
      const r = i % 2 === 0 ? radius : radius * 0.45;
      const px = x + Math.cos(angle) * r;
      const py = y + Math.sin(angle) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    ctx.restore();
  }

  function getMilestoneProgress(chartInstance) {
    if (prefersReducedMotion() || !chartInstance.$animateMilestones) return 1;
    const start = chartInstance.$milestoneStart || performance.now();
    const elapsed = performance.now() - start - MILESTONE_DELAY_MS;
    return easeOutCubic(clamp(elapsed / MILESTONE_ANIM_MS, 0, 1));
  }

  function requestMilestoneFrame(chartInstance) {
    if (chartInstance.$milestoneFrame) return;
    chartInstance.$milestoneFrame = requestAnimationFrame(() => {
      chartInstance.$milestoneFrame = null;
      if (chart === chartInstance) chartInstance.draw();
    });
  }

  const milestonePlugin = {
    id: "rednoteMilestones",
    afterDatasetsDraw(chartInstance, _args, pluginOptions) {
      const shownMilestones = (pluginOptions && pluginOptions.milestones) || [];
      if (!shownMilestones.length) return;

      const { ctx, chartArea, scales } = chartInstance;
      const xScale = scales.x;
      const yScale = scales.y;
      const visibleLabels = chartInstance.data.labels || [];
      const progress = getMilestoneProgress(chartInstance);
      const milestoneColor = cssVar("--milestone-color", "#C44D58");
      const milestoneLine = cssVar("--milestone-line", "rgba(196, 77, 88, 0.36)");

      ctx.save();
      shownMilestones.forEach((m) => {
        const visibleIdx = visibleLabels.indexOf(m.date);
        if (visibleIdx === -1) return;

        const x = xScale.getPixelForValue(visibleIdx);
        const y = yScale.getPixelForValue(m.count);
        if (!Number.isFinite(x) || !Number.isFinite(y)) return;

        const targetTopY = y - 1.5;
        const animatedTopY = chartArea.bottom - (chartArea.bottom - targetTopY) * progress;
        drawMilestoneStem(ctx, x, animatedTopY, chartArea.bottom, milestoneLine);

        const labelAlpha = clamp((progress - 0.45) / 0.55, 0, 1);
        if (labelAlpha <= 0) return;

        ctx.save();
        ctx.globalAlpha = labelAlpha;
        drawStar(ctx, x, animatedTopY - 5.5, 5.8, milestoneColor);
        ctx.fillStyle = milestoneColor;
        ctx.font = '600 11px "Sora", -apple-system, BlinkMacSystemFont, sans-serif';
        ctx.textAlign = "center";
        ctx.fillText(numberFormatter.format(m.threshold), x, animatedTopY - 15.5);

        ctx.save();
        ctx.translate(x, chartArea.bottom + 30);
        ctx.rotate(-Math.PI / 4);
        ctx.textAlign = "right";
        ctx.fillText(m.date, 0, 0);
        ctx.restore();
        ctx.restore();
      });
      ctx.restore();

      if (progress < 1) requestMilestoneFrame(chartInstance);
    }
  };

  function getVisibleIndices() {
    if (state.period.startsWith("year:")) {
      const yr = state.period.slice(5);
      const yrIndices = labels
        .map((lbl, idx) => (getYearFromLabel(lbl) === yr ? idx : -1))
        .filter((idx) => idx !== -1);
      if (yrIndices.length) return yrIndices;
    }

    if (state.period === "30" || state.period === "7") {
      const limit = parseInt(state.period, 10);
      const start = Math.max(0, labels.length - limit);
      return labels.slice(start).map((_, offset) => start + offset);
    }

    return labels.map((_, idx) => idx);
  }

  function getChartPixelRatio() {
    return clamp(window.devicePixelRatio || 1, MIN_DPR, MAX_DPR);
  }

  function drawChart(shouldAnimate = true) {
    if (typeof window.Chart !== "function" || !labels.length) return;

    const dict = t();
    const type = state.chartType;
    const fullSeries = type === "total" ? totalData : type === "daily" ? dailyData : rateData;
    const seriesLabel =
      type === "total" ? dict.metricTotal : type === "daily" ? dict.metricDaily : dict.metricRate;

    const visibleIndices = getVisibleIndices();
    const dataSet = visibleIndices.map((i) => fullSeries[i]);
    const shownLabels = visibleIndices.map((i) => labels[i]);
    const localMax = Math.max(...dataSet);
    const baselineValue = type === "rate" ? 0 : Math.floor(Math.min(...dataSet) * 0.95);

    const visibleIndexSet = new Set(visibleIndices);
    const shownMilestones =
      type === "total" ? milestones.filter((m) => visibleIndexSet.has(m.index)) : [];

    const glazeColor = cssVar("--glaze", "#02797C");
    const glazeFill = cssVar("--glaze-fill", "rgba(2, 121, 124, 0.14)");
    const inkMuted = cssVar("--ink-muted", "#60787A");
    const gridColor = cssVar("--chart-grid", "rgba(96, 120, 122, 0.18)");
    const milestoneColor = cssVar("--milestone-color", "#C44D58");
    const tooltipBg = cssVar("--tooltip-bg", "rgba(12, 27, 28, 0.92)");

    const animate = shouldAnimate && !prefersReducedMotion();

    if (chart) chart.destroy();

    chart = new window.Chart(document.getElementById("fansChart"), {
      type: "line",
      data: {
        labels: shownLabels,
        datasets: [
          {
            label: seriesLabel,
            data: animate ? dataSet.map(() => baselineValue) : dataSet,
            borderColor: glazeColor,
            backgroundColor: glazeFill,
            fill: true,
            tension: 0.28,
            borderWidth: 1.75,
            pointRadius: function (ctx) {
              if ((type === "daily" || type === "rate") && ctx.raw === localMax) return 4;
              return 0;
            },
            pointBackgroundColor: function (ctx) {
              if ((type === "daily" || type === "rate") && ctx.raw === localMax) return milestoneColor;
              return glazeColor;
            },
            pointHoverRadius: 5
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        devicePixelRatio: getChartPixelRatio(),
        animation: animate
          ? { duration: LINE_ANIM_MS, easing: "easeOutCubic" }
          : false,
        layout: {
          padding: {
            top: type === "total" ? 18 : 6,
            bottom: shownMilestones.length ? 64 : 4
          }
        },
        plugins: {
          legend: { display: false },
          rednoteMilestones: { milestones: animate ? [] : shownMilestones },
          tooltip: {
            backgroundColor: tooltipBg,
            titleFont: { family: '"Sora", "Noto Sans SC", sans-serif', size: 13, weight: "600" },
            bodyFont: { family: '"Sora", "Noto Sans SC", sans-serif', size: 12 },
            padding: 10,
            cornerRadius: 4,
            callbacks: {
              title: (items) => items[0].label,
              label: (item) => `${item.dataset.label}: ${item.formattedValue}`
            }
          }
        },
        scales: {
          x: {
            ticks: {
              maxTicksLimit: 10,
              color: inkMuted,
              font: { family: '"Sora", sans-serif', size: 12 }
            },
            grid: {
              color: gridColor,
              borderDash: [2, 2],
              tickBorderDash: [2, 2],
              drawTicks: false
            },
            border: {
              color: gridColor,
              dash: [2, 2]
            }
          },
          y: {
            beginAtZero: type === "rate",
            suggestedMin: type === "rate" ? 0 : Math.floor(Math.min(...dataSet) * 0.95),
            suggestedMax: Math.ceil(Math.max(...dataSet) * 1.05),
            ticks: {
              color: inkMuted,
              font: { family: '"Sora", sans-serif', size: 12 }
            },
            grid: {
              color: gridColor,
              borderDash: [2, 2],
              tickBorderDash: [2, 2],
              drawTicks: false
            },
            border: {
              color: gridColor,
              dash: [2, 2]
            }
          }
        }
      },
      plugins: [milestonePlugin]
    });

    if (animate) {
      const chartInstance = chart;
      chartInstance.$animateMilestones = true;
      requestAnimationFrame(() => {
        if (chart !== chartInstance) return;
        chartInstance.data.datasets[0].data = dataSet;
        chartInstance.options.plugins.rednoteMilestones.milestones = shownMilestones;
        chartInstance.$milestoneStart = performance.now();
        chartInstance.$milestoneFrame = null;
        chartInstance.update();
      });
    } else {
      chart.$animateMilestones = false;
    }
  }

  function schedulePixelRatioRefresh() {
    if (!chart || chartPixelRatioFrame) return;
    chartPixelRatioFrame = requestAnimationFrame(() => {
      chartPixelRatioFrame = null;
      if (!chart) return;
      chart.options.devicePixelRatio = getChartPixelRatio();
      chart.resize();
      chart.update("none");
    });
  }

  async function fetchSingleSource(source) {
    const controller = typeof AbortController === "function" ? new AbortController() : null;
    const timeoutMs = source.timeout || REQUEST_TIMEOUT;
    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;

    try {
      const sep = source.url.indexOf("?") === -1 ? "?" : "&";
      const bustUrl = source.name === "live" ? source.url + sep + "_t=" + Math.floor(Date.now() / 60000) : source.url;
      const res = await fetch(bustUrl, {
        cache: "no-store",
        headers: source.headers || undefined,
        signal: controller ? controller.signal : undefined
      });
      if (!res.ok) throw new Error("HTTP " + res.status);
      const text = await res.text();
      if (!text.trim()) throw new Error("Empty CSV");
      return { text, source: source.name };
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  async function fetchCsvData() {
    let lastErr;
    for (const source of DATA_SOURCES) {
      try {
        return await fetchSingleSource(source);
      } catch (err) {
        lastErr = err;
      }
    }
    throw lastErr || new Error("No Rednote CSV source reachable");
  }

  function applyParsedRows(text, sourceKind, animateChart) {
    const rows = parseCsv(text);
    const parsed = parseFollowerRows(rows);
    if (!parsed.length) return false;

    rawCsvText = text;
    state.sourceKind = sourceKind;
    labels = parsed.map((r) => r.date);
    totalData = parsed.map((r) => r.count);
    dailyData = [0];
    rateData = [0];

    for (let i = 1; i < totalData.length; i++) {
      const diff = totalData[i] - totalData[i - 1];
      dailyData.push(diff);
      rateData.push(totalData[i - 1] ? parseFloat(((diff / totalData[i - 1]) * 100).toFixed(2)) : 0);
    }

    milestones = buildMilestones(totalData, labels);
    availableYears = Array.from(new Set(labels.map(getYearFromLabel).filter(Boolean)));

    state.dataLoaded = true;
    downloadBtn.disabled = false;

    renderFilterAxes();
    renderMetricsLedger();
    renderMilestonesList();
    renderStatusLine();

    if (typeof window.Chart !== "function") {
      const dict = t();
      const srcLabel = state.sourceKind === "live" ? dict.sourceLive : dict.sourceSnapshot;
      state.errorMsg = dict.chartLibError(srcLabel);
      renderStatusLine();
      return true;
    }

    drawChart(animateChart);
    return true;
  }

  async function refreshFromLiveBranchIfNewer() {
    try {
      const liveLoaded = await fetchSingleSource({
        url: GITHUB_MAIN_API_URL,
        name: "live",
        timeout: 4500,
        headers: { Accept: "application/vnd.github.raw+json" }
      });
      const liveRows = parseFollowerRows(parseCsv(liveLoaded.text));
      if (!liveRows.length) return;

      const curLastDate = labels[labels.length - 1] || "";
      const curLastCount = totalData[totalData.length - 1];
      const nextLast = liveRows[liveRows.length - 1];

      if (
        liveRows.length > labels.length ||
        nextLast.date > curLastDate ||
        (nextLast.date === curLastDate && nextLast.count !== curLastCount)
      ) {
        applyParsedRows(liveLoaded.text, "live", false);
      } else if (state.sourceKind !== "live") {
        state.sourceKind = "live";
        renderStatusLine();
      }
    } catch (e) {
      // Keep fast same-origin snapshot silently if CDN check fails.
    }
  }

  async function loadData() {
    state.dataLoaded = false;
    state.errorMsg = "";
    downloadBtn.disabled = true;
    renderStatusLine();

    try {
      const loaded = await fetchCsvData();
      if (!applyParsedRows(loaded.text, loaded.source, true)) {
        throw new Error("No valid date/count rows");
      }
      if (loaded.source === "snapshot") {
        refreshFromLiveBranchIfNewer();
      }
    } catch (err) {
      state.errorMsg = t().loadError(err && err.message ? err.message : "Unknown error");
      renderStatusLine();
    }
  }

  function downloadCsv() {
    if (!rawCsvText) return;
    const blob = new Blob([rawCsvText], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const today = new Date().toISOString().slice(0, 10);
    link.href = url;
    link.download = `rednote-followers-${today}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  /* Boot */
  initPreferences();
  applyLangChrome();
  renderFilterAxes();
  loadData();

  resetBtn.addEventListener("click", () => {
    state.chartType = "total";
    state.period = "all";
    renderFilterAxes();
    if (state.dataLoaded) drawChart(true);
  });

  downloadBtn.addEventListener("click", downloadCsv);
  window.addEventListener("resize", schedulePixelRatioRefresh);
})();
