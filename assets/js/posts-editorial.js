/* ==========================================================================
   Ray Posts · Editorial Controller (Index Thread + Individual Article Sheet)
   ========================================================================== */

(function () {
  "use strict";

  const I18N = {
    en: {
      pageTitle: "Ray Posts",
      brandTitle: "Ray Posts",
      homeLink: "← Homepage",
      footerHomeLink: "FANG Changrui · Homepage",
      darkOffLabel: "Dark",
      darkOnLabel: "Light",
      heroTitle: "Posts Thread",
      heroLead:
        "Practical references, tool workflows, and notes on research and everyday computing.",
      tagAxis: "Topic",
      editionAxis: "Language",
      allOption: "All",
      bilingualOption: "Bilingual (EN / 中文)",
      enOnlyOption: "English",
      zhOnlyOption: "Chinese",
      searchPlaceholder: "Filter by title, command, tool, or keyword...",
      sortLabel: "Sort",
      sortUpdated: "Updated",
      sortPublished: "Published",
      sortTitle: "Title",
      resetBtn: "Reset",
      showingCount: function (s, t) {
        return s + " / " + t + (t === 1 ? " post" : " posts");
      },
      editionBilingual: "Bilingual · EN / 中文",
      editionEn: "Edition · English",
      editionZh: "Edition · 中文",
      updatedPrefix: "Updated · ",
      publishedPrefix: "Published · ",
      readPrimaryEn: "Read Post →",
      readPrimaryZh: "Read in 中文 →",
      readAltZh: "中文版 →",
      readAltEn: "English →",
      tagsInlineLabel: "Topic",
      emptyState: "No posts match the active topic, language, and keyword filters.",
      footerNote: "Ray Posts",
      copyLabel: "Copy",
      copiedLabel: "Copied"
    },
    zh: {
      pageTitle: "Ray 专栏与速查",
      brandTitle: "Ray 专栏与速查",
      homeLink: "← 个人主页",
      footerHomeLink: "方昌瑞 · 个人主页",
      darkOffLabel: "夜读",
      darkOnLabel: "日间",
      heroTitle: "Posts Thread",
      heroLead: "围绕日常科研、命令行与效率工具整理的实用速查与技术随笔。",
      tagAxis: "主题分类",
      editionAxis: "语言版本",
      allOption: "全部",
      bilingualOption: "中英双语",
      enOnlyOption: "英文",
      zhOnlyOption: "中文",
      searchPlaceholder: "检索标题、命令、工具名称或关键词...",
      sortLabel: "排序",
      sortUpdated: "最近更新",
      sortPublished: "发布日期",
      sortTitle: "标题排序",
      resetBtn: "重置",
      showingCount: function (s, t) {
        return "共展示 " + s + " / " + t + " 篇文章";
      },
      editionBilingual: "双语 · 中 / 英",
      editionEn: "版本 · English",
      editionZh: "版本 · 中文",
      updatedPrefix: "更新 · ",
      publishedPrefix: "发布 · ",
      readPrimaryEn: "阅读英文版 →",
      readPrimaryZh: "阅读全文 →",
      readAltZh: "中文版 →",
      readAltEn: "English →",
      tagsInlineLabel: "主题",
      emptyState: "没有同时满足当前筛选条件的文章。",
      footerNote: "Ray 专栏与速查",
      copyLabel: "复制",
      copiedLabel: "已复制"
    }
  };

  const TAG_LABELS = {
    Optimization: { en: "Optimization", zh: "优化方法" },
    Landscape: { en: "Landscape", zh: "损失地形" },
    Sharpness: { en: "Sharpness", zh: "平坦度" },
    Tools: { en: "Tools", zh: "效率工具" }
  };

  const htmlEl = document.documentElement;
  const viewMode = document.body.getAttribute("data-posts-view") || "index";
  const darkBtn = document.getElementById("dark-mode-btn");

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function currentTheme() {
    return htmlEl.getAttribute("data-theme") === "dark" ? "dark" : "light";
  }

  function applyTheme(nextTheme) {
    const normalized = nextTheme === "dark" ? "dark" : "light";
    htmlEl.setAttribute("data-theme", normalized);
    try {
      localStorage.setItem("theme", normalized);
      localStorage.setItem("ray-theme-mode", normalized);
    } catch (e) {}
  }

  /* ==========================================================================
     View A: Individual Article Sheet (TOC Spine, Code Copy, Theme/Lang Sync)
     ========================================================================== */
  function bootArticleView() {
    const articleLang = document.body.getAttribute("data-article-lang") === "zh" ? "zh" : "en";
    const dict = I18N[articleLang] || I18N.en;

    function updateArticleDarkBtn() {
      if (!darkBtn) return;
      darkBtn.textContent = currentTheme() === "dark" ? dict.darkOnLabel : dict.darkOffLabel;
    }

    try {
      const savedTheme = localStorage.getItem("theme") || localStorage.getItem("ray-theme-mode");
      applyTheme(savedTheme === "dark" ? "dark" : "light");
    } catch (e) {}
    updateArticleDarkBtn();

    if (darkBtn) {
      darkBtn.addEventListener("click", function () {
        applyTheme(currentTheme() === "dark" ? "light" : "dark");
        updateArticleDarkBtn();
      });
    }

    window.addEventListener("storage", function (e) {
      if ((e.key === "theme" || e.key === "ray-theme-mode") && (e.newValue === "dark" || e.newValue === "light")) {
        htmlEl.setAttribute("data-theme", e.newValue);
        updateArticleDarkBtn();
      }
    });

    document.querySelectorAll("[data-set-site-lang]").forEach(function (link) {
      link.addEventListener("click", function () {
        const chosen = link.getAttribute("data-set-site-lang");
        if (chosen === "en" || chosen === "zh") {
          try {
            localStorage.setItem("ray-site-lang", chosen);
          } catch (e) {}
        }
      });
    });

    /* Build Sticky Left-Spine TOC from H2 headings */
    const proseEl = document.getElementById("article-prose");
    const tocNavEl = document.getElementById("spine-toc-nav");
    const gridEl = document.querySelector(".article-grid");

    if (proseEl && tocNavEl && gridEl) {
      const headings = Array.prototype.slice.call(proseEl.querySelectorAll("h2"));
      if (headings.length < 2) {
        gridEl.classList.add("is-single-col");
      } else {
        headings.forEach(function (h, idx) {
          if (!h.id) {
            h.id = "section-" + (idx + 1);
          }
        });

        tocNavEl.innerHTML = headings
          .map(function (h, idx) {
            return (
              '<a class="spine-toc-link' +
              (idx === 0 ? " is-active" : "") +
              '" href="#' +
              escapeHtml(h.id) +
              '" data-toc-target="' +
              escapeHtml(h.id) +
              '">' +
              escapeHtml(h.textContent.trim()) +
              "</a>"
            );
          })
          .join("");

        const tocLinks = Array.prototype.slice.call(tocNavEl.querySelectorAll(".spine-toc-link"));
        function syncActiveSection() {
          let activeId = headings[0].id;
          const threshold = 115;
          for (let i = 0; i < headings.length; i += 1) {
            if (headings[i].getBoundingClientRect().top <= threshold) {
              activeId = headings[i].id;
            }
          }
          tocLinks.forEach(function (a) {
            a.classList.toggle("is-active", a.getAttribute("data-toc-target") === activeId);
          });
        }

        window.addEventListener("scroll", syncActiveSection, { passive: true });
        syncActiveSection();
      }
    }

    /* Inject Copy buttons on fenced code blocks */
    if (proseEl && navigator.clipboard) {
      proseEl.querySelectorAll("div.highlighter-rouge, figure.highlight").forEach(function (block) {
        const pre = block.querySelector("pre");
        if (!pre) return;
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "code-copy-btn";
        btn.textContent = dict.copyLabel;
        btn.addEventListener("click", function () {
          navigator.clipboard.writeText(pre.innerText).then(function () {
            btn.textContent = dict.copiedLabel;
            btn.classList.add("is-copied");
            setTimeout(function () {
              btn.textContent = dict.copyLabel;
              btn.classList.remove("is-copied");
            }, 1600);
          });
        });
        block.appendChild(btn);
      });
    }
  }

  /* ==========================================================================
     View B: Posts Index Thread (/posts/)
     ========================================================================== */
  function bootIndexView() {
    const rawPosts = Array.isArray(window.POSTS_RAW_DATA) ? window.POSTS_RAW_DATA : [];
    const tagOrder = Array.isArray(window.POST_TAG_ORDER) ? window.POST_TAG_ORDER : [];

    /* Group bilingual posts by translation_key */
    const groupedMap = new Map();
    const entries = [];

    rawPosts.forEach(function (p, idx) {
      const isZh = String(p.lang || "").toLowerCase().startsWith("zh");
      const key = p.translation_key ? "key:" + p.translation_key : "single:" + idx;
      let group = groupedMap.get(key);
      if (!group) {
        group = {
          _idx: entries.length,
          key: key,
          en: null,
          zh: null,
          tags: [],
          publishedAt: p.published_at || "",
          updatedAt: p.updated_at || p.published_at || ""
        };
        groupedMap.set(key, group);
        entries.push(group);
      }
      if (isZh) {
        group.zh = p;
      } else {
        group.en = p;
      }
      (Array.isArray(p.tags) ? p.tags : []).forEach(function (tg) {
        if (!group.tags.includes(tg)) group.tags.push(tg);
      });
      if ((p.updated_at || "") > group.updatedAt) {
        group.updatedAt = p.updated_at;
      }
      if (!group.publishedAt || (p.published_at && p.published_at < group.publishedAt)) {
        group.publishedAt = p.published_at;
      }
    });

    entries.forEach(function (g) {
      if (g.en && g.zh) g.edition = "bilingual";
      else if (g.zh) g.edition = "zh";
      else g.edition = "en";
    });

    const state = {
      lang: "en",
      activeTag: "all",
      activeEdition: "all",
      sortBy: "updatedDesc",
      query: ""
    };

    const params = new URLSearchParams(window.location.search);
    const initialTag = params.get("tag");
    if (initialTag && entries.some((e) => e.tags.includes(initialTag))) {
      state.activeTag = initialTag;
    }

    const tagFiltersEl = document.getElementById("tag-filters");
    const editionFiltersEl = document.getElementById("edition-filters");
    const threadsContainer = document.getElementById("threads-container");
    const resultsCountEl = document.getElementById("results-count");
    const searchInput = document.getElementById("search-input");
    const resetBtn = document.getElementById("reset-filters-btn");
    const langBtns = document.querySelectorAll("[data-lang-btn]");
    const sortBtns = document.querySelectorAll("[data-sort-btn]");

    const brandTitleEl = document.getElementById("brand-title");
    const homeLinkEl = document.getElementById("home-link");
    const heroTitleEl = document.getElementById("hero-title");
    const heroLeadEl = document.getElementById("hero-lead");
    const tagAxisLabelEl = document.getElementById("tag-axis-label");
    const editionAxisLabelEl = document.getElementById("edition-axis-label");
    const sortLabelEl = document.getElementById("sort-label");
    const btnSortUpdatedEl = document.getElementById("btn-sort-updated");
    const btnSortPublishedEl = document.getElementById("btn-sort-published");
    const btnSortTitleEl = document.getElementById("btn-sort-title");
    const footerNoteEl = document.getElementById("footer-note");
    const footerHomeLinkEl = document.getElementById("footer-home-link");

    function t() {
      return I18N[state.lang] || I18N.en;
    }

    function getTagLabel(tagId) {
      const found = TAG_LABELS[tagId];
      return found ? found[state.lang] : tagId;
    }

    function hasAnyActiveFilter() {
      return (
        state.activeTag !== "all" ||
        state.activeEdition !== "all" ||
        state.query.trim() !== ""
      );
    }

    function updateDarkLabel() {
      const dict = t();
      darkBtn.textContent = currentTheme() === "dark" ? dict.darkOnLabel : dict.darkOffLabel;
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
      tagAxisLabelEl.textContent = dict.tagAxis;
      editionAxisLabelEl.textContent = dict.editionAxis;
      searchInput.placeholder = dict.searchPlaceholder;
      sortLabelEl.textContent = dict.sortLabel;
      btnSortUpdatedEl.textContent = dict.sortUpdated;
      btnSortPublishedEl.textContent = dict.sortPublished;
      btnSortTitleEl.textContent = dict.sortTitle;
      resetBtn.textContent = dict.resetBtn;
      footerNoteEl.textContent = dict.footerNote;
      footerHomeLinkEl.textContent = dict.footerHomeLink;

      langBtns.forEach(function (btn) {
        btn.classList.toggle("is-active", btn.getAttribute("data-lang-btn") === state.lang);
      });

      updateDarkLabel();
    }

    function bindAxisRow(containerEl, items, activeValue, attrName, onSelect) {
      containerEl.innerHTML = items
        .map(function (item) {
          return (
            '<button type="button" role="tab" class="axis-tab" ' +
            attrName +
            '="' +
            escapeHtml(item.id) +
            '" aria-selected="' +
            (activeValue === item.id ? "true" : "false") +
            '">' +
            escapeHtml(item.label) +
            '<span class="axis-count">(' +
            item.count +
            ")</span></button>"
          );
        })
        .join("");

      containerEl.querySelectorAll("[" + attrName + "]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          const clicked = btn.getAttribute(attrName);
          onSelect(activeValue === clicked && clicked !== "all" ? "all" : clicked);
        });
      });
    }

    function renderFilterAxes() {
      const dict = t();
      const total = entries.length;

      const presentTags = new Set();
      entries.forEach(function (e) {
        e.tags.forEach(function (tg) {
          presentTags.add(tg);
        });
      });

      const orderedTagIds = [];
      tagOrder.forEach(function (tg) {
        if (presentTags.has(tg)) orderedTagIds.push(tg);
      });
      Array.from(presentTags)
        .sort()
        .forEach(function (tg) {
          if (!orderedTagIds.includes(tg)) orderedTagIds.push(tg);
        });

      const tagItems = [
        { id: "all", label: dict.allOption, count: total },
        ...orderedTagIds.map(function (tg) {
          return {
            id: tg,
            label: getTagLabel(tg),
            count: entries.filter((e) => e.tags.includes(tg)).length
          };
        })
      ];

      bindAxisRow(tagFiltersEl, tagItems, state.activeTag, "data-tag", function (val) {
        state.activeTag = val;
        renderFilterAxes();
        renderPostsList();
      });

      const editionCandidates = [
        {
          id: "bilingual",
          label: dict.bilingualOption,
          count: entries.filter((e) => e.edition === "bilingual").length
        },
        {
          id: "en",
          label: dict.enOnlyOption,
          count: entries.filter((e) => Boolean(e.en)).length
        },
        {
          id: "zh",
          label: dict.zhOnlyOption,
          count: entries.filter((e) => Boolean(e.zh)).length
        }
      ].filter((item) => item.count > 0);

      const editionItems = [{ id: "all", label: dict.allOption, count: total }, ...editionCandidates];

      bindAxisRow(editionFiltersEl, editionItems, state.activeEdition, "data-edition", function (val) {
        state.activeEdition = val;
        renderFilterAxes();
        renderPostsList();
      });

      resetBtn.hidden = !hasAnyActiveFilter();
    }

    function matchesEntry(entry, q) {
      if (state.activeTag !== "all" && !entry.tags.includes(state.activeTag)) {
        return false;
      }
      if (state.activeEdition === "bilingual" && entry.edition !== "bilingual") {
        return false;
      }
      if (state.activeEdition === "en" && !entry.en) {
        return false;
      }
      if (state.activeEdition === "zh" && !entry.zh) {
        return false;
      }
      if (!q) return true;

      const haystack = [
        entry.en && entry.en.title,
        entry.en && entry.en.description,
        entry.en && entry.en.search_text,
        entry.zh && entry.zh.title,
        entry.zh && entry.zh.description,
        entry.zh && entry.zh.search_text,
        entry.tags.join(" ")
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();

      return haystack.includes(q.toLowerCase());
    }

    function pickPrimaryVariant(entry) {
      if (state.lang === "zh") {
        return entry.zh || entry.en;
      }
      return entry.en || entry.zh;
    }

    function renderPostsList() {
      const dict = t();
      const q = state.query.trim();
      const filtered = entries.filter((e) => matchesEntry(e, q)).slice();

      filtered.sort(function (a, b) {
        if (state.sortBy === "titleAsc") {
          const pa = pickPrimaryVariant(a);
          const pb = pickPrimaryVariant(b);
          return String((pa && pa.title) || "").localeCompare(String((pb && pb.title) || ""));
        }
        if (state.sortBy === "publishedDesc") {
          return String(b.publishedAt).localeCompare(String(a.publishedAt)) || a._idx - b._idx;
        }
        return String(b.updatedAt).localeCompare(String(a.updatedAt)) || a._idx - b._idx;
      });

      resultsCountEl.textContent = dict.showingCount(filtered.length, entries.length);
      resetBtn.hidden = !hasAnyActiveFilter();

      if (!filtered.length) {
        threadsContainer.innerHTML = '<p class="empty-state">' + escapeHtml(dict.emptyState) + "</p>";
        return;
      }

      const rowsHtml = filtered
        .map(function (entry) {
          const primary = pickPrimaryVariant(entry);
          const primaryIsZh = primary === entry.zh;
          const leadTag = entry.tags[0] || "Tools";
          const editionText =
            entry.edition === "bilingual"
              ? dict.editionBilingual
              : entry.edition === "zh"
              ? dict.editionZh
              : dict.editionEn;

          const primaryCtaLabel =
            state.lang === "zh"
              ? primaryIsZh
                ? dict.readPrimaryZh
                : dict.readPrimaryEn
              : primaryIsZh
              ? dict.readPrimaryZh
              : dict.readPrimaryEn;

          let secondaryLinkHtml = "";
          if (entry.en && entry.zh) {
            const altVariant = primaryIsZh ? entry.en : entry.zh;
            const altLabel = primaryIsZh ? dict.readAltEn : dict.readAltZh;
            const altLangCode = primaryIsZh ? "en" : "zh";
            secondaryLinkHtml =
              '<a class="entry-secondary-link" href="' +
              escapeHtml(altVariant.url) +
              '" data-set-site-lang="' +
              altLangCode +
              '">' +
              escapeHtml(altLabel) +
              "</a>";
          }

          const tagButtonsHtml = entry.tags
            .map(function (tg) {
              const isAct = state.activeTag === tg ? " is-active" : "";
              return (
                '<button type="button" class="inline-filter-trigger' +
                isAct +
                '" data-inline-tag="' +
                escapeHtml(tg) +
                '">#' +
                escapeHtml(getTagLabel(tg)) +
                "</button>"
              );
            })
            .join("");

          const primaryLangCode = primaryIsZh ? "zh" : "en";

          return (
            '<li class="entry-row">' +
            '<div class="entry-spine">' +
            '<button type="button" class="spine-format" data-inline-tag="' +
            escapeHtml(leadTag) +
            '">' +
            escapeHtml(getTagLabel(leadTag)) +
            "</button>" +
            '<button type="button" class="spine-status" data-inline-edition="' +
            escapeHtml(entry.edition) +
            '">' +
            escapeHtml(editionText) +
            "</button>" +
            '<span class="spine-updated">' +
            escapeHtml(dict.updatedPrefix + entry.updatedAt) +
            "</span>" +
            "</div>" +
            '<div class="entry-main">' +
            '<h2 class="entry-title">' +
            '<a class="entry-link" href="' +
            escapeHtml(primary.url) +
            '" data-set-site-lang="' +
            primaryLangCode +
            '">' +
            escapeHtml(primary.title) +
            "</a>" +
            "</h2>" +
            '<p class="entry-summary">' +
            escapeHtml(primary.description) +
            "</p>" +
            '<div class="entry-taxonomies">' +
            '<div class="tax-group">' +
            '<a class="entry-action-link" href="' +
            escapeHtml(primary.url) +
            '" data-set-site-lang="' +
            primaryLangCode +
            '">' +
            escapeHtml(primaryCtaLabel) +
            "</a>" +
            secondaryLinkHtml +
            "</div>" +
            '<div class="tax-group">' +
            '<span class="tax-group-label">' +
            escapeHtml(dict.tagsInlineLabel) +
            " ·</span>" +
            tagButtonsHtml +
            "</div>" +
            "</div>" +
            "</div>" +
            "</li>"
          );
        })
        .join("");

      threadsContainer.innerHTML = '<ul class="entries-list">' + rowsHtml + "</ul>";

      threadsContainer.querySelectorAll("[data-inline-tag]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          const tg = btn.getAttribute("data-inline-tag");
          state.activeTag = state.activeTag === tg ? "all" : tg;
          renderFilterAxes();
          renderPostsList();
        });
      });

      threadsContainer.querySelectorAll("[data-inline-edition]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          const ed = btn.getAttribute("data-inline-edition");
          state.activeEdition = state.activeEdition === ed ? "all" : ed;
          renderFilterAxes();
          renderPostsList();
        });
      });

      threadsContainer.querySelectorAll("[data-set-site-lang]").forEach(function (link) {
        link.addEventListener("click", function () {
          const chosen = link.getAttribute("data-set-site-lang");
          if (chosen === "en" || chosen === "zh") {
            try {
              localStorage.setItem("ray-site-lang", chosen);
            } catch (e) {}
          }
        });
      });
    }

    function setLang(nextLang) {
      if (nextLang !== "en" && nextLang !== "zh") return;
      state.lang = nextLang;
      try {
        localStorage.setItem("ray-site-lang", nextLang);
      } catch (e) {}
      applyLangChrome();
      renderFilterAxes();
      renderPostsList();
    }

    try {
      const savedLang = localStorage.getItem("ray-site-lang");
      if (savedLang === "en" || savedLang === "zh") {
        state.lang = savedLang;
      }
      const savedTheme = localStorage.getItem("theme") || localStorage.getItem("ray-theme-mode");
      applyTheme(savedTheme === "dark" ? "dark" : "light");
    } catch (e) {}

    langBtns.forEach(function (btn) {
      btn.addEventListener("click", function () {
        setLang(btn.getAttribute("data-lang-btn"));
      });
    });

    darkBtn.addEventListener("click", function () {
      applyTheme(currentTheme() === "dark" ? "light" : "dark");
      updateDarkLabel();
    });

    window.addEventListener("storage", function (e) {
      if ((e.key === "theme" || e.key === "ray-theme-mode") && (e.newValue === "dark" || e.newValue === "light")) {
        htmlEl.setAttribute("data-theme", e.newValue);
        updateDarkLabel();
      }
      if (e.key === "ray-site-lang" && (e.newValue === "en" || e.newValue === "zh")) {
        state.lang = e.newValue;
        applyLangChrome();
        renderFilterAxes();
        renderPostsList();
      }
    });

    sortBtns.forEach(function (btn) {
      btn.addEventListener("click", function () {
        state.sortBy = btn.getAttribute("data-sort-btn");
        sortBtns.forEach(function (b) {
          b.classList.toggle("is-active", b.getAttribute("data-sort-btn") === state.sortBy);
        });
        renderPostsList();
      });
    });

    searchInput.addEventListener("input", function (e) {
      state.query = e.target.value;
      renderPostsList();
    });

    resetBtn.addEventListener("click", function () {
      state.activeTag = "all";
      state.activeEdition = "all";
      state.query = "";
      searchInput.value = "";
      renderFilterAxes();
      renderPostsList();
    });

    applyLangChrome();
    renderFilterAxes();
    renderPostsList();
  }

  if (viewMode === "article") {
    bootArticleView();
  } else {
    bootIndexView();
  }
})();
