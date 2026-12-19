#!/usr/bin/env python3
"""Update Rednote (Xiaohongshu) daily follower CSV and static HTML metrics.

Designed to be idempotent, zero-dependency (Python 3 stdlib only), and safe
against accidental OCR typos from mobile screenshots.
"""

from __future__ import annotations

import argparse
import base64
import csv
import datetime as dt
import hashlib
import hmac
import html
import io
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

UTC_PLUS_8 = dt.timezone(dt.timedelta(hours=8))
DEFAULT_SHEET_CSV_URL = (
    "https://docs.google.com/spreadsheets/d/e/"
    "2PACX-1vQUX3jbmcxIjz_VyFAy33PJzbYPVKPVXIEOSMdoy7bqRPOl-y1n-lZe8pkZ55WYwkQaqGEAQ0D_idrc"
    "/pub?output=csv"
)


def normalize_date(raw: str) -> str:
    """Parse YYYY/MM/DD, YYYY-MM-DD, or YYYY.MM.DD into canonical YYYY/MM/DD."""
    cleaned = raw.strip()
    m = re.match(r"^(\d{4})[/\-.](\d{1,2})[/\-.](\d{1,2})$", cleaned)
    if not m:
        raise ValueError(f"Invalid date format {raw!r}; expected YYYY/MM/DD")
    year, month, day = int(m.group(1)), int(m.group(2)), int(m.group(3))
    parsed = dt.date(year, month, day)
    return f"{parsed.year:04d}/{parsed.month:02d}/{parsed.day:02d}"


def parse_followers(raw: str) -> int:
    """Parse exact integer follower count (accepts commas, rejects '万'/'w' rounded strings)."""
    cleaned = str(raw).strip().replace(",", "").replace(" ", "")
    if not cleaned:
        raise ValueError("Follower count is empty")
    if any(unit in cleaned.lower() for unit in ("万", "w", "k")):
        raise ValueError(
            f"Follower count {raw!r} is rounded; provide the exact integer from Creator Center"
        )
    if not re.match(r"^\d+$", cleaned):
        raise ValueError(f"Follower count {raw!r} is not a positive integer")
    value = int(cleaned)
    if value <= 0 or value > 100_000_000:
        raise ValueError(f"Follower count {value} is out of valid range (1..100,000,000)")
    return value


def load_csv_records(csv_text: str) -> dict[str, int]:
    """Parse CSV text with columns date,count into {YYYY/MM/DD: count}."""
    records: dict[str, int] = {}
    reader = csv.reader(io.StringIO(csv_text))
    rows = [row for row in reader if any(cell.strip() for cell in row)]
    if not rows:
        return records

    header = [c.strip().lower() for c in rows[0]]
    try:
        date_idx = header.index("date")
        count_idx = header.index("count")
    except ValueError as exc:
        raise ValueError(f"CSV header must contain 'date' and 'count', got {rows[0]!r}") from exc

    for row in rows[1:]:
        if len(row) <= max(date_idx, count_idx):
            continue
        raw_date = row[date_idx].strip()
        raw_count = row[count_idx].strip()
        if not raw_date or not raw_count:
            continue
        norm_date = normalize_date(raw_date)
        count = parse_followers(raw_count)
        records[norm_date] = count

    return records


def format_csv(records: dict[str, int]) -> str:
    """Serialize sorted {YYYY/MM/DD: count} with LF newlines."""
    lines = ["date,count"]
    for d in sorted(records.keys()):
        lines.append(f"{d},{records[d]}")
    return "\n".join(lines) + "\n"


def format_signed(num: int) -> str:
    formatted = f"{abs(num):,}"
    if num > 0:
        return f"+{formatted}"
    if num < 0:
        return f"-{formatted}"
    return "0"


