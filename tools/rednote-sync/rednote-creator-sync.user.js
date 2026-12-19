// ==UserScript==
// @name         Rednote Creator Follower Auto-Sync (0917Ray)
// @namespace    https://0917ray.github.io/
// @version      1.3.0
// @description  Read exact follower count from Xiaohongshu Creator Center and auto-sync to GitHub Pages via workflow_dispatch.
// @author       0917Ray
// @match        https://creator.xiaohongshu.com/*
// @run-at       document-start
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_xmlhttpRequest
// @grant        GM_registerMenuCommand
// @grant        unsafeWindow
// @grant        window.close
// @connect      api.github.com
// @connect      testingcf.jsdelivr.net
// @connect      0917ray.github.io
// ==/UserScript==

(function () {
  "use strict";

  const GITHUB_OWNER = "0917Ray";
  const GITHUB_REPO = "0917Ray.github.io";
  const WORKFLOW_FILE = "rednote_sync.yml";
  const TARGET_BRANCH = "main";
  const OWNER_XHS_USER_ID = "65a933cf00000000070062a9";
  const LIVE_CSV_URL = `https://testingcf.jsdelivr.net/gh/${GITHUB_OWNER}/${GITHUB_REPO}@${TARGET_BRANCH}/backup/rednote-followers-latest.csv`;

  const STORAGE_KEYS = {
    token: "gh_fine_grained_pat",
    minFollowers: "min_valid_followers",
    lastSyncDate: "last_sync_date",
    lastSyncCount: "last_sync_count"
  };

  const DEFAULT_MIN_FOLLOWERS = 500;
  const pageWin = typeof unsafeWindow !== "undefined" ? unsafeWindow : window;

  let detectedFollowers = null;
  let detectedVia = "";
  let lockedHighConfidence = false;
  let baselineFollowers = null;
  let liveCsvMap = {};
  let capturedHistoryMap = {};
  let syncInFlight = false;
  let pillEl = null;
  let statusTextEl = null;
  let backfillBtnEl = null;

  function getTodayStrUTC8() {
    const now = new Date();
    const utc8Ms = now.getTime() + (now.getTimezoneOffset() + 480) * 60 * 1000;
    const d = new Date(utc8Ms);
    const yyyy = d.getUTCFullYear();
    const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
    const dd = String(d.getUTCDate()).padStart(2, "0");
    return `${yyyy}/${mm}/${dd}`;
  }

  function isAutoSyncTab() {
    try {
      return new URLSearchParams(window.location.search).get("autosync") === "1";
    } catch (e) {
      return false;
    }
  }

  function isLoginPage() {
    return /\/login/i.test(window.location.pathname);
  }

  function getMinFollowers() {
    const raw = parseInt(GM_getValue(STORAGE_KEYS.minFollowers, DEFAULT_MIN_FOLLOWERS), 10);
    return Number.isFinite(raw) && raw > 0 ? raw : DEFAULT_MIN_FOLLOWERS;
  }

  function parseExactInt(val) {
    if (typeof val === "number" && Number.isInteger(val)) {
      return val;
    }
    if (typeof val === "string") {
      const cleaned = val.trim().replace(/,/g, "");
      if (/^\d+$/.test(cleaned)) {
        return parseInt(cleaned, 10);
      }
    }
    return null;
  }

  function isValidFollowerCount(n) {
    if (!Number.isInteger(n) || n < getMinFollowers() || n > 100000000) return false;
    if (baselineFollowers && baselineFollowers > 0) {
      const low = Math.floor(baselineFollowers * 0.75);
      const high = Math.max(Math.ceil(baselineFollowers * 1.5), baselineFollowers + 2000);
      if (n < low || n > high) return false;
    }
    return true;
  }

  /* --------------------------------------------------------------------------
   * Historical 30-Day Total Follower Series Detector (for backfilling gaps)
   * -------------------------------------------------------------------------- */
  function normalizeHistoryDate(raw) {
    if (raw === null || raw === undefined) return null;

    // Unix timestamp in ms or seconds
    if (typeof raw === "number" || (typeof raw === "string" && /^\d{10,13}$/.test(raw.trim()))) {
      const num = Number(raw);
      const ms = num < 1e11 ? num * 1000 : num;
      if (ms > Date.UTC(2024, 0, 1) && ms < Date.UTC(2035, 0, 1)) {
        const d = new Date(ms + 8 * 3600 * 1000);
        return `${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, "0")}/${String(d.getUTCDate()).padStart(2, "0")}`;
      }
    }

    const s = String(raw).trim();
    let m = s.match(/^(\d{4})[/\-.](\d{1,2})[/\-.](\d{1,2})/);
    if (m) {
      return `${m[1]}/${String(parseInt(m[2], 10)).padStart(2, "0")}/${String(parseInt(m[3], 10)).padStart(2, "0")}`;
    }
    let m8 = s.match(/^(\d{4})(\d{2})(\d{2})$/);
    if (m8) {
      return `${m8[1]}/${m8[2]}/${m8[3]}`;
    }
    let mShort = s.match(/^(\d{1,2})[/\-.](\d{1,2})$/);
    if (mShort) {
      const todayParts = getTodayStrUTC8().split("/").map((x) => parseInt(x, 10));
      const mm = parseInt(mShort[1], 10);
      const dd = parseInt(mShort[2], 10);
      if (mm >= 1 && mm <= 12 && dd >= 1 && dd <= 31) {
        const yr = mm > todayParts[1] || (mm === todayParts[1] && dd > todayParts[2]) ? todayParts[0] - 1 : todayParts[0];
        return `${yr}/${String(mm).padStart(2, "0")}/${String(dd).padStart(2, "0")}`;
      }
    }
    return null;
  }

  function isTotalFollowerScale(n) {
    const ref = baselineFollowers || detectedFollowers;
    if (!Number.isInteger(n)) return false;
    if (ref && ref > 0) {
      return n >= Math.floor(ref * 0.8) && n <= Math.ceil(ref * 1.3);
    }
    return n >= getMinFollowers() && n <= 100000000;
  }

  function collectSeriesFromPayload(root) {
    const results = {};
    const dateArrays = [];
    const numArrays = [];

    const DATE_KEYS = ["date", "dt", "day", "stat_date", "statDate", "date_str", "dateStr", "time", "timestamp", "x", "label"];
    const TOTAL_VAL_KEYS = [
      "total_fans",
      "totalFans",
      "fans_count",
      "fansCount",
      "all_fans",
      "cum_fans",
      "fans_num",
      "fansNum",
      "fans",
      "value",
      "count",
      "num",
      "y"
    ];

    function walk(node, depth) {
      if (!node || typeof node !== "object" || depth > 8) return;

      if (Array.isArray(node)) {
        if (node.length >= 5 && node.length <= 120) {
          // Shape 1: Array of daily point objects
          if (node.every((it) => it && typeof it === "object" && !Array.isArray(it))) {
            for (const valKey of TOTAL_VAL_KEYS) {
              if (/rise|new|add|lose|cancel|inc|delta|net|rate/i.test(valKey)) continue;
              const tempMap = {};
              let okCount = 0;
              for (const row of node) {
                let dNorm = null;
                for (const dk of DATE_KEYS) {
                  if (dk in row) {
                    dNorm = normalizeHistoryDate(row[dk]);
                    if (dNorm) break;
                  }
                }
                const vParsed = valKey in row ? parseExactInt(row[valKey]) : null;
                if (dNorm && isTotalFollowerScale(vParsed)) {
                  tempMap[dNorm] = vParsed;
                  okCount += 1;
                }
              }
              if (okCount >= Math.max(5, Math.floor(node.length * 0.8))) {
                Object.assign(results, tempMap);
                break;
              }
            }
          }

          // Track candidate parallel arrays (Shape 2: ECharts xAxis dates + series values)
          const parsedDates = node.map(normalizeHistoryDate);
          if (parsedDates.every(Boolean)) {
            dateArrays.push(parsedDates);
          } else {
            const parsedNums = node.map(parseExactInt);
            if (parsedNums.every((v) => isTotalFollowerScale(v))) {
              numArrays.push(parsedNums);
            }
          }
        }

        for (const item of node) {
          walk(item, depth + 1);
        }
        return;
      }

      for (const k of Object.keys(node)) {
        if (/rise|new_fans|add_fans|lose|cancel|unfollow/i.test(k)) continue;
        walk(node[k], depth + 1);
      }
    }

    walk(root, 0);

    // Pair parallel date & value arrays of matching length
    if (Object.keys(results).length < 5 && dateArrays.length && numArrays.length) {
      for (const dArr of dateArrays) {
        const matchNums = numArrays.find((nArr) => nArr.length === dArr.length);
        if (matchNums) {
          for (let i = 0; i < dArr.length; i++) {
            results[dArr[i]] = matchNums[i];
          }
          break;
        }
      }
    }

    return results;
  }

  function handleHistoryPayload(url, data) {
    if (!data || typeof data !== "object") return;
    if (!/fans|stat|data|trend|chart|analysis|overview/i.test(url) && !/statistic|data|fans/i.test(window.location.pathname)) {
      return;
    }
    const todayStr = getTodayStrUTC8();
    const series = collectSeriesFromPayload(data);
    const dates = Object.keys(series).filter((d) => d >= "2025/01/01" && d <= todayStr);
    if (dates.length < 5) return;

    for (const d of dates) {
      capturedHistoryMap[d] = series[d];
    }
    refreshBackfillButton();
  }

  /* --------------------------------------------------------------------------
   * Layer 1: Passive JSON observer on Creator Center's own API responses
   * -------------------------------------------------------------------------- */
  const DIRECT_FOLLOWER_KEYS = new Set([
    "fans_count",
    "fansCount",
    "fans_num",
    "fansNum",
    "follower_count",
    "followerCount",
    "total_fans",
    "totalFans"
  ]);

  const PROFILE_CONTEXT_KEYS = [
    "red_id",
    "redId",
    "user_id",
    "userId",
    "nickname",
    "user_name",
    "userName",
    "avatar",
    "image"
  ];

  function extractFollowersFromObject(node, depth = 0) {
    if (!node || typeof node !== "object" || depth > 7) return null;

    if (Array.isArray(node)) {
      // Never scan large feed arrays of other creators/notes (> 5 items) unless an item matches OWNER_XHS_USER_ID
      for (const item of node) {
        if (node.length > 5 && item && typeof item === "object") {
          const uid = item.user_id || item.userId || item.id || "";
          if (uid && String(uid) !== OWNER_XHS_USER_ID) continue;
        }
        const found = extractFollowersFromObject(item, depth + 1);
        if (found !== null) return found;
      }
      return null;
    }

    // Reject objects explicitly belonging to ANOTHER Xiaohongshu user (e.g. inspiration / recommended creators)
    const objUid = node.user_id || node.userId || node.author_id || node.authorId || "";
    if (objUid && typeof objUid === "string" && /^[0-9a-f]{24}$/i.test(objUid) && objUid !== OWNER_XHS_USER_ID) {
      return null;
    }

    // 1. Direct named fields (e.g. fans_count: 3210)
    for (const key of Object.keys(node)) {
      if (DIRECT_FOLLOWER_KEYS.has(key)) {
        const parsed = parseExactInt(node[key]);
        if (isValidFollowerCount(parsed)) return parsed;
      }
    }

    // 2. Profile object with generic `fans` key + user identity fields
    if ("fans" in node && PROFILE_CONTEXT_KEYS.some((k) => k in node)) {
      const parsed = parseExactInt(node.fans);
      if (isValidFollowerCount(parsed)) return parsed;
    }

    // 3. Label-value metric card structure: { title/name/label: "粉丝数"|"总粉丝", count/value/num: 3210 }
    const labelVal = node.title || node.name || node.label || node.desc;
    if (typeof labelVal === "string" && /^(粉丝数|总粉丝|粉丝总量)$/.test(labelVal.trim())) {
      for (const valKey of ["count", "value", "num", "total"]) {
        if (valKey in node) {
          const parsed = parseExactInt(node[valKey]);
          if (isValidFollowerCount(parsed)) return parsed;
        }
      }
    }

    for (const key of Object.keys(node)) {
      // Skip feed / inspiration / note lists inside composite home responses
      if (/^(notes|note_list|noteList|inspirations?|recommend|hot_list|hotList|items|feeds|ranking)$/i.test(key)) {
        continue;
      }
      const child = node[key];
      if (child && typeof child === "object") {
        const found = extractFollowersFromObject(child, depth + 1);
        if (found !== null) return found;
      }
    }
    return null;
  }

  function handleCandidatePayload(url, data, sourceTag) {
    if (lockedHighConfidence || !data || typeof data !== "object") return;
    // Whitelist ONLY self-profile / creator-home overview endpoints; ignore inspiration/note/feed lists
    if (/comment|danmaku|material|music|topic|inspir|recommend|note|feed|search|rank|hot|trend|activity/i.test(url)) {
      return;
    }
    if (!/personal_info|user\/info|user_info|creator\/home|account\/info|self/i.test(url)) {
      return;
    }

    const count = extractFollowersFromObject(data);
    if (count !== null) {
      lockedHighConfidence = true;
      onFollowersDetected(count, `${sourceTag}:${url.split("?")[0].slice(-28)}`);
    }
  }

  function installPassiveNetworkObserver() {
    try {
      const origFetch = pageWin.fetch;
      if (typeof origFetch === "function") {
        pageWin.fetch = function (...args) {
          const reqUrl = typeof args[0] === "string" ? args[0] : (args[0] && args[0].url) || "";
          const p = origFetch.apply(this, args);
          if (/\/api\//i.test(reqUrl)) {
            p.then((res) => {
              try {
                res
                  .clone()
                  .json()
                  .then((json) => {
                    handleCandidatePayload(reqUrl, json, "api-fetch");
                    handleHistoryPayload(reqUrl, json);
                  })
                  .catch(() => {});
              } catch (e) {}
            }).catch(() => {});
          }
          return p;
        };
      }

      const OrigXHR = pageWin.XMLHttpRequest;
      if (OrigXHR && OrigXHR.prototype) {
        const origOpen = OrigXHR.prototype.open;
        const origSend = OrigXHR.prototype.send;
        OrigXHR.prototype.open = function (method, url, ...rest) {
          this.__rednoteSyncUrl = typeof url === "string" ? url : "";
          return origOpen.call(this, method, url, ...rest);
        };
        OrigXHR.prototype.send = function (...args) {
          this.addEventListener("load", function () {
            try {
              const u = this.__rednoteSyncUrl || "";
              if (/\/api\//i.test(u) && typeof this.responseText === "string" && this.responseText.startsWith("{")) {
                const json = JSON.parse(this.responseText);
                handleCandidatePayload(u, json, "api-xhr");
                handleHistoryPayload(u, json);
              }
            } catch (e) {}
          });
          return origSend.apply(this, args);
        };
      }
    } catch (e) {}
  }

  /* --------------------------------------------------------------------------
   * Layer 2: SSR state & Semantic DOM fallback on Creator Center home
   * -------------------------------------------------------------------------- */
  function scanInitialStateAndDom() {
    if (detectedFollowers !== null || isLoginPage()) return;

    // Check SSR state objects if present
    for (const stateKey of ["__INITIAL_SSR_STATE__", "__INITIAL_STATE__"]) {
      try {
        if (pageWin[stateKey]) {
          const found = extractFollowersFromObject(pageWin[stateKey]);
          if (found !== null) {
            onFollowersDetected(found, stateKey);
            return;
          }
        }
      } catch (e) {}
    }

    // Only scan DOM on Creator Center home / overview routes
    if (!/^\/(new\/home|creator\/home|statistics|$)/i.test(window.location.pathname)) {
      return;
    }
    if (!document.body) return;

    // Strategy A: Exact metric pair or flat stats bar (e.g. "128 关注  3210 粉丝  31531 获赞与收藏")
    const allEls = document.querySelectorAll("span, div, p, dt, dd, strong, b, em, a, li");
    for (const el of allEls) {
      if (el.children.length > 0) continue;
      const label = (el.textContent || "").trim();
      if (!/^(粉丝数|总粉丝|粉丝总量|粉丝)$/.test(label)) continue;

      const parent = el.parentElement;
      if (!parent) continue;

      const isExactNumNode = (node) => {
        if (!node) return null;
        const t = (node.textContent || "").replace(/\s+/g, " ").trim();
        if (!/^[0-9]{1,3}(?:,[0-9]{3})+$|^[0-9]{3,9}$/.test(t)) return null;
        const n = parseExactInt(t);
        return isValidFollowerCount(n) ? n : null;
      };

      // Case A1: Dedicated 2-element wrapper (<div><span>3210</span><span>粉丝</span></div> or reversed)
      if (parent.children.length === 2) {
        const other = parent.children[0] === el ? parent.children[1] : parent.children[0];
        const n = isExactNumNode(other);
        if (n !== null) {
          onFollowersDetected(n, "dom-pair");
          return;
        }
      }

      // Case A2: Flat multi-metric row (<span>128</span><span>关注</span><span>3210</span><span>粉丝</span><span>31531</span><span>获赞与收藏</span>)
      // Check previous sibling FIRST because profile bars put the number before "粉丝", while next sibling is "获赞与收藏"'s number!
      const prevNum = isExactNumNode(el.previousElementSibling);
      if (prevNum !== null) {
        onFollowersDetected(prevNum, "dom-prev-sibling");
        return;
      }

      // Only accept nextElementSibling if the element after it is NOT another metric label like "获赞与收藏"
      const nextEl = el.nextElementSibling;
      const afterNextTxt = nextEl && nextEl.nextElementSibling ? (nextEl.nextElementSibling.textContent || "").trim() : "";
      if (!/^(获赞|收藏|获赞与收藏|赞藏|阅读|曝光|播放)/.test(afterNextTxt)) {
        const nextNum = isExactNumNode(nextEl);
        if (nextNum !== null) {
          onFollowersDetected(nextNum, "dom-next-sibling");
          return;
        }
      }
    }

    // Strategy B: Compact text block matching
    // IMPORTANT: In "128 关注 3210 粉丝 31531 获赞与收藏", 3210 precedes "粉丝" while 31531 belongs to "获赞与收藏"!
    // Therefore:
    //   1. Match "<number> 粉丝" FIRST.
    //   2. Only match "粉丝数/总粉丝 <number>" for explicit card titles (NOT bare "粉丝 <number> 获赞...").
    for (const el of allEls) {
      if (el.children.length > 8) continue;
      const txt = (el.textContent || "").replace(/\s+/g, " ").trim();
      if (!txt || txt.length > 140) continue;
      if (/新增粉丝|净增粉丝|取消关注/.test(txt)) continue;

      let m = txt.match(/(?:^|[^\d,])(\d{1,3}(?:,\d{3})+|\d{3,9})\s*(?:粉丝数|粉丝)(?![\d,])/);
      if (!m) {
        m = txt.match(/(?:粉丝数|总粉丝|粉丝总量)\s*[:：]?\s*(\d{1,3}(?:,\d{3})+|\d{3,9})(?![.\d万wWkK%])/);
      }
      if (!m) {
        // Bare "粉丝: 3210" only when NOT followed by another metric label like "获赞"
        const mBare = txt.match(/粉丝\s*[:：]?\s*(\d{1,3}(?:,\d{3})+|\d{3,9})(?!\s*(?:获赞|收藏|赞藏|关注))/);
        if (mBare) m = mBare;
      }
      if (m) {
        const parsed = parseExactInt(m[1]);
        if (isValidFollowerCount(parsed)) {
          onFollowersDetected(parsed, "dom-card");
          return;
        }
      }
    }
  }

  /* --------------------------------------------------------------------------
   * GitHub workflow_dispatch Integration
   * -------------------------------------------------------------------------- */
  function gmRequest(options) {
    return new Promise((resolve, reject) => {
      GM_xmlhttpRequest({
        ...options,
        onload: (res) => resolve(res),
        onerror: (err) => reject(err || new Error("Network error")),
        ontimeout: () => reject(new Error("Request timed out"))
      });
    });
  }

  async function loadBaselineFromCsv() {
    try {
      const res = await gmRequest({
        method: "GET",
        url: `${LIVE_CSV_URL}?_t=${Math.floor(Date.now() / 60000)}`,
        timeout: 5000
      });
      if (res.status >= 200 && res.status < 300 && res.responseText) {
        const lines = res.responseText
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter((l) => /^\d{4}\/\d{2}\/\d{2},\d+$/.test(l));
        const nextMap = {};
        for (const line of lines) {
          const [dStr, cStr] = line.split(",");
          nextMap[dStr] = parseInt(cStr, 10);
        }
        liveCsvMap = nextMap;
        if (lines.length) {
          const lastVal = parseInt(lines[lines.length - 1].split(",")[1], 10);
          if (Number.isFinite(lastVal) && lastVal > 0) {
            baselineFollowers = lastVal;
            // Re-validate if an out-of-range value was detected before baseline arrived
            if (detectedFollowers !== null && !isValidFollowerCount(detectedFollowers)) {
              detectedFollowers = null;
              lockedHighConfidence = false;
              scanInitialStateAndDom();
            }
          }
        }
        refreshBackfillButton();
      }
    } catch (e) {}
  }

  async function isAlreadyOnLiveCsv(dateStr, count) {
    try {
      const res = await gmRequest({
        method: "GET",
        url: `${LIVE_CSV_URL}?_t=${Date.now()}`,
        timeout: 6000
      });
      if (res.status >= 200 && res.status < 300 && res.responseText) {
        const targetLine = `${dateStr},${count}`;
        const lines = res.responseText.split(/\r?\n/).map((l) => l.trim());
        return lines.includes(targetLine);
      }
    } catch (e) {}
    return false;
  }

  async function dispatchToGitHub(count, forceManual = false) {
    if (syncInFlight) return;
    const token = (GM_getValue(STORAGE_KEYS.token, "") || "").trim();
    if (!token) {
      updatePillUI(`📕 检测到粉丝 ${count.toLocaleString()} · 点击配置 GitHub Token`, "#971B49");
      return;
    }

    const todayStr = getTodayStrUTC8();
    const lastDate = GM_getValue(STORAGE_KEYS.lastSyncDate, "");
    const lastCount = GM_getValue(STORAGE_KEYS.lastSyncCount, null);

    if (!forceManual && lastDate === todayStr && lastCount === count) {
      updatePillUI(`📕 粉丝 ${count.toLocaleString()} · 今日已同步 ✓`, "#004E51");
      maybeCloseAutoSyncTab();
      return;
    }

    syncInFlight = true;
    updatePillUI(`📕 粉丝 ${count.toLocaleString()} · 正在检查并同步…`, "#004E51");

    try {
      if (!forceManual && (await isAlreadyOnLiveCsv(todayStr, count))) {
        GM_setValue(STORAGE_KEYS.lastSyncDate, todayStr);
        GM_setValue(STORAGE_KEYS.lastSyncCount, count);
        updatePillUI(`📕 粉丝 ${count.toLocaleString()} · 线上已是最新 ✓`, "#004E51");
        syncInFlight = false;
        maybeCloseAutoSyncTab();
        return;
      }

      const apiUrl = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/actions/workflows/${WORKFLOW_FILE}/dispatches`;
      const res = await gmRequest({
        method: "POST",
        url: apiUrl,
        timeout: 12000,
        headers: {
          Accept: "application/vnd.github+json",
          Authorization: `Bearer ${token}`,
          "X-GitHub-Api-Version": "2022-11-28",
          "Content-Type": "application/json"
        },
        data: JSON.stringify({
          ref: TARGET_BRANCH,
          inputs: {
            followers: String(count),
            date: todayStr,
            source: isAutoSyncTab() ? "mac-launchd-auto" : "mac-creator-center"
          }
        })
      });

      if (res.status === 204) {
        GM_setValue(STORAGE_KEYS.lastSyncDate, todayStr);
        GM_setValue(STORAGE_KEYS.lastSyncCount, count);
        updatePillUI(`📕 粉丝 ${count.toLocaleString()} · 已推送 GitHub ✓`, "#004E51");
        maybeCloseAutoSyncTab();
      } else {
        let detail = `HTTP ${res.status}`;
        try {
          const errJson = JSON.parse(res.responseText || "{}");
          if (errJson.message) detail += `: ${errJson.message}`;
        } catch (e) {}
        updatePillUI(`⚠️ 同步失败 (${detail})`, "#971B49");
      }
    } catch (err) {
      updatePillUI(`⚠️ 网络错误: ${err && err.message ? err.message : "unknown"}`, "#971B49");
    } finally {
      syncInFlight = false;
    }
  }

  function getMissingHistoryEntries() {
    const allDates = Object.keys(capturedHistoryMap).sort();
    return allDates.filter((d) => !(d in liveCsvMap)).map((d) => ({ date: d, count: capturedHistoryMap[d] }));
  }

  function refreshBackfillButton() {
    ensurePillUI();
    if (!backfillBtnEl) return;
    const missing = getMissingHistoryEntries();
    if (missing.length > 0) {
      backfillBtnEl.style.display = "inline-block";
      backfillBtnEl.textContent = `补齐历史 ${missing.length} 天`;
      updatePillUI(
        `📕 已捕获总粉丝历史曲线（缺 ${missing.length} 天：${missing[0].date}~${missing[missing.length - 1].date}）`,
        "#971B49"
      );
    } else {
      backfillBtnEl.style.display = "none";
    }
  }

  async function dispatchHistoryBackfill() {
    if (syncInFlight) return;
    const token = (GM_getValue(STORAGE_KEYS.token, "") || "").trim();
    if (!token) {
      openSettingsPrompt();
      return;
    }
    const missing = getMissingHistoryEntries();
    if (!missing.length) {
      window.alert("当前捕获到的日期在线上 CSV 中已全部存在，无需补齐。");
      return;
    }
    const preview = missing
      .slice(0, 4)
      .map((x) => `${x.date}: ${x.count}`)
      .join(", ");
    const ok = window.confirm(
      `即将一键补齐 ${missing.length} 天的历史总粉丝记录到 GitHub：\n` +
        `区间：${missing[0].date} ~ ${missing[missing.length - 1].date}\n` +
        `示例：${preview}${missing.length > 4 ? " ..." : ""}\n\n` +
        `确认立即推送？`
    );
    if (!ok) return;

    const batchStr = missing.map((x) => `${x.date}:${x.count}`).join(",");
    syncInFlight = true;
    updatePillUI(`📕 正在批量补齐 ${missing.length} 天历史数据…`, "#004E51");

    try {
      const apiUrl = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/actions/workflows/${WORKFLOW_FILE}/dispatches`;
      const res = await gmRequest({
        method: "POST",
        url: apiUrl,
        timeout: 12000,
        headers: {
          Accept: "application/vnd.github+json",
          Authorization: `Bearer ${token}`,
          "X-GitHub-Api-Version": "2022-11-28",
          "Content-Type": "application/json"
        },
        data: JSON.stringify({
          ref: TARGET_BRANCH,
          inputs: {
            batch: batchStr,
            source: "mac-history-backfill"
          }
        })
      });

      if (res.status === 204) {
        for (const item of missing) {
          liveCsvMap[item.date] = item.count;
        }
        if (backfillBtnEl) backfillBtnEl.style.display = "none";
        updatePillUI(`✅ 已推送 ${missing.length} 天历史数据至 GitHub（约 20 秒后生效）`, "#004E51");
      } else {
        updatePillUI(`⚠️ 批量补齐失败 (HTTP ${res.status})`, "#971B49");
      }
    } catch (err) {
      updatePillUI(`⚠️ 网络错误: ${err && err.message ? err.message : "unknown"}`, "#971B49");
    } finally {
      syncInFlight = false;
    }
  }

  function maybeCloseAutoSyncTab() {
    if (!isAutoSyncTab()) return;
    updatePillUI("✅ 今日自动同步完成，即将关闭此标签页…", "#004E51");
    setTimeout(() => {
      try {
        window.close();
      } catch (e) {}
    }, 1600);
  }

  function onFollowersDetected(count, sourceTag) {
    if (!isValidFollowerCount(count)) return;
    if (detectedFollowers !== null && lockedHighConfidence && !sourceTag.startsWith("manual")) {
      return;
    }
    const isFirst = detectedFollowers === null;
    const changed = detectedFollowers !== count;
    detectedFollowers = count;
    detectedVia = sourceTag;
    if (statusTextEl) {
      statusTextEl.title = `识别来源: ${sourceTag} · 点击打开 Token 设置`;
    }

    if (isFirst || changed) {
      dispatchToGitHub(count, false);
    }
  }

  /* --------------------------------------------------------------------------
   * Minimal Floating Status Capsule & Settings Prompt
   * -------------------------------------------------------------------------- */
  function openSettingsPrompt() {
    const currentToken = GM_getValue(STORAGE_KEYS.token, "");
    const masked = currentToken ? `${currentToken.slice(0, 11)}...${currentToken.slice(-4)}` : "未设置";
    const input = window.prompt(
      `请输入 GitHub Fine-grained Personal Access Token\n` +
        `（仅需授予 ${GITHUB_OWNER}/${GITHUB_REPO} 仓库的 Actions: Read and write 权限）\n` +
        `当前状态：${masked}\n\n` +
        `留空并点击取消保持不变；输入 CLEAR 清空已保存的 Token：`,
      ""
    );
    if (input === null) return;
    const trimmed = input.trim();
    if (trimmed === "CLEAR") {
      GM_setValue(STORAGE_KEYS.token, "");
      updatePillUI("📕 已清空 GitHub Token · 点击重新配置", "#971B49");
      return;
    }
    if (trimmed) {
      GM_setValue(STORAGE_KEYS.token, trimmed);
      if (detectedFollowers !== null) {
        dispatchToGitHub(detectedFollowers, true);
      } else {
        updatePillUI("📕 Token 已保存 · 等待读取粉丝数…", "#004E51");
        scanInitialStateAndDom();
      }
    }
  }

  function ensurePillUI() {
    const mountRoot = document.body || document.documentElement;
    if (!mountRoot) return;
    if (pillEl) {
      if (!pillEl.isConnected) {
        mountRoot.appendChild(pillEl);
      }
      return;
    }

    pillEl = document.createElement("div");
    pillEl.id = "ray-rednote-sync-pill";
    pillEl.style.cssText = [
      "position:fixed",
      "right:16px",
      "bottom:16px",
      "z-index:2147483647",
      "display:flex",
      "align-items:center",
      "gap:8px",
      "padding:7px 12px",
      "border-radius:999px",
      "background:#004E51",
      "color:#FFFFFF",
      "font:500 12px/1.3 -apple-system,BlinkMacSystemFont,'PingFang SC',sans-serif",
      "box-shadow:0 6px 20px rgba(0,0,0,0.16)",
      "user-select:none",
      "transition:background 0.2s ease,opacity 0.2s ease",
      "opacity:0.92"
    ].join(";");

    statusTextEl = document.createElement("span");
    statusTextEl.style.cursor = "pointer";
    statusTextEl.title = "点击打开 Token 设置";
    statusTextEl.textContent = isLoginPage()
      ? "⚠️ 请先登录小红书创作者中心以恢复自动同步"
      : "📕 Rednote Sync · 等待读取粉丝数…";
    statusTextEl.addEventListener("click", openSettingsPrompt);

    const syncBtn = document.createElement("button");
    syncBtn.type = "button";
    syncBtn.textContent = "同步";
    syncBtn.title = "立即推送当前粉丝数到 GitHub";
    syncBtn.style.cssText = [
      "border:1px solid rgba(255,255,255,0.45)",
      "background:rgba(255,255,255,0.12)",
      "color:#fff",
      "border-radius:999px",
      "padding:2px 8px",
      "font-size:11px",
      "cursor:pointer"
    ].join(";");
    syncBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (!GM_getValue(STORAGE_KEYS.token, "")) {
        openSettingsPrompt();
        return;
      }
      if (detectedFollowers === null) {
        scanInitialStateAndDom();
      }
      if (detectedFollowers !== null) {
        dispatchToGitHub(detectedFollowers, true);
      } else {
        const manual = window.prompt("暂未从当前子页面自动识别到粉丝数，可手动输入精确整数立即同步：");
        const parsed = parseExactInt(manual || "");
        if (isValidFollowerCount(parsed)) {
          onFollowersDetected(parsed, "manual-prompt");
          dispatchToGitHub(parsed, true);
        }
      }
    });

    backfillBtnEl = document.createElement("button");
    backfillBtnEl.type = "button";
    backfillBtnEl.textContent = "补齐历史";
    backfillBtnEl.title = "将当前页面捕获到的近 30 天缺失总粉丝数一键补齐到 GitHub";
    backfillBtnEl.style.cssText = [
      "display:none",
      "border:1px solid #fff",
      "background:#fff",
      "color:#971B49",
      "font-weight:600",
      "border-radius:999px",
      "padding:2px 9px",
      "font-size:11px",
      "cursor:pointer"
    ].join(";");
    backfillBtnEl.addEventListener("click", (e) => {
      e.stopPropagation();
      dispatchHistoryBackfill();
    });

    pillEl.appendChild(statusTextEl);
    if (!isLoginPage()) {
      pillEl.appendChild(backfillBtnEl);
      pillEl.appendChild(syncBtn);
    }
    mountRoot.appendChild(pillEl);
  }

  function updatePillUI(message, bgColor) {
    ensurePillUI();
    if (statusTextEl) statusTextEl.textContent = message;
    if (pillEl && bgColor) pillEl.style.background = bgColor;
  }

  /* --------------------------------------------------------------------------
   * Boot
   * -------------------------------------------------------------------------- */
  installPassiveNetworkObserver();

  if (typeof GM_registerMenuCommand === "function") {
    GM_registerMenuCommand("⚙️ 配置 GitHub Token", openSettingsPrompt);
    GM_registerMenuCommand("🔄 立即同步当前粉丝数", () => {
      if (detectedFollowers !== null) {
        dispatchToGitHub(detectedFollowers, true);
      } else {
        scanInitialStateAndDom();
      }
    });
  }

  function onReady() {
    ensurePillUI();
    if (isLoginPage()) {
      updatePillUI("⚠️ 登录态已过期，请扫码登录创作者中心", "#971B49");
      return;
    }
    loadBaselineFromCsv().finally(() => {
      scanInitialStateAndDom();
    });
    let attempts = 0;
    const timer = setInterval(() => {
      attempts += 1;
      if (detectedFollowers !== null || attempts > 20) {
        clearInterval(timer);
        if (detectedFollowers === null && !isLoginPage()) {
          updatePillUI("📕 未识别到粉丝数（请进入创作者中心首页）", "#6B7280");
        }
        return;
      }
      ensurePillUI();
      scanInitialStateAndDom();
    }, 800);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", onReady);
  } else {
    onReady();
  }
})();
