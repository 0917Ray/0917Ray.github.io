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
      copiedLabel: "Copied",
      copyBibLabel: "Copy BibTeX",
      copiedBibLabel: "Copied BibTeX",
      showBibLabel: "View BibTeX",
      hideBibLabel: "Hide BibTeX",
      showingPapersCount: function (s, t) {
        return s + " / " + t + (t === 1 ? " paper" : " papers");
      },
      activeFilterPrefix: "Filtered by · "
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
      copiedLabel: "已复制",
      copyBibLabel: "复制 BibTeX",
      copiedBibLabel: "已复制 BibTeX",
      showBibLabel: "查看 BibTeX",
      hideBibLabel: "收起 BibTeX",
      showingPapersCount: function (s, t) {
        return "共展示 " + s + " / " + t + " 篇论文";
      },
      activeFilterPrefix: "当前筛选 · "
    }
  };

  const PAPER_TOPIC_LABELS = {
    "Entropy Minimization": { en: "Entropy Minimization", zh: "熵最小化" },
    "Online Stream": { en: "Online Stream", zh: "在线流式适应" },
    "Single-Sample": { en: "Single-Sample", zh: "单样本适应" },
    "Stability & Anti-Forgetting": { en: "Stability & Anti-Forgetting", zh: "稳定性与抗遗忘" },
    "VLM & Prompt": { en: "VLM & Prompt", zh: "视觉语言与提示微调" },
    "Energy & Generative": { en: "Energy & Generative", zh: "能量与生成式适应" }
  };

  const PAPER_TOPIC_ORDER = [
    "Entropy Minimization",
    "Online Stream",
    "Single-Sample",
    "Stability & Anti-Forgetting",
    "VLM & Prompt",
    "Energy & Generative"
  ];

  const PAPER_VENUE_ORDER = [
    "ICLR",
    "ICML",
    "NeurIPS",
    "CVPR",
    "ICCV",
    "ECCV",
    "AAAI",
    "TPAMI",
    "JMLR"
  ];

  const TAG_LABELS = {
    TTA: { en: "TTA", zh: "测试时自适应" },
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

  function bindMultiAxisRow(containerEl, axisItems, selectedSet, attrName, onToggle) {
    if (!containerEl) return;
    containerEl.innerHTML = axisItems
      .map(function (item) {
        const isSelected = item.id === "all" ? selectedSet.size === 0 : selectedSet.has(item.id);
        return (
          '<button type="button" role="tab" class="axis-tab" ' +
          attrName +
          '="' +
          escapeHtml(item.id) +
          '" aria-selected="' +
          (isSelected ? "true" : "false") +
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
        onToggle(btn.getAttribute(attrName));
      });
    });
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

    /* Build Sticky Left-Spine TOC from visible H2 headings */
    const proseEl = document.getElementById("article-prose");
    const tocNavEl = document.getElementById("spine-toc-nav");
    const gridEl = document.querySelector(".article-grid");
    const paperFilterPanelEl = document.getElementById("paper-filter-panel");

    let activeTocHeadings = [];
    let activeTocLinks = [];

    function syncActiveArticleSection() {
      if (!activeTocHeadings.length || !activeTocLinks.length) return;
      let activeId = activeTocHeadings[0].id;
      const threshold = 115;
      for (let i = 0; i < activeTocHeadings.length; i += 1) {
        if (activeTocHeadings[i].getBoundingClientRect().top <= threshold) {
          activeId = activeTocHeadings[i].id;
        }
      }
      activeTocLinks.forEach(function (a) {
        a.classList.toggle("is-active", a.getAttribute("data-toc-target") === activeId);
      });
    }

    function rebuildArticleToc() {
      if (!proseEl || !tocNavEl || !gridEl) return;
      const allHeadings = Array.prototype.slice.call(proseEl.querySelectorAll("h2"));
      allHeadings.forEach(function (h, idx) {
        if (!h.id) {
          h.id = "section-" + (idx + 1);
        }
      });

      const visibleHeadings = allHeadings.filter(function (h) {
        return !h.closest("[hidden]");
      });

      if (!paperFilterPanelEl && visibleHeadings.length < 2) {
        gridEl.classList.add("is-single-col");
        activeTocHeadings = [];
        activeTocLinks = [];
        tocNavEl.innerHTML = "";
        return;
      }

      gridEl.classList.remove("is-single-col");
      activeTocHeadings = visibleHeadings;
      tocNavEl.innerHTML = visibleHeadings
        .map(function (h, idx) {
          return (
            '<a class="spine-toc-link' +
            (idx === 0 ? " is-active" : "") +
            '" href="#' +
            escapeHtml(h.id) +
            '" data-toc-target="' +
            escapeHtml(h.id) +
            '">' +
            escapeHtml(h.getAttribute("data-toc-label") || h.textContent.trim()) +
            "</a>"
          );
        })
        .join("");

      activeTocLinks = Array.prototype.slice.call(tocNavEl.querySelectorAll(".spine-toc-link"));
      syncActiveArticleSection();
    }

    if (proseEl && tocNavEl && gridEl) {
      rebuildArticleToc();
      window.addEventListener("scroll", syncActiveArticleSection, { passive: true });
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

    /* Helper: Reliable clipboard write with fallback */
    function writeClipboardText(text) {
      if (navigator.clipboard && window.isSecureContext) {
        return navigator.clipboard.writeText(text);
      }
      return new Promise(function (resolve, reject) {
        try {
          const ta = document.createElement("textarea");
          ta.value = text;
          ta.setAttribute("readonly", "");
          ta.style.position = "fixed";
          ta.style.top = "-9999px";
          ta.style.opacity = "0";
          document.body.appendChild(ta);
          ta.select();
          const ok = document.execCommand("copy");
          document.body.removeChild(ta);
          if (ok) resolve();
          else reject(new Error("execCommand copy failed"));
        } catch (err) {
          reject(err);
        }
      });
    }

    /* Wire up One-Click Copy BibTeX & Toggle BibTeX controls */
    if (proseEl) {
      proseEl.querySelectorAll("[data-copy-bib]").forEach(function (btn) {
        const targetId = btn.getAttribute("data-copy-bib");
        const codeEl = targetId ? document.getElementById(targetId) : null;
        if (!codeEl) return;
        const labelSpan = btn.querySelector(".bib-copy-label");
        const defaultText = labelSpan ? labelSpan.textContent : dict.copyBibLabel;

        btn.addEventListener("click", function () {
          const rawBib = codeEl.textContent.trim();
          writeClipboardText(rawBib).then(function () {
            if (labelSpan) {
              labelSpan.textContent = dict.copiedBibLabel;
            } else {
              btn.textContent = dict.copiedBibLabel;
            }
            btn.classList.add("is-copied");
            clearTimeout(btn._copyTimer);
            btn._copyTimer = setTimeout(function () {
              if (labelSpan) {
                labelSpan.textContent = defaultText;
              } else {
                btn.textContent = defaultText;
              }
              btn.classList.remove("is-copied");
            }, 1800);
          });
        });
      });

      proseEl.querySelectorAll("[data-toggle-bib]").forEach(function (btn) {
        const panelId = btn.getAttribute("data-toggle-bib");
        const panelEl = panelId ? document.getElementById(panelId) : null;
        if (!panelEl) return;

        btn.addEventListener("click", function () {
          const willOpen = panelEl.hidden;
          panelEl.hidden = !willOpen;
          btn.setAttribute("aria-expanded", willOpen ? "true" : "false");
          btn.textContent = willOpen ? dict.hideBibLabel : dict.showBibLabel;
        });
      });
    }

    /* Wire up 3-Axis Paper Collection Filter (Year × Venue × Topic) + Search + Sort */
    if (proseEl && paperFilterPanelEl) {
      const yearFiltersEl = document.getElementById("paper-year-filters");
      const venueFiltersEl = document.getElementById("paper-venue-filters");
      const topicFiltersEl = document.getElementById("paper-topic-filters");
      const paperSearchInput = document.getElementById("paper-search-input");
      const paperResetBtn = document.getElementById("paper-reset-btn");
      const paperResultsCountEl = document.getElementById("paper-results-count");
      const paperActiveSummaryEl = document.getElementById("paper-active-summary");
      const paperSortBtns = paperFilterPanelEl.querySelectorAll("[data-paper-sort]");
      const entriesListEl = document.getElementById("paper-entries-list");
      const quickIndexSectionEl = document.getElementById("quick-index-section");
      const quickIndexTbodyEl = document.getElementById("quick-index-tbody");
      const emptyStateEl = document.getElementById("paper-empty-state");

      const rowMap = new Map();
      if (quickIndexTbodyEl) {
        quickIndexTbodyEl.querySelectorAll("tr[data-paper-row]").forEach(function (tr) {
          rowMap.set(tr.getAttribute("data-paper-row"), tr);
        });
      }

      const paperItems = Array.prototype.slice
        .call(proseEl.querySelectorAll("[data-paper-entry]"))
        .map(function (el, idx) {
          const id = el.getAttribute("data-paper-entry") || "";
          const rawIdx = parseInt(el.getAttribute("data-paper-idx"), 10);
          const year = String(el.getAttribute("data-paper-year") || "").trim();
          const venue = String(el.getAttribute("data-paper-venue") || "").trim();
          const method = String(el.getAttribute("data-paper-method") || "").trim();
          const topics = String(el.getAttribute("data-paper-topics") || "")
            .split("|")
            .map(function (s) {
              return s.trim();
            })
            .filter(Boolean);
          const haystack = (
            (el.getAttribute("data-paper-search") || "") +
            " " +
            (el.textContent || "")
          )
            .replace(/\s+/g, " ")
            .toLowerCase();

          return {
            id: id,
            idx: Number.isNaN(rawIdx) ? idx : rawIdx,
            el: el,
            rowEl: rowMap.get(id) || null,
            year: year,
            yearNum: parseInt(year, 10) || 0,
            venue: venue,
            method: method,
            topics: topics,
            haystack: haystack
          };
        });

      const paperState = {
        years: new Set(),
        venues: new Set(),
        topics: new Set(),
        sortBy: "chronological",
        query: ""
      };

      function getPaperTopicLabel(topicId) {
        const found = PAPER_TOPIC_LABELS[topicId];
        return found ? found[articleLang] : topicId;
      }

      function parseMultiParam(rawVal) {
        if (!rawVal) return [];
        return String(rawVal)
          .split(",")
          .map(function (s) {
            return s.trim();
          })
          .filter(Boolean);
      }

      const urlParams = new URLSearchParams(window.location.search);
      parseMultiParam(urlParams.get("year")).forEach(function (yr) {
        if (paperItems.some(function (it) { return it.year === yr; })) {
          paperState.years.add(yr);
        }
      });
      parseMultiParam(urlParams.get("venue")).forEach(function (vn) {
        if (paperItems.some(function (it) { return it.venue === vn; })) {
          paperState.venues.add(vn);
        }
      });
      parseMultiParam(urlParams.get("topic")).forEach(function (tp) {
        if (paperItems.some(function (it) { return it.topics.includes(tp); })) {
          paperState.topics.add(tp);
        }
      });
      const pQuery = urlParams.get("q");
      if (pQuery && paperSearchInput) {
        paperState.query = pQuery;
        paperSearchInput.value = pQuery;
      }

      function hasActivePaperFilter() {
        return (
          paperState.years.size > 0 ||
          paperState.venues.size > 0 ||
          paperState.topics.size > 0 ||
          paperState.query.trim() !== ""
        );
      }

      function renderPaperAxes() {
        const total = paperItems.length;

        /* 1. Year axis (descending) */
        const yearSet = new Set();
        paperItems.forEach(function (it) {
          if (it.year) yearSet.add(it.year);
        });
        const sortedYears = Array.from(yearSet).sort(function (a, b) {
          return b.localeCompare(a);
        });
        const yearAxisItems = [
          { id: "all", label: dict.allOption, count: total },
          ...sortedYears.map(function (yr) {
            return {
              id: yr,
              label: yr,
              count: paperItems.filter(function (it) {
                return it.year === yr;
              }).length
            };
          })
        ];
        bindMultiAxisRow(yearFiltersEl, yearAxisItems, paperState.years, "data-p-year", function (clicked) {
          toggleMultiSelect(paperState.years, clicked);
          renderPaperAxes();
          renderFilteredPapers();
        });

        /* 2. Venue axis */
        const venueSet = new Set();
        paperItems.forEach(function (it) {
          if (it.venue) venueSet.add(it.venue);
        });
        const orderedVenues = [];
        PAPER_VENUE_ORDER.forEach(function (v) {
          if (venueSet.has(v)) orderedVenues.push(v);
        });
        Array.from(venueSet)
          .sort()
          .forEach(function (v) {
            if (!orderedVenues.includes(v)) orderedVenues.push(v);
          });
        const venueAxisItems = [
          { id: "all", label: dict.allOption, count: total },
          ...orderedVenues.map(function (v) {
            return {
              id: v,
              label: v,
              count: paperItems.filter(function (it) {
                return it.venue === v;
              }).length
            };
          })
        ];
        bindMultiAxisRow(venueFiltersEl, venueAxisItems, paperState.venues, "data-p-venue", function (clicked) {
          toggleMultiSelect(paperState.venues, clicked);
          renderPaperAxes();
          renderFilteredPapers();
        });

        /* 3. Topic axis */
        const topicSet = new Set();
        paperItems.forEach(function (it) {
          it.topics.forEach(function (tp) {
            topicSet.add(tp);
          });
        });
        const orderedTopics = [];
        PAPER_TOPIC_ORDER.forEach(function (tp) {
          if (topicSet.has(tp)) orderedTopics.push(tp);
        });
        Array.from(topicSet)
          .sort()
          .forEach(function (tp) {
            if (!orderedTopics.includes(tp)) orderedTopics.push(tp);
          });
        const topicAxisItems = [
          { id: "all", label: dict.allOption, count: total },
          ...orderedTopics.map(function (tp) {
            return {
              id: tp,
              label: getPaperTopicLabel(tp),
              count: paperItems.filter(function (it) {
                return it.topics.includes(tp);
              }).length
            };
          })
        ];
        bindMultiAxisRow(topicFiltersEl, topicAxisItems, paperState.topics, "data-p-topic", function (clicked) {
          toggleMultiSelect(paperState.topics, clicked);
          renderPaperAxes();
          renderFilteredPapers();
        });

        if (paperResetBtn) {
          paperResetBtn.hidden = !hasActivePaperFilter();
        }
      }

      function matchesPaperItem(it, qTokens) {
        if (paperState.years.size > 0 && !paperState.years.has(it.year)) return false;
        if (paperState.venues.size > 0 && !paperState.venues.has(it.venue)) return false;
        if (
          paperState.topics.size > 0 &&
          !it.topics.some(function (tp) {
            return paperState.topics.has(tp);
          })
        ) {
          return false;
        }
        if (!qTokens.length) return true;
        for (let i = 0; i < qTokens.length; i += 1) {
          if (!it.haystack.includes(qTokens[i])) return false;
        }
        return true;
      }

      function renderFilteredPapers() {
        const q = paperState.query.trim().toLowerCase();
        const qTokens = q ? q.split(/\s+/).filter(Boolean) : [];

        const ordered = paperItems.slice().sort(function (a, b) {
          if (paperState.sortBy === "methodAsc") {
            return a.method.localeCompare(b.method) || a.idx - b.idx;
          }
          if (paperState.sortBy === "newest") {
            return b.yearNum - a.yearNum || b.idx - a.idx;
          }
          return a.idx - b.idx;
        });

        const matched = [];
        ordered.forEach(function (it) {
          const ok = matchesPaperItem(it, qTokens);
          it.el.hidden = !ok;
          it.el.classList.remove("is-last-visible");
          if (entriesListEl) {
            entriesListEl.appendChild(it.el);
          }
          if (it.rowEl) {
            it.rowEl.hidden = !ok;
            if (quickIndexTbodyEl) {
              quickIndexTbodyEl.appendChild(it.rowEl);
            }
          }
          if (ok) matched.push(it);
        });

        if (matched.length > 0) {
          matched[matched.length - 1].el.classList.add("is-last-visible");
        }

        const hasAny = matched.length > 0;
        if (quickIndexSectionEl) quickIndexSectionEl.hidden = !hasAny;
        if (entriesListEl) entriesListEl.hidden = !hasAny;
        if (emptyStateEl) emptyStateEl.hidden = hasAny;

        if (paperResultsCountEl) {
          paperResultsCountEl.textContent = dict.showingPapersCount(matched.length, paperItems.length);
        }

        if (paperActiveSummaryEl) {
          const parts = [];
          if (paperState.years.size > 0) {
            parts.push(Array.from(paperState.years).join(" / "));
          }
          if (paperState.venues.size > 0) {
            parts.push(Array.from(paperState.venues).join(" / "));
          }
          if (paperState.topics.size > 0) {
            parts.push(
              Array.from(paperState.topics)
                .map(function (tp) {
                  return "#" + getPaperTopicLabel(tp);
                })
                .join(" / ")
            );
          }
          if (paperState.query.trim()) parts.push('"' + paperState.query.trim() + '"');
          paperActiveSummaryEl.textContent = parts.length
            ? dict.activeFilterPrefix + parts.join(" · ")
            : "";
        }

        if (paperResetBtn) {
          paperResetBtn.hidden = !hasActivePaperFilter();
        }

        /* Sync inline active states inside paper entries */
        proseEl.querySelectorAll("[data-inline-paper-year]").forEach(function (btn) {
          btn.classList.toggle("is-active", paperState.years.has(btn.getAttribute("data-inline-paper-year")));
        });
        proseEl.querySelectorAll("[data-inline-paper-venue]").forEach(function (btn) {
          btn.classList.toggle("is-active", paperState.venues.has(btn.getAttribute("data-inline-paper-venue")));
        });
        proseEl.querySelectorAll("[data-inline-paper-topic]").forEach(function (btn) {
          btn.classList.toggle("is-active", paperState.topics.has(btn.getAttribute("data-inline-paper-topic")));
        });

        rebuildArticleToc();
      }

      proseEl.querySelectorAll("[data-inline-paper-year]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          toggleMultiSelect(paperState.years, btn.getAttribute("data-inline-paper-year"));
          renderPaperAxes();
          renderFilteredPapers();
        });
      });

      proseEl.querySelectorAll("[data-inline-paper-venue]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          toggleMultiSelect(paperState.venues, btn.getAttribute("data-inline-paper-venue"));
          renderPaperAxes();
          renderFilteredPapers();
        });
      });

      proseEl.querySelectorAll("[data-inline-paper-topic]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          toggleMultiSelect(paperState.topics, btn.getAttribute("data-inline-paper-topic"));
          renderPaperAxes();
          renderFilteredPapers();
        });
      });

      paperSortBtns.forEach(function (btn) {
        btn.addEventListener("click", function () {
          paperState.sortBy = btn.getAttribute("data-paper-sort");
          paperSortBtns.forEach(function (b) {
            b.classList.toggle("is-active", b.getAttribute("data-paper-sort") === paperState.sortBy);
          });
          renderFilteredPapers();
        });
      });

      if (paperSearchInput) {
        paperSearchInput.addEventListener("input", function (e) {
          paperState.query = e.target.value;
          renderFilteredPapers();
        });
      }

      if (paperResetBtn) {
        paperResetBtn.addEventListener("click", function () {
          paperState.years.clear();
          paperState.venues.clear();
          paperState.topics.clear();
          paperState.query = "";
          if (paperSearchInput) paperSearchInput.value = "";
          renderPaperAxes();
          renderFilteredPapers();
        });
      }

      renderPaperAxes();
      renderFilteredPapers();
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
          syncRepo: "",
          publishedAt: p.published_at || "",
          updatedAt: p.updated_at || p.published_at || ""
        };
        groupedMap.set(key, group);
        entries.push(group);
      }
      if (p.sync_repo && !group.syncRepo) {
        group.syncRepo = String(p.sync_repo).trim();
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
      activeTags: new Set(),
      activeEditions: new Set(),
      sortBy: "updatedDesc",
      query: ""
    };

    const params = new URLSearchParams(window.location.search);
    const initialTagParam = params.get("tag");
    if (initialTagParam) {
      initialTagParam
        .split(",")
        .map(function (s) {
          return s.trim();
        })
        .filter(Boolean)
        .forEach(function (tg) {
          if (entries.some((e) => e.tags.includes(tg))) {
            state.activeTags.add(tg);
          }
        });
    }

    const tagFiltersEl = document.getElementById("tag-filters");
    const editionFiltersEl = document.getElementById("edition-filters");
    const threadsContainer = document.getElementById("threads-container");
    const resultsCountEl = document.getElementById("results-count");
    const postsHintEl = document.getElementById("posts-hint");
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

    function getEditionOptionLabel(edId) {
      const dict = t();
      if (edId === "bilingual") return dict.bilingualOption;
      if (edId === "en") return dict.enOnlyOption;
      if (edId === "zh") return dict.zhOnlyOption;
      return edId;
    }

    function hasAnyActiveFilter() {
      return (
        state.activeTags.size > 0 ||
        state.activeEditions.size > 0 ||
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

      bindMultiAxisRow(tagFiltersEl, tagItems, state.activeTags, "data-tag", function (clicked) {
        toggleMultiSelect(state.activeTags, clicked);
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

      bindMultiAxisRow(editionFiltersEl, editionItems, state.activeEditions, "data-edition", function (clicked) {
        toggleMultiSelect(state.activeEditions, clicked);
        renderFilterAxes();
        renderPostsList();
      });

      resetBtn.hidden = !hasAnyActiveFilter();
    }

    function matchesEntry(entry, q) {
      if (
        state.activeTags.size > 0 &&
        !entry.tags.some(function (tg) {
          return state.activeTags.has(tg);
        })
      ) {
        return false;
      }
      if (state.activeEditions.size > 0) {
        const matchesAnyEdition = Array.from(state.activeEditions).some(function (ed) {
          if (ed === "bilingual") return entry.edition === "bilingual";
          if (ed === "en") return Boolean(entry.en);
          if (ed === "zh") return Boolean(entry.zh);
          return false;
        });
        if (!matchesAnyEdition) return false;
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
      if (postsHintEl) {
        const summaryParts = [];
        if (state.activeTags.size > 0) {
          summaryParts.push(
            Array.from(state.activeTags)
              .map(function (tg) {
                return "#" + getTagLabel(tg);
              })
              .join(" / ")
          );
        }
        if (state.activeEditions.size > 0) {
          summaryParts.push(
            Array.from(state.activeEditions)
              .map(function (ed) {
                return getEditionOptionLabel(ed);
              })
              .join(" / ")
          );
        }
        if (q) summaryParts.push('"' + q + '"');
        postsHintEl.textContent = summaryParts.length
          ? dict.activeFilterPrefix + summaryParts.join(" · ")
          : "";
      }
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
              const isAct = state.activeTags.has(tg) ? " is-active" : "";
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
          toggleMultiSelect(state.activeTags, btn.getAttribute("data-inline-tag"));
          renderFilterAxes();
          renderPostsList();
        });
      });

      threadsContainer.querySelectorAll("[data-inline-edition]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          toggleMultiSelect(state.activeEditions, btn.getAttribute("data-inline-edition"));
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
      state.activeTags.clear();
      state.activeEditions.clear();
      state.query = "";
      searchInput.value = "";
      renderFilterAxes();
      renderPostsList();
    });

    async function syncLinkedRepoDates() {
      const CACHE_TTL = 15 * 60 * 1000;
      const linkedEntries = entries.filter(function (g) {
        return Boolean(g.syncRepo);
      });
      if (!linkedEntries.length) return;

      let anyChanged = false;

      await Promise.allSettled(
        linkedEntries.map(async function (group) {
          const cacheKey = "posts:repo-updated:" + group.syncRepo;
          try {
            const cached = JSON.parse(localStorage.getItem(cacheKey));
            if (cached && cached.date) {
              if (cached.date > group.updatedAt) {
                group.updatedAt = cached.date;
                anyChanged = true;
              }
              if (cached.cachedAt && Date.now() - cached.cachedAt < CACHE_TTL) {
                return;
              }
            }
          } catch (e) {}

          const controller = typeof AbortController === "function" ? new AbortController() : null;
          const timer = controller ? setTimeout(function () { controller.abort(); }, 8000) : null;
          try {
            const res = await fetch(
              "https://api.github.com/repos/" + group.syncRepo + "/commits?per_page=1",
              {
                headers: {
                  Accept: "application/vnd.github+json",
                  "X-GitHub-Api-Version": "2022-11-28"
                },
                cache: "no-store",
                signal: controller ? controller.signal : undefined
              }
            );
            if (!res.ok) return;
            const commits = await res.json();
            const latest = commits && commits[0];
            const iso =
              (latest && latest.commit && latest.commit.committer && latest.commit.committer.date) ||
              (latest && latest.commit && latest.commit.author && latest.commit.author.date);
            if (!iso) return;
            const yyyyMmDd = String(iso).slice(0, 10);
            if (/^\d{4}-\d{2}-\d{2}$/.test(yyyyMmDd)) {
              if (yyyyMmDd > group.updatedAt) {
                group.updatedAt = yyyyMmDd;
                anyChanged = true;
              }
              try {
                localStorage.setItem(
                  cacheKey,
                  JSON.stringify({ date: yyyyMmDd, cachedAt: Date.now() })
                );
              } catch (e) {}
            }
          } catch (err) {
            // Keep static fallback date silently
          } finally {
            if (timer) clearTimeout(timer);
          }
        })
      );

      if (anyChanged) {
        renderPostsList();
      }
    }

    applyLangChrome();
    renderFilterAxes();
    renderPostsList();
    syncLinkedRepoDates();
  }

  if (viewMode === "article") {
    bootArticleView();
  } else {
    bootIndexView();
  }
})();
