#!/usr/bin/env python3
"""Fetch news from Telegram channels and RSS feeds, save as news.json"""

import json
import re
import time
from datetime import datetime, timezone, timedelta
from collections import OrderedDict
import xml.etree.ElementTree as ET

import requests
from bs4 import BeautifulSoup
from deep_translator import GoogleTranslator

import fetch_youtube

TELEGRAM_CHANNELS = [
    "PressTV",
    "suppressednews",
]

RSS_FEEDS = [
    {"name": "MiddleEastMonitor", "url": "https://www.middleeastmonitor.com/feed/"},
]

HEADERS = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"}
ARABIC_TZ = timezone(timedelta(hours=3))
OUTPUT_FILE = "news.json"
MAX_ITEMS = 150
HOURS_WINDOW = 72
YT_WINDOW = 24  # مدة ظهور فيديوهات يوتيوب في أعلى الصفحة (بالساعات) ثم تختفي

_ARABIC_RE = re.compile(r"[\u0600-\u06FF]")
_translator = GoogleTranslator(source="en", target="ar")
_translation_cache = {}


# ---------- Telegram parsing ----------

def parse_message(el):
    for part in el.find_all(["b", "i", "u", "s", "a", "code", "pre", "span", "br", "strong", "em"]):
        part.unwrap()
    txt = el.get_text(separator=" ", strip=True)
    txt = re.sub(r"\s+", " ", txt).strip()
    if len(txt) < 10:
        return None
    if txt.startswith("Forwarded from") and len(txt) < 50:
        return None
    if "window.matchMedia" in txt or "protoUrl" in txt or "TWallpaper" in txt:
        return None
    if txt.startswith("Telegram:") and ("Download" in txt or "View" in txt or "Contact" in txt):
        return None
    return txt


def parse_count(s):
    """'950' -> 950, '1.2K' -> 1200, '3M' -> 3000000"""
    m = re.fullmatch(r"([\d.,]+)\s*([KMkm]?)", s.strip())
    if not m:
        return None
    try:
        n = float(m.group(1).replace(",", ""))
    except ValueError:
        return None
    return int(round(n * {"": 1, "K": 1000, "M": 1000000}[m.group(2).upper()]))


def parse_views(el):
    vm = el.select_one(".tgme_widget_message_views")
    if vm:
        v = parse_count(vm.get_text(strip=True))
        if v is not None:
            return v
    reactions = el.select(".tgme_widget_message_reaction span")
    if reactions:
        total = 0
        for r in reactions:
            try:
                total += int(r.get_text(strip=True))
            except Exception:
                pass
        return total
    return 0


def parse_telegram_page(html, channel):
    soup = BeautifulSoup(html, "html.parser")
    messages = soup.select(".tgme_widget_message_wrap")
    items = []
    for msg in messages:
        if msg.select_one(".service_message"):  # "pinned a photo" وما شابه
            continue
        text_el = msg.select_one(".tgme_widget_message_text, .js-message_text")
        if not text_el:
            continue
        text = parse_message(text_el)
        if not text:
            continue
        views = parse_views(msg)
        # الوقت الكامل موجود في الصفحة، فلا حاجة لتخمين التاريخ
        time_el = msg.select_one(".tgme_widget_message_date time[datetime]") or msg.select_one("time[datetime]")
        published = time_el.get("datetime", "") if time_el else ""
        post_el = msg.select_one("[data-post]")
        link = f"https://t.me/{post_el['data-post']}" if post_el else ""
        items.append(OrderedDict([
            ("channel", channel),
            ("text", text[:1200]),
            ("link", link),
            ("views", views),
            ("pubDate", published),
            ("source", "telegram"),
        ]))
    return items


# ---------- RSS parsing ----------

