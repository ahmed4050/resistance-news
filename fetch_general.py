#!/usr/bin/env python3
"""يجمع الأخبار العامة من خلاصات RSS ويحفظها في general.json.

لكل مصدر: قراءة مباشرة، ثم عبر rss2json إن فشلت، ثم الإبقاء على أخباره السابقة.
"""
import html
import json
import math
import re
import xml.etree.ElementTree as ET
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime

import requests

OUTPUT_FILE = "general.json"
FEEDS = {
    "aljazeera": "https://www.aljazeera.net/rss",
    "bbc": "https://www.bbc.com/arabic/index.xml",
    "skynews": "https://www.skynewsarabia.com/rss.xml",
    "rt": "https://arabic.rt.com/rss/",
    "france24": "https://www.france24.com/ar/rss",
    "aawsat": "https://aawsat.com/feed",
    "arabi21": "https://arabi21.com/feed",
    "alquds": "https://www.alquds.co.uk/feed",
    "almasirah": "https://almasirah.net.ye/feed/rss",
}
HEADERS = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"}
TZ = timezone(timedelta(hours=4))  # توقيت مسقط
PER_SOURCE, MAX_ITEMS, HOURS = 30, 180, 48
SIMILARITY = 0.5
STOP = set("من إلى على في عن مع هذا هذه ذلك التي الذي الذين هو هي أن إن كان كانت قد لا ما لم لن بعد قبل "
           "حتى ثم أو كل بين ضد حول خلال بسبب رغم قال أكد أعلن يوم عام".split())


def clean(text):
    text = re.sub(r"<[^>]*>", " ", html.unescape(text or ""))
    return re.sub(r"\s+", " ", html.unescape(text)).strip()


def http_url(u):
    u = html.unescape((u or "").strip())
    return u if re.match(r"https?://", u, re.I) else ""


def parse_date(s):
    s = (s or "").strip()
    for parse in (lambda: datetime.fromisoformat(s.replace("Z", "+00:00")), lambda: parsedate_to_datetime(s)):
        try:
            dt = parse()
        except (ValueError, TypeError, IndexError):
            continue
        return (dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)).astimezone(TZ)
    return None


def make(channel, title, link, desc, date, image):
    title, link, dt = clean(title), http_url(link), parse_date(date)
    if len(title) < 6 or not link or dt is None:
        return None
    dt = min(dt, datetime.now(TZ))  # بعض الخلاصات تضع وقتًا في المستقبل
    desc = clean(desc)
    if len(desc) > 260:
        desc = desc[:260].rsplit(" ", 1)[0] + "…"
    return {"channel": channel, "text": title, "desc": "" if desc == title else desc, "link": link,
            "image": re.sub(r"^http:", "https:", http_url(image), flags=re.I), "ts": dt.isoformat(timespec="seconds")}


def local(el):
    return el.tag.rsplit("}", 1)[-1].lower()


def parse_feed(channel, content):
    out = []
    for it in ET.fromstring(content.lstrip()).iter():
        if local(it) not in ("item", "entry"):
            continue
        f, image = {}, ""
        for el in it.iter():
            name = local(el)
            if name in ("content", "thumbnail", "enclosure") and el.get("url"):
                kind = el.get("type", "") + el.get("medium", "")
                if not image and (name == "thumbnail" or not kind or "image" in kind):
                    image = el.get("url")
            elif name == "link" and el.get("href"):
                if el.get("rel", "alternate") == "alternate":
                    f.setdefault("link", el.get("href"))
            elif el.text and el.text.strip():
                f.setdefault(name, el.text)
        body = f.get("description") or f.get("summary") or f.get("encoded") or ""
        if not image:
            m = re.search(r"<img[^>]+src=[\"']([^\"']+)", html.unescape(body + f.get("encoded", "")))
            image = m.group(1) if m else ""
        out.append(make(channel, f.get("title"), f.get("link"), body,
                        f.get("pubdate") or f.get("published") or f.get("updated") or f.get("date"), image))
    return [i for i in out if i]


def via_rss2json(channel, url):
    r = requests.get("https://api.rss2json.com/v1/api.json", params={"rss_url": url}, timeout=30)
    r.raise_for_status()
    out = []
    for i in r.json().get("items", []):
        image = (i.get("enclosure") or {}).get("link") or i.get("thumbnail")
        out.append(make(channel, i.get("title"), i.get("link"), i.get("description"), i.get("pubDate"), image))
    return [i for i in out if i]


def direct(channel, url):
    r = requests.get(url, headers=HEADERS, timeout=30)
    r.raise_for_status()
    return parse_feed(channel, r.content)


def fetch(channel, url, previous):
    for name, method in (("direct", direct), ("rss2json", via_rss2json)):
        try:
            items = method(channel, url)
            if items:
                print(f"  {channel}: {len(items)} ({name})")
                return sorted(items, key=lambda i: i["ts"], reverse=True)[:PER_SOURCE]
            print(f"  {channel}: empty ({name})")
        except Exception as e:
            print(f"  {channel}: {name} failed: {e}")
    kept = [i for i in previous if i["channel"] == channel]
    print(f"  {channel}: kept {len(kept)} previous items")
    return kept


def vector(title):
    words = re.sub(r"[^\w\s]", " ", title.lower()).split()
    return Counter(w for w in words if len(w) > 2 and w not in STOP)


def similarity(a, b):
    dot = sum(n * b[w] for w, n in a.items())
    size = math.sqrt(sum(n * n for n in a.values()) * sum(n * n for n in b.values()))
    return dot / size if size else 0


def group(items):
    """يجمع تغطية المصادر المختلفة للخبر نفسه في خبر واحد."""
    out = []
    for item in items:
        vec = vector(item["text"])
        for lead, lead_vec in out:
            names = {lead["channel"], *(a["channel"] for a in lead["also"])}
            if item["channel"] not in names and similarity(vec, lead_vec) >= SIMILARITY:
                lead["also"].append({k: item[k] for k in ("channel", "text", "link", "ts")})
                lead["image"] = lead["image"] or item["image"]
                break
        else:
            out.append(({**item, "also": []}, vec))
    return [lead for lead, _ in out]


def load_previous():
    try:
        with open(OUTPUT_FILE, encoding="utf-8") as f:
            data = json.load(f)
    except (FileNotFoundError, json.JSONDecodeError):
        return []
    flat = []
    for i in data:
        flat.append({**i, "also": []})
        flat += [{"desc": "", "image": "", **a} for a in i.get("also", [])]
    return flat


def main():
    print("Fetching general news...")
    previous = load_previous()
    with ThreadPoolExecutor(5) as pool:
        batches = list(pool.map(lambda kv: fetch(*kv, previous), FEEDS.items()))
    cutoff = datetime.now(TZ) - timedelta(hours=HOURS)
    seen, items = set(), []
    for i in sorted((i for b in batches for i in b), key=lambda i: i["ts"], reverse=True):
        if i["link"] not in seen and datetime.fromisoformat(i["ts"]) >= cutoff:
            seen.add(i["link"])
            items.append(i)
    if not items:
        print("No general news. Keeping the existing file.")
        return
    result = group(items)[:MAX_ITEMS]
    with open(OUTPUT_FILE, "w", encoding="utf-8") as f:
        json.dump(result, f, ensure_ascii=False, indent=1)
    print(f"  {len(result)} stories from {len(items)} items")


if __name__ == "__main__":
    main()
