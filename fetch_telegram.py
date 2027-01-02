#!/usr/bin/env python3
"""يجمع أحدث المنشورات والفيديوهات من قنوات تيليجرام العامة ويحفظها في telegram.json.

لإضافة قناة: أضف اسمها هنا، ثم أضف اسمها الظاهر في SOURCES داخل assets/app.js.
"""
import json
import re
import time
from datetime import datetime, timedelta, timezone

import requests
from bs4 import BeautifulSoup

import fetch_news

CHANNELS = ["ajanews", "almayadeen", "QudsN", "alalamarabic", "PressTV",
            "alakhbar_news", "newnewsontelegram"]
OUTPUT_FILE = "telegram.json"
TZ = timezone(timedelta(hours=4))  # توقيت مسقط
PAGES, PER_CHANNEL, HOURS = 2, 35, 48


def text_of(el):
    for br in el.find_all("br"):
        br.replace_with("\n")
    lines = [re.sub(r"[ \t\xa0]+", " ", line).strip() for line in el.get_text().split("\n")]
    return re.sub(r"\n{2,}", "\n", "\n".join(lines)).strip()[:1200]


def background(el):
    m = re.search(r"url\(['\"]?(https://[^'\")]+)", el.get("style", "")) if el else None
    return m.group(1) if m else ""


def parse(html, channel):
    items = []
    for msg in BeautifulSoup(html, "html.parser").select(".tgme_widget_message[data-post]"):
        when = msg.select_one(".tgme_widget_message_date time[datetime]")
        if not when or "service_message" in msg.get("class", []):
            continue
        text_el = msg.select_one(".tgme_widget_message_text.js-message_text") or msg.select_one(".tgme_widget_message_text")
        text = text_of(text_el) if text_el else ""
        video = msg.select_one(".tgme_widget_message_video_player")
        if not video and len(text) < 10:
            continue
        duration = msg.select_one(".message_video_duration")
        photo = msg.select_one(".tgme_widget_message_video_thumb" if video else ".tgme_widget_message_photo_wrap")
        items.append({
            "channel": channel,
            "text": text,
            "link": "https://t.me/" + msg["data-post"],
            "image": background(photo),
            "video": bool(video),
            # المقاطع الكبيرة لا يشغّلها تيليجرام خارج تطبيقه، فتأتي بلا وسم video
            "playable": bool(video and video.select_one("video[src]")),
            "duration": duration.get_text(strip=True) if duration else "",
            "views": fetch_news.parse_views(msg),
            "ts": datetime.fromisoformat(when["datetime"]).astimezone(TZ).isoformat(),
        })
    return items


def fetch(channel):
    items, before = {}, None
    for _ in range(PAGES):
        r = requests.get(f"https://t.me/s/{channel}", params={"before": before} if before else None,
                         headers=fetch_news.HEADERS, timeout=30)
        r.raise_for_status()
        page = parse(r.text, channel)
        if not page:
            break
        items.update({i["link"]: i for i in page})
        before = min(int(i["link"].rsplit("/", 1)[1]) for i in page)
        time.sleep(0.5)
    return sorted(items.values(), key=lambda i: i["ts"], reverse=True)


def main():
    print("Fetching Telegram channels...")
    try:
        with open(OUTPUT_FILE, encoding="utf-8") as f:
            previous = json.load(f)
    except (FileNotFoundError, json.JSONDecodeError):
        previous = []
    for i in previous:
        if i.get("original"):
            fetch_news._translation_cache[i["original"]] = i["text"]

    cutoff = datetime.now(TZ) - timedelta(hours=HOURS)
    fresh, kept = [], []
    for channel in CHANNELS:
        try:
            items = fetch(channel)
        except Exception as e:
            print(f"  {channel}: failed: {e}")
            items = []
        if not items:
            old = [i for i in previous if i["channel"] == channel]
            print(f"  {channel}: kept {len(old)} previous posts")
            kept += old
            continue
        recent = [i for i in items if datetime.fromisoformat(i["ts"]) >= cutoff][:PER_CHANNEL]
        print(f"  {channel}: {len(items)} read, {len(recent)} recent, {sum(i['video'] for i in recent)} videos, latest {items[0]['ts']}")
        fresh += recent
    result = fetch_news.translate_english_items(fresh) + [i for i in kept if datetime.fromisoformat(i["ts"]) >= cutoff]
    if not result:
        print("  No posts. Keeping the existing file.")
        return
    result.sort(key=lambda i: i["ts"], reverse=True)
    with open(OUTPUT_FILE, "w", encoding="utf-8") as f:
        json.dump(result, f, ensure_ascii=False, indent=1)
    print(f"  {len(result)} posts saved")


if __name__ == "__main__":
    main()