def parse_rss(url, name):
    try:
        r = requests.get(url, headers=HEADERS, timeout=30)
        r.raise_for_status()
        root = ET.fromstring(r.content)
    except Exception as e:
        print(f"  RSS Error ({name}): {e}")
        return []

    items = []
    nodes = root.iter("item") if list(root.iter("item")) else root.iter("entry")
    for it in nodes:
        title = (it.findtext("title") or
                 it.findtext("{http://www.w3.org/2005/Atom}title") or "").strip()
        if not title:
            continue
        pub = (it.findtext("pubDate") or
               it.findtext("published") or
               it.findtext("{http://purl.org/dc/elements/1.1/}date") or "")
        link = (it.findtext("link") or "").strip()
        if not link:
            atom = it.find("{http://www.w3.org/2005/Atom}link")
            link = atom.get("href", "") if atom is not None else ""
        items.append(OrderedDict([
            ("channel", name),
            ("text", title[:1200]),
            ("link", link),
            ("views", 0),
            ("pubDate", pub),
            ("source", "rss"),
        ]))
    print(f"  Got {len(items)} items from RSS {name}")
    return items


# ---------- Date assignment ----------

DAY_NAMES = ["الإثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت", "الأحد"]
MONTH_NAMES = [
    "", "يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو",
    "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"
]


def assign_dates(items):
    """يحوّل وقت النشر الأصلي إلى ts و date و time. الخبر بلا وقت صالح يُستبعد."""
    out = []
    for item in items:
        raw = item.pop("pubDate", "") or item.get("ts", "") or item.pop("sort_key", "")
        dt = parse_rss_date(raw)
        if dt is None:
            continue
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        dt = dt.astimezone(ARABIC_TZ)
        item["ts"] = item["sort_key"] = dt.isoformat()
        item["date"] = f"{DAY_NAMES[dt.weekday()]} {dt.day} {MONTH_NAMES[dt.month]} {dt.year}"
        item["time"] = "" if item.get("day_only") else dt.strftime("%H:%M")
        out.append(item)
    return out


def parse_rss_date(s):
    if not s:
        return None
    for fmt in ("%a, %d %b %Y %H:%M:%S %z",
                "%a, %d %b %Y %H:%M:%S %Z",
                "%Y-%m-%dT%H:%M:%S%z",
                "%Y-%m-%dT%H:%M:%SZ"):
        try:
            return datetime.strptime(s, fmt)
        except Exception:
            continue
    try:
        return datetime.fromisoformat(s.replace("Z", "+00:00"))
    except Exception:
        return None


def parse_sort_key(s):
    if not s:
        return None
    try:
        dt = datetime.fromisoformat(s)
    except Exception:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=ARABIC_TZ)
    return dt


# ---------- Translation ----------

def is_arabic(text):
    return bool(_ARABIC_RE.search(text))


def _google_gtx(text):
    r = requests.get("https://translate.googleapis.com/translate_a/single",
                     params={"client": "gtx", "sl": "auto", "tl": "ar", "dt": "t", "q": text},
                     headers=HEADERS, timeout=20)
    r.raise_for_status()
    return "".join(part[0] for part in r.json()[0] if part and part[0])


# تُجرَّب بالترتيب، والخدمة التي تفشل 3 مرات متتالية تُترك حتى التشغيل القادم
_ENGINES = [("deep-translator", lambda t: _translator.translate(t)), ("gtx", _google_gtx)]
_engine_failures = {}


def translate_to_arabic(text):
    """يعيد الترجمة العربية، أو None إن فشلت كل الخدمات."""
    if text in _translation_cache:
        return _translation_cache[text]
    for name, engine in _ENGINES:
        if _engine_failures.get(name, 0) >= 3:
            continue
        try:
            result = (engine(text) or "").strip()
            if not is_arabic(result):
                raise ValueError("result is not Arabic")
            _engine_failures[name] = 0
            _translation_cache[text] = result
            time.sleep(0.3)
            return result
        except Exception as e:
            _engine_failures[name] = _engine_failures.get(name, 0) + 1
            print(f"  Translation error ({name}): {e}")
    return None


def translate_english_items(items):
    done = failed = 0
    for item in items:
        txt = item["text"]
        if is_arabic(txt) or not re.search(r"[A-Za-z]{3}", txt):
            continue
        ar = translate_to_arabic(txt)
        if ar:
            item["original"] = txt
            item["text"] = ar
            item["translated"] = True
            done += 1
        else:
            failed += 1
    print(f"  Translation: {done} Arabic, {failed} left in the original language")
    return items


