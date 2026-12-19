// ==UserScript==
// @name         Rednote Creator Follower Auto-Sync (0917Ray)
// @namespace    https://0917ray.github.io/
// @version      1.4.1
// @description  Read exact follower count from Xiaohongshu Creator Center, let you review or manually correct it, then push to GitHub Pages.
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
// @connect      0917ray.github.io
// @connect      raw.githubusercontent.com
// ==/UserScript==

(function () {
  "use strict";

  const GITHUB_OWNER = "0917Ray";
  const GITHUB_REPO = "0917Ray.github.io";
  const WORKFLOW_FILE = "rednote_sync.yml";
  const TARGET_BRANCH = "main";
  const OWNER_XHS_USER_ID = "65a933cf00000000070062a9";
  const LIVE_CSV_API_URL = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/backup/rednote-followers-latest.csv?ref=${TARGET_BRANCH}`;
  const FALLBACK_PAGES_CSV_URL = "https://0917ray.github.io/backup/rednote-followers-latest.csv";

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
  let baselineDate = "";
  let liveCsvMap = {};
  let capturedHistoryMap = {};
  let syncInFlight = false;
  let reviewDismissedForSession = false;

  let pillEl = null;
  let statusTextEl = null;
  let backfillBtnEl = null;
  let reviewCardEl = null;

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

  function isValidFollowerCount(n, bypassBaseline = false) {
    if (!Number.isInteger(n) || n <= 0 || n > 100000000) return false;
    if (!bypassBaseline) {
      if (n < getMinFollowers()) return false;
      if (baselineFollowers && baselineFollowers > 0) {
        const low = Math.floor(baselineFollowers * 0.75);
        const high = Math.max(Math.ceil(baselineFollowers * 1.5), baselineFollowers + 2000);
        if (n < low || n > high) return false;
      }
    }
    return true;
  }

  function normalizeUserDate(raw) {
    const cleaned = String(raw || "").trim();
    const m = cleaned.match(/^(\d{4})[/\-.](\d{1,2})[/\-.](\d{1,2})$/);
    if (!m) return null;
    const yyyy = parseInt(m[1], 10);
    const mm = parseInt(m[2], 10);
    const dd = parseInt(m[3], 10);
    if (mm < 1 || mm > 12 || dd < 1 || dd > 31) return null;
    return `${yyyy}/${String(mm).padStart(2, "0")}/${String(dd).padStart(2, "0")}`;
  }

  function getReferenceRecordBeforeOrAt(targetDate) {
    const dates = Object.keys(liveCsvMap).sort();
    if (!dates.length) return null;
    const prior = dates.filter((d) => d < targetDate);
    const refDate = prior.length ? prior[prior.length - 1] : dates[dates.length - 1];
    return { date: refDate, count: liveCsvMap[refDate] };
  }

  function formatSignedDelta(diff) {
    if (diff > 0) return `+${diff.toLocaleString()}`;
    if (diff < 0) return `-${Math.abs(diff).toLocaleString()}`;
    return "0";
  }

  /* --------------------------------------------------------------------------
   * Historical 30-Day Total Follower Series Detector (for backfilling gaps)
   * -------------------------------------------------------------------------- */
  function normalizeHistoryDate(raw) {
    if (raw === null || raw === undefined) return null;

    if (typeof raw === "number" || (typeof raw === "string" && /^\d{10,13}$/.test(raw.trim()))) {
      const num = Number(raw);
      const ms = num < 1e11 ? num * 1000 : num;
      if (ms > Date.UTC(2024, 0, 1) && ms < Date.UTC(2035, 0, 1)) {
        const d = new Date(ms + 8 * 3600 * 1000);
        return `${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, "0")}/${String(d.getUTCDate()).padStart(2, "0")}`;
      }
    }

    const s = String(raw).trim();
    const m = s.match(/^(\d{4})[/\-.](\d{1,2})[/\-.](\d{1,2})/);
    if (m) {
      return `${m[1]}/${String(parseInt(m[2], 10)).padStart(2, "0")}/${String(parseInt(m[3], 10)).padStart(2, "0")}`;
    }
    const m8 = s.match(/^(\d{4})(\d{2})(\d{2})$/);
    if (m8) {
      return `${m8[1]}/${m8[2]}/${m8[3]}`;
    }
    const mShort = s.match(/^(\d{1,2})[/\-.](\d{1,2})$/);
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

    const objUid = node.user_id || node.userId || node.author_id || node.authorId || "";
    if (objUid && typeof objUid === "string" && /^[0-9a-f]{24}$/i.test(objUid) && objUid !== OWNER_XHS_USER_ID) {
      return null;
    }

    for (const key of Object.keys(node)) {
      if (DIRECT_FOLLOWER_KEYS.has(key)) {
        const parsed = parseExactInt(node[key]);
        if (isValidFollowerCount(parsed)) return parsed;
      }
    }

    if ("fans" in node && PROFILE_CONTEXT_KEYS.some((k) => k in node)) {
      const parsed = parseExactInt(node.fans);
      if (isValidFollowerCount(parsed)) return parsed;
    }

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

    if (!/^\/(new\/home|creator\/home|statistics|$)/i.test(window.location.pathname)) {
      return;
    }
    if (!document.body) return;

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

      if (parent.children.length === 2) {
        const other = parent.children[0] === el ? parent.children[1] : parent.children[0];
        const n = isExactNumNode(other);
        if (n !== null) {
          onFollowersDetected(n, "dom-pair");
          return;
        }
      }

      const prevNum = isExactNumNode(el.previousElementSibling);
      if (prevNum !== null) {
        onFollowersDetected(prevNum, "dom-prev-sibling");
        return;
      }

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
   * GitHub workflow_dispatch Integration & Human Review Flow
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

  async function fetchRealTimeCsvText() {
    const token = (GM_getValue(STORAGE_KEYS.token, "") || "").trim();
    const apiHeaders = {
      Accept: "application/vnd.github.raw+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "Cache-Control": "no-cache"
    };
    if (token) {
      apiHeaders.Authorization = `Bearer ${token}`;
    }

    try {
      const res = await gmRequest({
        method: "GET",
        url: `${LIVE_CSV_API_URL}&_t=${Date.now()}`,
        headers: apiHeaders,
        timeout: 6000
      });
      if (res.status >= 200 && res.status < 300 && res.responseText && res.responseText.includes("date,count")) {
        return res.responseText;
      }
    } catch (e) {}

    const resFallback = await gmRequest({
      method: "GET",
      url: `${FALLBACK_PAGES_CSV_URL}?_t=${Date.now()}`,
      timeout: 6000
    });
    if (resFallback.status >= 200 && resFallback.status < 300 && resFallback.responseText) {
      return resFallback.responseText;
    }
    return "";
  }

  async function loadBaselineFromCsv() {
    try {
      const csvText = await fetchRealTimeCsvText();
      if (csvText) {
        const lines = csvText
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
          const [lastD, lastC] = lines[lines.length - 1].split(",");
          const lastVal = parseInt(lastC, 10);
          if (Number.isFinite(lastVal) && lastVal > 0) {
            baselineDate = lastD;
            baselineFollowers = lastVal;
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

  async function pushApprovedSingleRecord(targetDate, count, wasManuallyEdited) {
    if (syncInFlight) return;
    const token = (GM_getValue(STORAGE_KEYS.token, "") || "").trim();
    if (!token) {
      openSettingsPrompt();
      return;
    }

    syncInFlight = true;
    closeReviewCard();
    updatePillUI(`📕 正在推送 ${targetDate} → ${count.toLocaleString()} 至 GitHub…`, "#004E51");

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
            followers: String(count),
            date: targetDate,
            force: wasManuallyEdited ? "true" : "false",
            source: wasManuallyEdited ? "mac-manual-corrected" : "mac-reviewed-approved"
          }
        })
      });

      if (res.status === 204) {
        liveCsvMap[targetDate] = count;
        if (targetDate === getTodayStrUTC8()) {
          GM_setValue(STORAGE_KEYS.lastSyncDate, targetDate);
          GM_setValue(STORAGE_KEYS.lastSyncCount, count);
        }
        detectedFollowers = count;
        updatePillUI(`📕 粉丝 ${count.toLocaleString()} (${targetDate}) · 已确认并推送 ✓`, "#004E51");
        maybeCloseAutoSyncTab();
      } else {
        let detail = `HTTP ${res.status}`;
        try {
          const errJson = JSON.parse(res.responseText || "{}");
          if (errJson.message) detail += `: ${errJson.message}`;
        } catch (e) {}
        updatePillUI(`⚠️ 推送失败 (${detail})`, "#971B49");
      }
    } catch (err) {
      updatePillUI(`⚠️ 网络错误: ${err && err.message ? err.message : "unknown"}`, "#971B49");
    } finally {
      syncInFlight = false;
    }
  }

  async function pushApprovedBatchRecords(entries) {
    if (syncInFlight || !entries.length) return;
    const token = (GM_getValue(STORAGE_KEYS.token, "") || "").trim();
    if (!token) {
      openSettingsPrompt();
      return;
    }

    const batchStr = entries.map((x) => `${x.date}:${x.count}`).join(",");
    syncInFlight = true;
    closeReviewCard();
    updatePillUI(`📕 正在批量推送已核对的 ${entries.length} 天记录…`, "#004E51");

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
            force: "true",
            source: "mac-batch-reviewed"
          }
        })
      });

      if (res.status === 204) {
        for (const item of entries) {
          liveCsvMap[item.date] = item.count;
        }
        refreshBackfillButton();
        updatePillUI(`✅ 已确认并批量推送 ${entries.length} 天数据至 GitHub ✓`, "#004E51");
      } else {
        updatePillUI(`⚠️ 批量推送失败 (HTTP ${res.status})`, "#971B49");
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
      backfillBtnEl.textContent = `检阅补齐 ${missing.length} 天`;
      updatePillUI(
        `📕 已捕获总粉丝历史曲线（缺 ${missing.length} 天：${missing[0].date}~${missing[missing.length - 1].date}）`,
        "#971B49"
      );
    } else {
      backfillBtnEl.style.display = "none";
    }
  }

  function maybeCloseAutoSyncTab() {
    if (!isAutoSyncTab()) return;
    updatePillUI("✅ 今日已核对同步完成，即将关闭此标签页…", "#004E51");
    setTimeout(() => {
      try {
        window.close();
      } catch (e) {}
    }, 1600);
  }

  function evaluateDetectedCountForReview(count) {
    const token = (GM_getValue(STORAGE_KEYS.token, "") || "").trim();
    if (!token) {
      updatePillUI(`📕 识别到粉丝 ${count.toLocaleString()} · 点击配置 GitHub Token`, "#971B49");
      return;
    }

    const todayStr = getTodayStrUTC8();
    const lastDate = GM_getValue(STORAGE_KEYS.lastSyncDate, "");
    const lastCount = GM_getValue(STORAGE_KEYS.lastSyncCount, null);
    const alreadySyncedTodaySameCount =
      (liveCsvMap[todayStr] === count) || (lastDate === todayStr && lastCount === count);

    if (alreadySyncedTodaySameCount) {
      GM_setValue(STORAGE_KEYS.lastSyncDate, todayStr);
      GM_setValue(STORAGE_KEYS.lastSyncCount, count);
      updatePillUI(`📕 粉丝 ${count.toLocaleString()} · 今日已同步 ✓`, "#004E51");
      maybeCloseAutoSyncTab();
      return;
    }

    // Needs human review & approval before pushing!
    updatePillUI(`📕 待人工检阅: ${count.toLocaleString()} · 点击检阅/矫正`, "#971B49");
    if (!reviewDismissedForSession) {
      openSingleReviewCard(todayStr, count);
    }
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
      evaluateDetectedCountForReview(count);
    }
  }

  /* --------------------------------------------------------------------------
   * Human Review & Manual Correction Floating Card UI
   * -------------------------------------------------------------------------- */
  function closeReviewCard() {
    if (reviewCardEl && reviewCardEl.parentNode) {
      reviewCardEl.parentNode.removeChild(reviewCardEl);
    }
    reviewCardEl = null;
  }

  function createCardShell(titleText) {
    closeReviewCard();
    const mountRoot = document.body || document.documentElement;
    if (!mountRoot) return null;

    const card = document.createElement("div");
    card.id = "ray-rednote-review-card";
    card.style.cssText = [
      "position:fixed",
      "right:16px",
      "bottom:56px",
      "z-index:2147483647",
      "width:328px",
      "padding:14px 16px",
      "border-radius:14px",
      "background:#FFFFFF",
      "color:#182022",
      "border:1px solid rgba(0,78,81,0.22)",
      "box-shadow:0 14px 36px rgba(0,0,0,0.18)",
      "font:400 13px/1.45 -apple-system,BlinkMacSystemFont,'PingFang SC',sans-serif"
    ].join(";");

    const header = document.createElement("div");
    header.style.cssText = "display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;";

    const title = document.createElement("strong");
    title.textContent = titleText;
    title.style.cssText = "font-size:13.5px;font-weight:600;color:#004E51;";

    const closeX = document.createElement("button");
    closeX.type = "button";
    closeX.textContent = "✕";
    closeX.title = "暂不推送";
    closeX.style.cssText =
      "border:none;background:transparent;color:#6B7280;font-size:13px;cursor:pointer;padding:2px 4px;";
    closeX.addEventListener("click", () => {
      reviewDismissedForSession = true;
      closeReviewCard();
    });

    header.appendChild(title);
    header.appendChild(closeX);
    card.appendChild(header);
    mountRoot.appendChild(card);
    reviewCardEl = card;
    return card;
  }

  function openSingleReviewCard(initialDate, initialCount) {
    const token = (GM_getValue(STORAGE_KEYS.token, "") || "").trim();
    if (!token) {
      openSettingsPrompt();
      return;
    }

    const card = createCardShell("📕 Rednote 粉丝数据人工检阅");
    if (!card) return;

    const metaLine = document.createElement("div");
    metaLine.style.cssText =
      "font-size:12px;color:#526066;background:#F4F7F7;padding:7px 10px;border-radius:8px;margin-bottom:10px;";
    card.appendChild(metaLine);

    const formGrid = document.createElement("div");
    formGrid.style.cssText = "display:grid;grid-template-columns:112px 1fr;gap:8px;margin-bottom:10px;";

    const dateWrap = document.createElement("div");
    const dateLabel = document.createElement("label");
    dateLabel.textContent = "记录日期";
    dateLabel.style.cssText = "display:block;font-size:11px;color:#526066;margin-bottom:3px;";
    const dateInput = document.createElement("input");
    dateInput.type = "text";
    dateInput.value = initialDate || getTodayStrUTC8();
    dateInput.placeholder = "YYYY/MM/DD";
    dateInput.style.cssText =
      "width:100%;box-sizing:border-box;padding:6px 8px;border:1px solid #CBD5D8;border-radius:8px;font-size:13px;color:#182022;background:#fff;";
    dateWrap.appendChild(dateLabel);
    dateWrap.appendChild(dateInput);

    const countWrap = document.createElement("div");
    const countLabel = document.createElement("label");
    countLabel.textContent = "粉丝数（有误可直接改）";
    countLabel.style.cssText = "display:block;font-size:11px;color:#526066;margin-bottom:3px;";
    const countInput = document.createElement("input");
    countInput.type = "number";
    countInput.min = "1";
    countInput.step = "1";
    countInput.value = initialCount !== null && initialCount !== undefined ? String(initialCount) : "";
    countInput.placeholder = "输入精确整数";
    countInput.style.cssText =
      "width:100%;box-sizing:border-box;padding:6px 8px;border:1.5px solid #004E51;border-radius:8px;font-size:14px;font-weight:600;color:#182022;background:#fff;";
    countWrap.appendChild(countLabel);
    countWrap.appendChild(countInput);

    formGrid.appendChild(dateWrap);
    formGrid.appendChild(countWrap);
    card.appendChild(formGrid);

    const errLine = document.createElement("div");
    errLine.style.cssText = "display:none;font-size:11.5px;color:#971B49;margin-bottom:8px;";
    card.appendChild(errLine);

    function refreshMetaPreview() {
      const normD = normalizeUserDate(dateInput.value) || getTodayStrUTC8();
      const curVal = parseExactInt(countInput.value);
      const refRec = getReferenceRecordBeforeOrAt(normD);
      const existingOnDate = normD in liveCsvMap ? liveCsvMap[normD] : null;

      let parts = [];
      if (refRec) {
        parts.push(`前值 (${refRec.date}): ${refRec.count.toLocaleString()}`);
        if (curVal !== null) {
          parts.push(`变化: ${formatSignedDelta(curVal - refRec.count)}`);
        }
      } else if (baselineFollowers) {
        parts.push(`线上最新 (${baselineDate}): ${baselineFollowers.toLocaleString()}`);
      } else {
        parts.push(`识别来源: ${detectedVia || "手动输入"}`);
      }
      if (existingOnDate !== null) {
        parts.push(`该日已有记录: ${existingOnDate.toLocaleString()}（推送将覆盖修正）`);
      }
      metaLine.textContent = parts.join("  ·  ");
    }

    dateInput.addEventListener("input", refreshMetaPreview);
    countInput.addEventListener("input", refreshMetaPreview);
    refreshMetaPreview();

    const btnRow = document.createElement("div");
    btnRow.style.cssText = "display:flex;justify-content:flex-end;gap:8px;";

    const cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.textContent = "暂不推送";
    cancelBtn.style.cssText =
      "padding:6px 11px;border-radius:8px;border:1px solid #CBD5D8;background:#fff;color:#4B5563;font-size:12px;cursor:pointer;";
    cancelBtn.addEventListener("click", () => {
      reviewDismissedForSession = true;
      closeReviewCard();
    });

    const approveBtn = document.createElement("button");
    approveBtn.type = "button";
    approveBtn.textContent = "✓ 确认无误，推送更新";
    approveBtn.style.cssText =
      "padding:6px 13px;border-radius:8px;border:none;background:#004E51;color:#fff;font-size:12px;font-weight:600;cursor:pointer;";

    function submitApproval() {
      const normD = normalizeUserDate(dateInput.value);
      if (!normD) {
        errLine.style.display = "block";
        errLine.textContent = "日期格式不正确，请使用 YYYY/MM/DD（例如 2026/12/19）。";
        return;
      }
      const finalCount = parseExactInt(countInput.value);
      if (!isValidFollowerCount(finalCount, true)) {
        errLine.style.display = "block";
        errLine.textContent = "请输入有效的正整数粉丝数。";
        return;
      }
      const wasEdited = finalCount !== initialCount || normD !== initialDate;
      pushApprovedSingleRecord(normD, finalCount, wasEdited);
    }

    approveBtn.addEventListener("click", submitApproval);
    countInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        submitApproval();
      }
    });

    btnRow.appendChild(cancelBtn);
    btnRow.appendChild(approveBtn);
    card.appendChild(btnRow);
  }

  function openBatchReviewCard() {
    const missing = getMissingHistoryEntries();
    if (!missing.length) {
      window.alert("当前捕获到的日期在线上 CSV 中已全部存在，无需补齐。");
      return;
    }

    const card = createCardShell(`📕 检阅并补齐历史记录（${missing.length} 天）`);
    if (!card) return;
    card.style.width = "350px";

    const tip = document.createElement("div");
    tip.textContent = "每行格式为 YYYY/MM/DD, 粉丝数。可自由修改、增删任意行，确认无误后推送：";
    tip.style.cssText = "font-size:12px;color:#526066;margin-bottom:8px;";
    card.appendChild(tip);

    const textarea = document.createElement("textarea");
    textarea.rows = Math.min(10, Math.max(4, missing.length));
    textarea.value = missing.map((x) => `${x.date}, ${x.count}`).join("\n");
    textarea.style.cssText =
      "width:100%;box-sizing:border-box;padding:8px;border:1px solid #CBD5D8;border-radius:8px;font:12.5px/1.5 ui-monospace,SFMono-Regular,Menlo,monospace;color:#182022;background:#fff;margin-bottom:8px;resize:vertical;";
    card.appendChild(textarea);

    const errLine = document.createElement("div");
    errLine.style.cssText = "display:none;font-size:11.5px;color:#971B49;margin-bottom:8px;";
    card.appendChild(errLine);

    const btnRow = document.createElement("div");
    btnRow.style.cssText = "display:flex;justify-content:flex-end;gap:8px;";

    const cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.textContent = "取消";
    cancelBtn.style.cssText =
      "padding:6px 11px;border-radius:8px;border:1px solid #CBD5D8;background:#fff;color:#4B5563;font-size:12px;cursor:pointer;";
    cancelBtn.addEventListener("click", closeReviewCard);

    const approveBtn = document.createElement("button");
    approveBtn.type = "button";
    approveBtn.textContent = "✓ 确认并批量推送";
    approveBtn.style.cssText =
      "padding:6px 13px;border-radius:8px;border:none;background:#971B49;color:#fff;font-size:12px;font-weight:600;cursor:pointer;";
    approveBtn.addEventListener("click", () => {
      const lines = textarea.value
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      const parsedEntries = [];
      for (const line of lines) {
        const parts = line.split(/[,:：\s]+/).filter(Boolean);
        if (parts.length !== 2) {
          errLine.style.display = "block";
          errLine.textContent = `无法解析行：「${line}」（应为 YYYY/MM/DD, 数字）`;
          return;
        }
        const dNorm = normalizeUserDate(parts[0]);
        const cVal = parseExactInt(parts[1]);
        if (!dNorm || !isValidFollowerCount(cVal, true)) {
          errLine.style.display = "block";
          errLine.textContent = `日期或数字不合法：「${line}」`;
          return;
        }
        parsedEntries.push({ date: dNorm, count: cVal });
      }
      if (!parsedEntries.length) {
        errLine.style.display = "block";
        errLine.textContent = "请至少保留一行有效记录。";
        return;
      }
      pushApprovedBatchRecords(parsedEntries);
    });

    btnRow.appendChild(cancelBtn);
    btnRow.appendChild(approveBtn);
    card.appendChild(btnRow);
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
        openSingleReviewCard(getTodayStrUTC8(), detectedFollowers);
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
      "opacity:0.94"
    ].join(";");

    statusTextEl = document.createElement("span");
    statusTextEl.style.cursor = "pointer";
    statusTextEl.title = "点击检阅/矫正数据（无 Token 时打开配置）";
    statusTextEl.textContent = isLoginPage()
      ? "⚠️ 请先登录小红书创作者中心"
      : "📕 Rednote Sync · 等待读取粉丝数…";
    statusTextEl.addEventListener("click", () => {
      if (!GM_getValue(STORAGE_KEYS.token, "")) {
        openSettingsPrompt();
      } else {
        openSingleReviewCard(getTodayStrUTC8(), detectedFollowers);
      }
    });

    backfillBtnEl = document.createElement("button");
    backfillBtnEl.type = "button";
    backfillBtnEl.textContent = "检阅补齐";
    backfillBtnEl.title = "检阅并编辑捕获到的近 30 天缺失记录后再推送";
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
      openBatchReviewCard();
    });

    const reviewBtn = document.createElement("button");
    reviewBtn.type = "button";
    reviewBtn.textContent = "检阅/推送";
    reviewBtn.title = "打开人工检阅与矫正面板（可修改粉丝数或补填指定日期）";
    reviewBtn.style.cssText = [
      "border:1px solid rgba(255,255,255,0.45)",
      "background:rgba(255,255,255,0.12)",
      "color:#fff",
      "border-radius:999px",
      "padding:2px 8px",
      "font-size:11px",
      "cursor:pointer"
    ].join(";");
    reviewBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (!GM_getValue(STORAGE_KEYS.token, "")) {
        openSettingsPrompt();
        return;
      }
      if (detectedFollowers === null) {
        scanInitialStateAndDom();
      }
      openSingleReviewCard(getTodayStrUTC8(), detectedFollowers);
    });

    const gearBtn = document.createElement("button");
    gearBtn.type = "button";
    gearBtn.textContent = "⚙️";
    gearBtn.title = "设置 GitHub Token";
    gearBtn.style.cssText =
      "border:none;background:transparent;color:rgba(255,255,255,0.85);padding:0 2px;font-size:12px;cursor:pointer;";
    gearBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      openSettingsPrompt();
    });

    pillEl.appendChild(statusTextEl);
    if (!isLoginPage()) {
      pillEl.appendChild(backfillBtnEl);
      pillEl.appendChild(reviewBtn);
      pillEl.appendChild(gearBtn);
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
    GM_registerMenuCommand("🔍 打开人工检阅与矫正面板", () => openSingleReviewCard(getTodayStrUTC8(), detectedFollowers));
    GM_registerMenuCommand("⚙️ 配置 GitHub Token", openSettingsPrompt);
  }

  function onReady() {
    ensurePillUI();
    if (isLoginPage()) {
      updatePillUI("⚠️ 登录态已过期，请扫码登录创作者中心", "#971B49");
      return;
    }
    loadBaselineFromCsv().finally(() => {
      scanInitialStateAndDom();
      if (detectedFollowers !== null) {
        evaluateDetectedCountForReview(detectedFollowers);
      }
    });
    let attempts = 0;
    const timer = setInterval(() => {
      attempts += 1;
      ensurePillUI();
      if (detectedFollowers !== null || attempts > 20) {
        clearInterval(timer);
        if (detectedFollowers === null && !isLoginPage()) {
          updatePillUI("📕 未自动识别（可点「检阅/推送」手动输入）", "#6B7280");
        }
        return;
      }
      scanInitialStateAndDom();
    }, 800);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", onReady);
  } else {
    onReady();
  }
})();
