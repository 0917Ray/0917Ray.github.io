/* ==========================================================================
   Ray Reading Notes · 3-Axis Editorial Controller (Topic × Format × Status)
   ========================================================================== */

(function () {
  "use strict";

  const I18N = {
    en: {
      pageTitle: "Ray Reading Notes",
      brandTitle: "Ray Reading Notes",
      homeLink: "← Homepage",
      footerHomeLink: "FANG Changrui · Homepage",
      darkOffLabel: "Dark",
      darkOnLabel: "Light",
      heroTitle: "Reading Notes Thread",
      starLabel: "GitHub Stars",
      starTitle: "View and star 0917Ray/Reading_Notes on GitHub",
      heroLead:
        "Systematic LaTeX notes on textbooks, courses, and technical tutorials, continuously updated alongside my research.",
      topicAxis: "Topic",
      formatAxis: "Format",
      statusAxis: "Status",
      allOption: "All",
      searchPlaceholder: "Filter by title, author, course, or keyword...",
      sortLabel: "Sort",
      sortUpdated: "Updated",
      sortTitle: "Title",
      resetBtn: "Reset",
      showingCount: function (s, t) {
        return s + " / " + t + " notes";
      },
      syncChecking: "Checking GitHub updates...",
      syncDone: "Synced with GitHub",
      statusPrefix: "Status · ",
      updatedPrefix: "Updated · ",
      openNotes: "Read Notes (GitHub) ↗",
      openSource: "Course / Book Source ↗",
      topicsInlineLabel: "Topic",
      emptyState: "No reading notes match the active topic, format, status, and keyword filters.",
      footerNote: "Ray Reading Notes"
    },
    zh: {
      pageTitle: "Ray 读书与课程笔记",
      brandTitle: "Ray 读书笔记",
      homeLink: "← 个人主页",
      footerHomeLink: "方昌瑞 · 个人主页",
      darkOffLabel: "夜读",
      darkOnLabel: "日间",
      heroTitle: "Reading Notes Thread",
      starLabel: "GitHub Stars",
      starTitle: "前往 GitHub 查看或 Star 0917Ray/Reading_Notes",
      heroLead: "围绕经典教材、前沿课程与技术专题系统整理的 LaTeX 笔记，随日常科研持续增补更新。",
      topicAxis: "研究领域",
      formatAxis: "笔记类型",
      statusAxis: "整理进度",
      allOption: "全部",
      searchPlaceholder: "检索书名、作者、学校课程或核心主题...",
      sortLabel: "排序",
      sortUpdated: "最近更新",
      sortTitle: "标题排序",
      resetBtn: "重置",
      showingCount: function (s, t) {
        return "共展示 " + s + " / " + t + " 份笔记";
      },
      syncChecking: "正在同步 GitHub 更新时间...",
      syncDone: "已同步 GitHub 最新提交",
      statusPrefix: "进度 · ",
      updatedPrefix: "更新 · ",
      openNotes: "打开笔记仓库 ↗",
      openSource: "原书 / 课程主页 ↗",
      topicsInlineLabel: "领域",
      emptyState: "没有同时满足当前筛选条件的读书或课程笔记。",
      footerNote: "Ray 读书笔记"
    }
  };

  const TOPIC_TAXONOMY = [
    { id: "Optimization", en: "Optimization", zh: "优化方法" },
    { id: "Statistics", en: "Statistics", zh: "数理统计" },
    { id: "Machine Learning", en: "Machine Learning", zh: "机器学习" },
    { id: "LLM", en: "LLM", zh: "大语言模型" },
    { id: "RL", en: "RL", zh: "强化学习" },
    { id: "Systems", en: "Systems", zh: "训练系统" },
    { id: "Theory", en: "Theory", zh: "理论基础" }
  ];

  const FORMAT_TAXONOMY = [
    { id: "Textbook", en: "Textbook", zh: "教材笔记" },
    { id: "Course", en: "Course", zh: "课程讲义" },
    { id: "Tutorial", en: "Tutorial", zh: "专题教程" }
  ];

  const STATUS_TAXONOMY = [
    { id: "updating", en: "Updating", zh: "持续更新" },
    { id: "completed", en: "Completed", zh: "已完结" },
    { id: "planned", en: "Planned", zh: "计划整理" }
  ];

  const REPOSITORY = "0917Ray/Reading_Notes";
  const REPO_API_URL = "https://api.github.com/repos/" + REPOSITORY;
  const API_BASE = "https://api.github.com/repos/" + REPOSITORY + "/commits?per_page=1&path=";
  const FALLBACK_STARS = 122;
  const CACHE_TTL = 15 * 60 * 1000;
  const REQUEST_TIMEOUT = 8000;

  const rawNotes = Array.isArray(window.READING_NOTES_DATA) ? window.READING_NOTES_DATA : [];
  const notes = rawNotes.map((item, idx) => ({
    ...item,
    _idx: idx,
    topics: Array.isArray(item.topics) ? item.topics : [],
    format: item.format || "Textbook",
    status: item.status || "updating",
    effectiveDate: item.updated_at || "",
    effectiveCommitUrl: item.updated_url || item.notes_url || ""
  }));

  const state = {
    lang: "en",
    activeTopics: new Set(),
    activeFormats: new Set(),
    activeStatuses: new Set(),
    sortBy: "updatedDesc",
    query: "",
    syncState: "idle"
  };

  const htmlEl = document.documentElement;
  const topicFiltersEl = document.getElementById("topic-filters");
  const formatFiltersEl = document.getElementById("format-filters");
  const statusFiltersEl = document.getElementById("status-filters");
  const threadsContainer = document.getElementById("threads-container");
  const resultsCountEl = document.getElementById("results-count");
  const syncStatusEl = document.getElementById("sync-status");
  const searchInput = document.getElementById("search-input");
  const resetBtn = document.getElementById("reset-filters-btn");
  const darkBtn = document.getElementById("dark-mode-btn");
  const langBtns = document.querySelectorAll("[data-lang-btn]");
  const sortBtns = document.querySelectorAll("[data-sort-btn]");

  const brandTitleEl = document.getElementById("brand-title");
  const homeLinkEl = document.getElementById("home-link");
  const heroTitleEl = document.getElementById("hero-title");
  const heroLeadEl = document.getElementById("hero-lead");
  const repoStarLinkEl = document.getElementById("repo-star-link");
  const repoStarLabelEl = document.getElementById("repo-star-label");
  const repoStarCountEl = document.getElementById("repo-star-count");
  const topicAxisLabelEl = document.getElementById("topic-axis-label");
  const formatAxisLabelEl = document.getElementById("format-axis-label");
  const statusAxisLabelEl = document.getElementById("status-axis-label");
  const sortLabelEl = document.getElementById("sort-label");
  const btnSortUpdatedEl = document.getElementById("btn-sort-updated");
  const btnSortTitleEl = document.getElementById("btn-sort-title");
  const footerNoteEl = document.getElementById("footer-note");
  const footerHomeLinkEl = document.getElementById("footer-home-link");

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

  function formatIsoDate(iso) {
    if (!iso) return "";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso).slice(0, 10);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    return `${yyyy}-${mm}-${dd}`;
  }

  function getTopicLabel(id) {
    const found = TOPIC_TAXONOMY.find((item) => item.id === id);
    return found ? found[state.lang] : id;
  }

  function getFormatLabel(id) {
    const found = FORMAT_TAXONOMY.find((item) => item.id === id);
    return found ? found[state.lang] : id;
  }

  function getStatusLabel(id) {
    const found = STATUS_TAXONOMY.find((item) => item.id === id);
    return found ? found[state.lang] : id;
  }

  function toggleMultiSelect(selectedSet, clickedId) {
    if (!clickedId || clickedId === "all") {
      selectedSet.clear();
      return;
    }
    if (selectedSet.has(clickedId)) {
      selectedSet.delete(clickedId);
    } else {
      selectedSet.add(clickedId);
    }
  }

  function hasAnyActiveFilter() {
    return (
      state.activeTopics.size > 0 ||
      state.activeFormats.size > 0 ||
      state.activeStatuses.size > 0 ||
      state.query.trim() !== ""
    );
  }

  function updateDarkLabel() {
    const dict = t();
    const isDark = htmlEl.getAttribute("data-theme") === "dark";
    darkBtn.textContent = isDark ? dict.darkOnLabel : dict.darkOffLabel;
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
    if (repoStarLabelEl) repoStarLabelEl.textContent = dict.starLabel;
    if (repoStarLinkEl) repoStarLinkEl.title = dict.starTitle;
    topicAxisLabelEl.textContent = dict.topicAxis;
    formatAxisLabelEl.textContent = dict.formatAxis;
    statusAxisLabelEl.textContent = dict.statusAxis;
    searchInput.placeholder = dict.searchPlaceholder;
    sortLabelEl.textContent = dict.sortLabel;
    btnSortUpdatedEl.textContent = dict.sortUpdated;
    btnSortTitleEl.textContent = dict.sortTitle;
    resetBtn.textContent = dict.resetBtn;
    footerNoteEl.textContent = dict.footerNote;
    footerHomeLinkEl.textContent = dict.footerHomeLink;

    langBtns.forEach((btn) => {
      btn.classList.toggle("is-active", btn.getAttribute("data-lang-btn") === state.lang);
    });

    if (state.syncState === "synced") {
      syncStatusEl.textContent = dict.syncDone;
    } else if (state.syncState === "checking") {
      syncStatusEl.textContent = dict.syncChecking;
    } else {
      syncStatusEl.textContent = "";
    }

    updateDarkLabel();
  }

  function setLang(nextLang) {
    if (nextLang !== "en" && nextLang !== "zh") return;
    state.lang = nextLang;
    try {
      localStorage.setItem("ray-site-lang", nextLang);
    } catch (e) {}
    applyLangChrome();
    renderFilterAxes();
    renderNotesList();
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
    });

    window.addEventListener("storage", (e) => {
      if ((e.key === "theme" || e.key === "ray-theme-mode") && (e.newValue === "dark" || e.newValue === "light")) {
        htmlEl.setAttribute("data-theme", e.newValue);
        updateDarkLabel();
      }
      if (e.key === "ray-site-lang" && (e.newValue === "en" || e.newValue === "zh")) {
        state.lang = e.newValue;
        applyLangChrome();
        renderFilterAxes();
        renderNotesList();
      }
    });

    sortBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        state.sortBy = btn.getAttribute("data-sort-btn");
        sortBtns.forEach((b) => {
          b.classList.toggle("is-active", b.getAttribute("data-sort-btn") === state.sortBy);
        });
        renderNotesList();
      });
    });
  }

  function bindAxisRow(containerEl, items, selectedSet, attrName, onToggle) {
    containerEl.innerHTML = items
      .map((item) => {
        const isSelected = item.id === "all" ? selectedSet.size === 0 : selectedSet.has(item.id);
        return `
        <button
          type="button"
          role="tab"
          class="axis-tab"
          ${attrName}="${escapeHtml(item.id)}"
          aria-selected="${isSelected ? "true" : "false"}"
        >
          ${escapeHtml(item.label)}<span class="axis-count">(${item.count})</span>
        </button>
      `;
      })
      .join("");

    containerEl.querySelectorAll("[" + attrName + "]").forEach((btn) => {
      btn.addEventListener("click", () => {
        onToggle(btn.getAttribute(attrName));
      });
    });
  }

  function renderFilterAxes() {
    const dict = t();
    const total = notes.length;

    const presentTopicIds = new Set();
    notes.forEach((n) => n.topics.forEach((tp) => presentTopicIds.add(tp)));
    const topicItems = [
      { id: "all", label: dict.allOption, count: total },
      ...TOPIC_TAXONOMY.filter((tp) => presentTopicIds.has(tp.id)).map((tp) => ({
        id: tp.id,
        label: tp[state.lang],
        count: notes.filter((n) => n.topics.includes(tp.id)).length
      }))
    ];
    bindAxisRow(topicFiltersEl, topicItems, state.activeTopics, "data-topic", (clicked) => {
      toggleMultiSelect(state.activeTopics, clicked);
      renderFilterAxes();
      renderNotesList();
    });

    const presentFormats = new Set(notes.map((n) => n.format));
    const formatItems = [
      { id: "all", label: dict.allOption, count: total },
      ...FORMAT_TAXONOMY.filter((f) => presentFormats.has(f.id)).map((f) => ({
        id: f.id,
        label: f[state.lang],
        count: notes.filter((n) => n.format === f.id).length
      }))
    ];
    bindAxisRow(formatFiltersEl, formatItems, state.activeFormats, "data-format", (clicked) => {
      toggleMultiSelect(state.activeFormats, clicked);
      renderFilterAxes();
      renderNotesList();
    });

    const presentStatuses = new Set(notes.map((n) => n.status));
    const statusItems = [
      { id: "all", label: dict.allOption, count: total },
      ...STATUS_TAXONOMY.filter((s) => presentStatuses.has(s.id)).map((s) => ({
        id: s.id,
        label: s[state.lang],
        count: notes.filter((n) => n.status === s.id).length
      }))
    ];
    bindAxisRow(statusFiltersEl, statusItems, state.activeStatuses, "data-status", (clicked) => {
      toggleMultiSelect(state.activeStatuses, clicked);
      renderFilterAxes();
      renderNotesList();
    });

    resetBtn.hidden = !hasAnyActiveFilter();
  }

  function matchesNote(note, q) {
    if (
      state.activeTopics.size > 0 &&
      !note.topics.some((tp) => state.activeTopics.has(tp))
    ) {
      return false;
    }
    if (state.activeFormats.size > 0 && !state.activeFormats.has(note.format)) {
      return false;
    }
    if (state.activeStatuses.size > 0 && !state.activeStatuses.has(note.status)) {
      return false;
    }
    if (!q) return true;

    const authorNames = Array.isArray(note.authors) ? note.authors.map((a) => a.name).join(" ") : "";
    const haystack = [
      note.title,
      note.title_zh,
      note.short_title,
      note.eyebrow,
      note.format,
      note.institution_en,
      note.institution_zh,
      authorNames,
      note.description_en,
      note.description_zh,
      note.topics.join(" ")
    ]
      .join(" ")
      .toLowerCase();

    return haystack.includes(q.toLowerCase());
  }

  function renderAuthorsHtml(authors) {
    if (!Array.isArray(authors) || !authors.length) return "";
    return authors
      .map((a) => {
        if (a.url) {
          return `<a href="${escapeHtml(a.url)}" target="_blank" rel="noopener">${escapeHtml(a.name)}</a>`;
        }
        return `<span>${escapeHtml(a.name)}</span>`;
      })
      .join(" · ");
  }

  function renderNotesList() {
    const dict = t();
    const q = state.query.trim();

    const filtered = notes.filter((n) => matchesNote(n, q)).slice();

    filtered.sort((a, b) => {
      if (state.sortBy === "titleAsc") {
        return String(a.title || "").localeCompare(String(b.title || ""));
      }
      const ta = a.effectiveDate ? new Date(a.effectiveDate).getTime() : 0;
      const tb = b.effectiveDate ? new Date(b.effectiveDate).getTime() : 0;
      return tb - ta || a._idx - b._idx;
    });

    resultsCountEl.textContent = dict.showingCount(filtered.length, notes.length);
    resetBtn.hidden = !hasAnyActiveFilter();

    if (!filtered.length) {
      threadsContainer.innerHTML = `<p class="empty-state">${escapeHtml(dict.emptyState)}</p>`;
      return;
    }

    const rowsHtml = filtered
      .map((note) => {
        const displayTitle = state.lang === "zh" && note.title_zh ? note.title_zh : note.title;
        const displayInst = state.lang === "zh" ? note.institution_zh || note.eyebrow : note.institution_en || note.eyebrow;
        const displayDesc = state.lang === "zh" ? note.description_zh || note.description_en : note.description_en || note.description_zh;
        const hasFigure = Boolean(note.cover_image && String(note.cover_image).trim());
        const updatedLabel = formatIsoDate(note.effectiveDate);

        const topicButtonsHtml = note.topics
          .map((topicId) => {
            const isAct = state.activeTopics.has(topicId) ? " is-active" : "";
            return `<button type="button" class="inline-filter-trigger${isAct}" data-inline-topic="${escapeHtml(topicId)}">#${escapeHtml(getTopicLabel(topicId))}</button>`;
          })
          .join("");

        const sourceLinkHtml = note.source_url
          ? `<a class="entry-secondary-link" href="${escapeHtml(note.source_url)}" target="_blank" rel="noopener">${escapeHtml(dict.openSource)}</a>`
          : "";

        const figureHtml = hasFigure
          ? `<a class="entry-user-figure" href="${escapeHtml(note.notes_url)}" target="_blank" rel="noopener">
               <img src="${escapeHtml(note.cover_image)}" alt="${escapeHtml(note.title)}" loading="lazy">
             </a>`
          : "";

        const updatedInner = note.effectiveCommitUrl
          ? `<a href="${escapeHtml(note.effectiveCommitUrl)}" target="_blank" rel="noopener">${escapeHtml(dict.updatedPrefix + updatedLabel)}</a>`
          : escapeHtml(dict.updatedPrefix + updatedLabel);

        return `
          <li class="entry-row${hasFigure ? " has-figure" : ""}">
            <div class="entry-spine">
              <button type="button" class="spine-format" data-inline-format="${escapeHtml(note.format)}">${escapeHtml(getFormatLabel(note.format))}</button>
              <button type="button" class="spine-status" data-inline-status="${escapeHtml(note.status)}">${escapeHtml(dict.statusPrefix + getStatusLabel(note.status))}</button>
              <span class="spine-updated">${updatedInner}</span>
            </div>

            <div class="entry-main">
              <h2 class="entry-title">
                <a class="entry-link" href="${escapeHtml(note.notes_url)}" target="_blank" rel="noopener">
                  ${escapeHtml(displayTitle)}
                </a>
              </h2>
              <p class="entry-authors">${renderAuthorsHtml(note.authors)}</p>
              <p class="entry-affiliation">${escapeHtml(displayInst)}</p>
              <p class="entry-summary">${escapeHtml(displayDesc)}</p>

              <div class="entry-taxonomies">
                <div class="tax-group">
                  <a class="entry-action-link" href="${escapeHtml(note.notes_url)}" target="_blank" rel="noopener">${escapeHtml(dict.openNotes)}</a>
                  ${sourceLinkHtml}
                </div>
                <div class="tax-group">
                  <span class="tax-group-label">${escapeHtml(dict.topicsInlineLabel)} ·</span>
                  ${topicButtonsHtml}
                </div>
              </div>
            </div>

            ${figureHtml}
          </li>
        `;
      })
      .join("");

    threadsContainer.innerHTML = `<ul class="entries-list">${rowsHtml}</ul>`;

    threadsContainer.querySelectorAll("[data-inline-topic]").forEach((btn) => {
      btn.addEventListener("click", () => {
        toggleMultiSelect(state.activeTopics, btn.getAttribute("data-inline-topic"));
        renderFilterAxes();
        renderNotesList();
      });
    });

    threadsContainer.querySelectorAll("[data-inline-format]").forEach((btn) => {
      btn.addEventListener("click", () => {
        toggleMultiSelect(state.activeFormats, btn.getAttribute("data-inline-format"));
        renderFilterAxes();
        renderNotesList();
      });
    });

    threadsContainer.querySelectorAll("[data-inline-status]").forEach((btn) => {
      btn.addEventListener("click", () => {
        toggleMultiSelect(state.activeStatuses, btn.getAttribute("data-inline-status"));
        renderFilterAxes();
        renderNotesList();
      });
    });
  }

  /* Live GitHub Commit Sync with 15-min localStorage Cache */
  function readCache(path) {
    try {
      const cached = JSON.parse(localStorage.getItem("reading-note:" + path));
      if (cached && cached.date) {
        cached.fresh = Boolean(cached.cachedAt && Date.now() - cached.cachedAt < CACHE_TTL);
        return cached;
      }
    } catch (e) {}
    return null;
  }

  function writeCache(path, val) {
    try {
      localStorage.setItem("reading-note:" + path, JSON.stringify(val));
    } catch (e) {}
  }

  async function syncSingleNote(note) {
    const path = note.github_path;
    if (!path) return false;

    const cached = readCache(path);
    if (cached && cached.fresh) {
      note.effectiveDate = cached.date;
      if (cached.url) note.effectiveCommitUrl = cached.url;
      return true;
    }

    const controller = typeof AbortController === "function" ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), REQUEST_TIMEOUT) : null;

    try {
      const res = await fetch(API_BASE + encodeURIComponent(path), {
        headers: {
          Accept: "application/vnd.github+json",
          "X-GitHub-Api-Version": "2022-11-28"
        },
        cache: "no-store",
        signal: controller ? controller.signal : undefined
      });
      if (!res.ok) throw new Error("HTTP " + res.status);
      const commits = await res.json();
      const latest = commits && commits[0];
      const date =
        (latest && latest.commit && latest.commit.committer && latest.commit.committer.date) ||
        (latest && latest.commit && latest.commit.author && latest.commit.author.date);
      if (!date) throw new Error("Missing commit date");

      note.effectiveDate = date;
      if (latest.html_url) note.effectiveCommitUrl = latest.html_url;
      writeCache(path, { date: date, url: latest.html_url || "", cachedAt: Date.now() });
      return true;
    } catch (err) {
      if (cached && cached.date) {
        note.effectiveDate = cached.date;
        if (cached.url) note.effectiveCommitUrl = cached.url;
      }
      return false;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  function syncGithubUpdates() {
    state.syncState = "checking";
    syncStatusEl.textContent = t().syncChecking;

    Promise.allSettled(notes.map((n) => syncSingleNote(n))).then((results) => {
      const anyFresh = results.some((r) => r.status === "fulfilled" && r.value === true);
      state.syncState = anyFresh ? "synced" : "idle";
      syncStatusEl.textContent = anyFresh ? t().syncDone : "";
      renderNotesList();
    });
  }

  async function syncRepoStars() {
    if (!repoStarCountEl) return;
    const cacheKey = "reading-notes:repo-stars";

    try {
      const cached = JSON.parse(localStorage.getItem(cacheKey));
      if (cached && typeof cached.stars === "number") {
        repoStarCountEl.textContent = String(cached.stars);
        if (cached.cachedAt && Date.now() - cached.cachedAt < CACHE_TTL) {
          return;
        }
      } else {
        repoStarCountEl.textContent = String(FALLBACK_STARS);
      }
    } catch (e) {
      repoStarCountEl.textContent = String(FALLBACK_STARS);
    }

    const controller = typeof AbortController === "function" ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), REQUEST_TIMEOUT) : null;

    try {
      const res = await fetch(REPO_API_URL, {
        headers: {
          Accept: "application/vnd.github+json",
          "X-GitHub-Api-Version": "2022-11-28"
        },
        cache: "no-store",
        signal: controller ? controller.signal : undefined
      });
      if (!res.ok) throw new Error("HTTP " + res.status);
      const repoData = await res.json();
      if (repoData && typeof repoData.stargazers_count === "number") {
        repoStarCountEl.textContent = String(repoData.stargazers_count);
        try {
          localStorage.setItem(
            cacheKey,
            JSON.stringify({ stars: repoData.stargazers_count, cachedAt: Date.now() })
          );
        } catch (e) {}
      }
    } catch (err) {
      // Keep cached or fallback star count silently
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  /* Boot */
  initPreferences();
  applyLangChrome();
  renderFilterAxes();
  renderNotesList();
  syncRepoStars();
  syncGithubUpdates();

  searchInput.addEventListener("input", (e) => {
    state.query = e.target.value;
    renderNotesList();
  });

  resetBtn.addEventListener("click", () => {
    state.activeTopics.clear();
    state.activeFormats.clear();
    state.activeStatuses.clear();
    state.query = "";
    searchInput.value = "";
    renderFilterAxes();
    renderNotesList();
  });
})();
