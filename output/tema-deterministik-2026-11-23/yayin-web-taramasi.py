import csv
import json
import re
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor
from html.parser import HTMLParser
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import urlparse
from urllib.request import Request, urlopen

OUT = Path(__file__).parent
SITEMAP = 'https://promats.com.tr/sitemap.xml'
FORMATTING = re.compile(r'^(?:color|background(?:-.+)?|border(?:-.+)?|margin(?:-.+)?|padding(?:-.+)?|line-height|font(?:-.+)?|letter-spacing|box-shadow|filter|opacity|transition(?:-.+)?|animation(?:-.+)?|transform|height|width|(?:min|max)-(?:width|height)|fill|stroke|gap|outline(?:-.+)?|text-(?:align|shadow|decoration).*)$', re.I)
RAW_COLOR = re.compile(r'^(?:#[\da-f]{3,8}|(?:rgba?|hsla?|oklch)\()', re.I)


class StyleReader(HTMLParser):
    def __init__(self):
        super().__init__()
        self.occurrences = []

    def handle_starttag(self, tag, attrs):
        for key, value in attrs:
            if not value:
                continue
            if key == 'style':
                for decl in value.split(';'):
                    prop, delimiter, val = decl.partition(':')
                    prop, val = prop.strip(), val.strip()
                    if delimiter and FORMATTING.fullmatch(prop) and val:
                        category = 'CSS değişkeni kullanıyor' if 'var(--' in val else 'Yerinde değer'
                        self.occurrences.append((self.getpos()[0], tag, prop, val[:300], category))
            if key in ('fill', 'stroke', 'stop-color') and RAW_COLOR.match(value.strip()):
                self.occurrences.append((self.getpos()[0], tag, key, value[:300], 'SVG renk değeri'))


def request(url):
    return urlopen(Request(url, headers={'User-Agent': 'Promats Theme Audit/1.0'}), timeout=15)


def scan(url):
    try:
        with request(url) as page:
            status, final = page.status, page.url
            html = page.read(8 * 1024 * 1024).decode('utf-8', 'replace')
        parser = StyleReader()
        parser.feed(html)
        return url, status, final, '', parser.occurrences
    except HTTPError as error:
        return url, error.code, error.url, error.reason, []
    except Exception as error:
        return url, 0, '', str(error), []


with request(SITEMAP) as response:
    sitemap = ET.fromstring(response.read())
urls = sorted({
    node.text.strip() for node in sitemap.findall('.//{*}url/{*}loc')
    if node.text and urlparse(node.text.strip()).hostname in {'promats.com.tr', 'www.promats.com.tr'}
})
with ThreadPoolExecutor(max_workers=3) as pool:
    results = list(pool.map(scan, urls))
with (OUT / 'web-canli-html-stilleri.csv').open('w', encoding='utf-8-sig', newline='') as f:
    csvfile = csv.writer(f)
    csvfile.writerow(('Sayfa', 'HTML satırı', 'Öğe', 'Özellik', 'Değer', 'Tür'))
    for url, _, _, _, styles in results:
        csvfile.writerows((url, *row) for row in styles)
summary = [{'url': u, 'status': s, 'final': f, 'error': e, 'inline': len(h)}
           for u, s, f, e, h in results]
(OUT / 'web-canli-rotalar.json').write_text(json.dumps(summary, ensure_ascii=False, indent=2) + '\n')
print(json.dumps({'urls': len(summary), 'http200': sum(s['status']==200 for s in summary), 'inline': sum(s['inline'] for s in summary)}))