def compute_metrics(records: dict[str, int]) -> dict[str, str]:
    """Compute exact KPI display strings matching assets/js/rednote-editorial.js."""
    dates = sorted(records.keys())
    counts = [records[d] for d in dates]
    if not counts:
        raise ValueError("Cannot compute metrics on empty dataset")

    latest = counts[-1]
    prev = counts[-2] if len(counts) > 1 else latest
    diff_yesterday = latest - prev

    last7 = counts[-7:]
    last30 = counts[-30:]
    sum7 = (last7[-1] - last7[0]) if len(last7) > 1 else 0
    sum30 = (last30[-1] - last30[0]) if len(last30) > 1 else 0

    daily = [0]
    rates = [0.0]
    for i in range(1, len(counts)):
        diff = counts[i] - counts[i - 1]
        daily.append(diff)
        rate = round((diff / counts[i - 1]) * 100, 2) if counts[i - 1] else 0.0
        rates.append(rate)

    recent_rates = rates[-min(7, len(rates)) :]
    avg_rate7 = (sum(recent_rates) / len(recent_rates)) if recent_rates else 0.0

    growth_only = daily[1:]
    max_growth = max(growth_only) if growth_only else 0
    max_index = next((idx for idx in range(1, len(daily)) if daily[idx] == max_growth), len(dates) - 1)
    max_date = dates[max_index]

    return {
        "latest_date": dates[-1],
        "latest_raw": str(latest),
        "total": f"{latest:,}",
        "yesterday": format_signed(diff_yesterday),
        "growth_7d": format_signed(sum7),
        "growth_30d": format_signed(sum30),
        "peak_value": f"+{max_growth:,}",
        "peak_date": max_date,
        "avg_rate_7d": f"{avg_rate7:.2f}%",
        "days_tracked": f"{len(dates):,}",
    }


def update_rednote_html(html_path: Path, metrics: dict[str, str]) -> bool:
    """Update static initial KPI numbers in _pages/rednote.html. Returns True if modified."""
    if not html_path.exists():
        return False

    original = html_path.read_text(encoding="utf-8")
    updated = original

    # 1. Update header badge count
    updated = re.sub(
        r'(<strong\s+class="profile-stat-num"\s+id="profile-stat-count">)[^<]*(</strong>)',
        rf"\g<1>{html.escape(metrics['total'])}\g<2>",
        updated,
        count=1,
    )

    # 2. Update static metrics ledger
    ledger_html = (
        '    <dl class="metrics-ledger" id="metrics-ledger" aria-label="Key follower metrics">\n'
        f'      <div class="metric-cell is-primary"><dt>Total Followers</dt><dd>{html.escape(metrics["total"])}</dd></div>\n'
        f'      <div class="metric-cell"><dt>Yesterday</dt><dd>{html.escape(metrics["yesterday"])}</dd></div>\n'
        f'      <div class="metric-cell"><dt>7-Day Growth</dt><dd>{html.escape(metrics["growth_7d"])}</dd></div>\n'
        f'      <div class="metric-cell"><dt>30-Day Growth</dt><dd>{html.escape(metrics["growth_30d"])}</dd></div>\n'
        f'      <div class="metric-cell"><dt>Peak Day</dt><dd>{html.escape(metrics["peak_value"])}<span class="metric-sub">{html.escape(metrics["peak_date"])}</span></dd></div>\n'
        f'      <div class="metric-cell"><dt>7-Day Avg Rate</dt><dd>{html.escape(metrics["avg_rate_7d"])}</dd></div>\n'
        f'      <div class="metric-cell"><dt>Days Tracked</dt><dd>{html.escape(metrics["days_tracked"])}</dd></div>\n'
        "    </dl>"
    )
    updated = re.sub(
        r'[ \t]*<dl\s+class="metrics-ledger"\s+id="metrics-ledger"[^>]*>.*?</dl>',
        ledger_html,
        updated,
        count=1,
        flags=re.DOTALL,
    )

    if updated != original:
        html_path.write_text(updated, encoding="utf-8")
        return True
    return False