# ---------- Main ----------

def load_existing():
    try:
        with open(OUTPUT_FILE, encoding="utf-8") as f:
            return json.load(f)
    except (FileNotFoundError, json.JSONDecodeError):
        return []


def main():
    existing = load_existing()
    # ترجمات التشغيل السابق، حتى لا يُترجم الخبر نفسه كل 10 دقائق
    for item in existing:
        if item.get("translated") and item.get("original"):
            _translation_cache[item["original"]] = item["text"]

    all_news = []
    seen = set()
    fetched_sources = set()

    for ch in TELEGRAM_CHANNELS:
        print(f"Fetching @{ch}...")
        try:
            resp = requests.get(f"https://t.me/s/{ch}", headers=HEADERS, timeout=30)
            resp.raise_for_status()
            items = parse_telegram_page(resp.text, ch)
            if not items:
                print("  No items returned")
                continue
            for item in items:
                key = f"{ch}:{item['text'][:80]}"
                if key not in seen:
                    seen.add(key)
                    all_news.append(item)
            fetched_sources.add(ch)
            print(f"  Got {len(items)} items")
        except Exception as e:
            print(f"  Error: {e}")

    for feed in RSS_FEEDS:
        print(f"Fetching RSS {feed['name']}...")
        items = parse_rss(feed["url"], feed["name"])
        if items:
            fetched_sources.add(feed["name"])
            for item in items:
                key = f"{feed['name']}:{item['text'][:80]}"
                if key not in seen:
                    seen.add(key)
                    all_news.append(item)

    try:
        yt_items = fetch_youtube.build_youtube_items()
        for item in yt_items:
            key = f"{item['channel']}:{item['link']}"
            if key not in seen:
                seen.add(key)
                all_news.append(item)
                fetched_sources.add(fetch_youtube.OUTPUT_CHANNEL)
    except Exception as e:
        print(f"  YouTube integration error: {e}")

    if not fetched_sources:
        print("All sources failed to fetch. Keeping existing news.json.")
        return

    for item in existing:
        ch = item.get("channel", "")
        if ch in (TELEGRAM_CHANNELS + [f["name"] for f in RSS_FEEDS]) and ch not in fetched_sources:
            key = f"{ch}:{item.get('text', '')[:80]}"
            if key not in seen:
                seen.add(key)
                all_news.append(item)
                print(f"  Kept existing items from {ch} (fetch failed)")

    all_news = assign_dates(all_news)

    now = datetime.now(ARABIC_TZ)
    cutoff = now - timedelta(hours=HOURS_WINDOW)
    yt_cutoff = now - timedelta(hours=YT_WINDOW)
    filtered = []
    youtube_top = []
    for item in all_news:
        if item.get("source") == "youtube":
            dt = parse_sort_key(item.get("sort_key", ""))
            if dt is not None and dt >= yt_cutoff:
                youtube_top.append(item)
            continue
        sk = item.get("sort_key", "")
        dt = parse_sort_key(sk)
        if dt is None:
            continue
        if dt >= cutoff:
            filtered.append(item)
    print(f"  Filtered to last {HOURS_WINDOW}h: {len(filtered)} of {len(all_news)} items")
    print(f"  YouTube (top, <{YT_WINDOW}h): {len(youtube_top)}")

    youtube_top.sort(key=lambda x: x.get("sort_key", ""), reverse=True)
    filtered.sort(key=lambda x: x.get("sort_key", ""), reverse=True)
    all_news = youtube_top + filtered
    all_news = all_news[:MAX_ITEMS]

    for item in all_news:
        item.pop("sort_key", None)
        item.pop("source", None)
        item.pop("day_only", None)

    all_news = translate_english_items(all_news)

    with open(OUTPUT_FILE, "w", encoding="utf-8") as f:
        json.dump(all_news, f, ensure_ascii=False, indent=2)

    print(f"Total: {len(all_news)} items saved to {OUTPUT_FILE}")


if __name__ == "__main__":
    main()