def send_lark_notification(metrics: dict[str, str], target_date: str, count: int, source: str) -> None:
    webhook = os.environ.get("LARK_WEBHOOK_URL", "").strip()
    if not webhook:
        return

    secret = os.environ.get("LARK_SECRET", "").strip()
    text = (
        f"📕 小红书粉丝数据已自动更新（{target_date}）\n"
        f"• 当前总粉丝：{count:,}\n"
        f"• 较上期变化：{metrics['yesterday']}  |  近 7 日：{metrics['growth_7d']}\n"
        f"• 累计记录：{metrics['days_tracked']} 天  |  来源：{source}\n"
        f"• 看板：https://0917ray.github.io/rednote/"
    )
    payload: dict[str, object] = {
        "msg_type": "text",
        "content": {"text": text},
    }
    if secret:
        ts = str(int(time.time()))
        string_to_sign = f"{ts}\n{secret}"
        hmac_code = hmac.new(string_to_sign.encode("utf-8"), digestmod=hashlib.sha256).digest()
        payload["timestamp"] = ts
        payload["sign"] = base64.b64encode(hmac_code).decode("utf-8")

    req = urllib.request.Request(
        webhook,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json; charset=utf-8"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            resp.read()
        print("Sent Lark notification.")
    except urllib.error.URLError as exc:
        print(f"Warning: Lark notification failed: {exc}", file=sys.stderr)


def fetch_google_sheet_records(url: str) -> dict[str, int]:
    req = urllib.request.Request(url, headers={"User-Agent": "rednote-followers-sync/1.0"})
    with urllib.request.urlopen(req, timeout=15) as resp:
        text = resp.read().decode("utf-8")
    return load_csv_records(text)


def main() -> int:
    repo_root = Path(__file__).resolve().parent.parent
    parser = argparse.ArgumentParser(description="Update Rednote follower CSV and static metrics.")
    parser.add_argument("--followers", type=str, default="", help="Exact integer follower count (e.g. 3205)")
    parser.add_argument("--date", type=str, default="", help="Date in YYYY/MM/DD (defaults to today in UTC+8)")
    parser.add_argument("--source", type=str, default="manual", help="Trigger source label")
    parser.add_argument("--force", action="store_true", help="Bypass sudden jump/drop sanity check")
    parser.add_argument(
        "--sync-html-only",
        action="store_true",
        help="Normalize existing CSV and sync _pages/rednote.html without inserting a new row",
    )
    parser.add_argument(
        "--merge-google-sheet",
        action="store_true",
        help="Merge any missing historical rows from the published Google Sheet CSV",
    )
    parser.add_argument("--sheet-url", type=str, default=DEFAULT_SHEET_CSV_URL)
    parser.add_argument(
        "--csv-path",
        type=Path,
        default=repo_root / "backup" / "rednote-followers-latest.csv",
    )
    parser.add_argument(
        "--html-path",
        type=Path,
        default=repo_root / "_pages" / "rednote.html",
    )
    parser.add_argument("--notify-lark", action="store_true", help="Send Lark webhook notification on update")

    args = parser.parse_args()

    existing_text = args.csv_path.read_text(encoding="utf-8") if args.csv_path.exists() else "date,count\n"
    records = load_csv_records(existing_text)

    if args.merge_google_sheet:
        sheet_records = fetch_google_sheet_records(args.sheet_url)
        for d, c in sheet_records.items():
            records.setdefault(d, c)

    record_changed = False
    target_date = ""
    new_count = 0

    if not args.sync_html_only:
        if not args.followers.strip():
            parser.error("--followers is required unless --sync-html-only is set")

        new_count = parse_followers(args.followers)
        target_date = (
            normalize_date(args.date)
            if args.date.strip()
            else dt.datetime.now(UTC_PLUS_8).strftime("%Y/%m/%d")
        )

        # Sanity check against nearest preceding date to block OCR errors
        prior_dates = [d for d in sorted(records.keys()) if d <= target_date]
        ref_count = records[prior_dates[-1]] if prior_dates else (records[sorted(records.keys())[-1]] if records else 0)

        if ref_count > 0 and not args.force:
            lower_bound = int(ref_count * 0.75)
            upper_bound = max(int(ref_count * 1.5), ref_count + 2_000)
            if new_count < lower_bound or new_count > upper_bound:
                print(
                    f"Error: Refusing suspicious follower change {ref_count:,} -> {new_count:,} on {target_date}. "
                    "Pass --force if this change is intentional.",
                    file=sys.stderr,
                )
                return 2

        if records.get(target_date) != new_count:
            records[target_date] = new_count
            record_changed = True

    formatted_csv = format_csv(records)
    csv_file_changed = formatted_csv != existing_text
    if csv_file_changed:
        args.csv_path.parent.mkdir(parents=True, exist_ok=True)
        args.csv_path.write_text(formatted_csv, encoding="utf-8")

    metrics = compute_metrics(records)
    html_changed = update_rednote_html(args.html_path, metrics)

    if args.sync_html_only:
        print(
            f"Normalized CSV ({metrics['days_tracked']} days, latest {metrics['latest_date']} = {metrics['total']}). "
            f"csv_changed={csv_file_changed}, html_changed={html_changed}"
        )
    elif record_changed or csv_file_changed or html_changed:
        print(
            f"Updated Rednote followers: {target_date} -> {new_count:,} "
            f"(delta {metrics['yesterday']}, source={args.source})"
        )
        if args.notify_lark and record_changed:
            send_lark_notification(metrics, target_date, new_count, args.source)
    else:
        print(f"No changes needed: {target_date} is already recorded as {new_count:,}.")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
