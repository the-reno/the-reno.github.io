"""Validate the published static site. Does not write files or publish changes."""
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import parse_qs, urlsplit, unquote
import json
import re
import subprocess
import xml.etree.ElementTree as ET

root = Path(__file__).resolve().parents[1]
site = root / 'docs'
errors = []

generated = subprocess.run(['node', str(root/'scripts/build_site.js'), '--check'], capture_output=True, text=True)
if generated.returncode: errors.append(generated.stderr)

class Document(HTMLParser):
    def __init__(self):
        super().__init__()
        self.references = []
        self.metadata = {}
        self.links = []
        self.text = []
    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == 'meta':
            self.metadata[(attrs.get('name') or attrs.get('http-equiv') or '').lower()] = attrs.get('content','')
        if tag == 'link': self.links.append(attrs)
        for attr in ('src', 'href'):
            if attr in attrs: self.references.append(attrs[attr])
    def handle_data(self, data):
        self.text.append(data)

for file in site.rglob('*.html'):
    parsed = Document()
    parsed.feed(file.read_text(encoding='utf-8'))
    if 'content-security-policy' not in parsed.metadata: errors.append(f'{file.relative_to(root)}: missing CSP')
    if 'viewport' not in parsed.metadata: errors.append(f'{file.relative_to(root)}: missing viewport')
    if 'author' in parsed.metadata: errors.append(f'{file.relative_to(root)}: author metadata is not used by this site')
    for ref in parsed.references:
        part = urlsplit(ref)
        if part.scheme or part.netloc or not part.path: continue
        path = site / unquote(part.path).lstrip('/') if part.path.startswith('/') else file.parent / unquote(part.path)
        if path.is_dir(): path = path / 'index.html'
        if not path.exists(): errors.append(f'{file.relative_to(root)}: unresolved local file {part.path}')

for file in site.rglob('*'):
    if file.suffix not in {'.js', '.mjs'}: continue
    result = subprocess.run(['node','--check',str(file)],capture_output=True,text=True)
    if result.returncode: errors.append(result.stderr)

catalogue = subprocess.run(['node','-e', '''
const fs = require('fs'), vm = require('vm');
const dir = process.argv[1], context = {};
vm.createContext(context);
vm.runInContext(fs.readFileSync(dir+'/page-content.js','utf8'),context);
vm.runInContext(fs.readFileSync(dir+'/content.js','utf8'),context);
process.stdout.write(vm.runInContext('JSON.stringify({site:SITE,pages:MAIN_PAGES,topics:TOPICS,gallery:MAKER_GALLERY})',context));
''', str(site)],capture_output=True,text=True)
if catalogue.returncode:
    errors.append(catalogue.stderr)
else:
    data = json.loads(catalogue.stdout)
    ids = {t['id'] for t in data['topics']}
    if len(ids) != len(data['topics']): errors.append('Duplicate article IDs')
    for page in (site/'topic').glob('*/index.html'):
        if page.parent.name not in ids: errors.append(f'Remove obsolete generated article: {page.relative_to(root)}')
    for topic in data['topics']:
        path = topic.get('articleFile','')
        if not re.fullmatch(r'articles/[a-z0-9-]+\.json',path):
            errors.append('Invalid article source path'); continue
        file = site/path
        if not file.is_file(): errors.append(f'Missing article: {path}'); continue
        article = json.loads(file.read_text(encoding='utf-8'))
        if article.get('id') != topic['id']: errors.append(f'Article ID mismatch: {path}')
        if not article.get('sections'): errors.append(f'Empty article: {path}')
        page = site/'topic'/topic['id']/'index.html'
        if not page.is_file(): errors.append(f'Missing static article: {topic["id"]}')
        else:
            article_html = page.read_text(encoding='utf-8')
            parsed = Document()
            parsed.feed(article_html)
            if topic['id'] == 'ronu-nest':
                # ChatGPT should read the same guide a reader can copy or download.
                guide_path = '/assets/ronu-nest/chatgpt-guide.txt'
                guide = (site/guide_path.lstrip('/')).read_text(encoding='utf-8').strip()
                repo = 'the-reno/the-reno.github.io'
                raw = f'https://raw.githubusercontent.com/{repo}/main/docs{guide_path}'
                source = f'https://github.com/{repo}/blob/main/docs{guide_path}'
                chats = [ref for ref in parsed.references if ref.startswith('https://chatgpt.com/?')]
                message = parse_qs(urlsplit(chats[0]).query).get('q', [''])[0] if len(chats) == 1 else ''
                if raw not in message or len(chats[0]) > 2000:
                    errors.append('Ronu Nest: invalid GitHub guide link in ChatGPT starter')
                if guide not in parsed.text or source not in parsed.references or guide_path not in parsed.references:
                    errors.append('Ronu Nest: missing guide copy, source or download')
                setup = next(block for section in article['sections'] for block in section['blocks'] if block['type'] == 'nest-setup')
                if not all(text in message and text in guide for text in setup['chat']['prompt']):
                    errors.append('Ronu Nest: missing offline instructions')
                if not all(step['title'] in guide and step['check'] in guide for step in setup['items']):
                    errors.append('Ronu Nest: guide is missing a setup step or check')
            if parsed.metadata.get('description') != topic['description']: errors.append(f'Article description mismatch: {page}')
            if len(re.findall(r'<h1\b', article_html)) != 1: errors.append(f'Expected one article heading: {page}')
            # Every authored string must occur in the response HTML, before JavaScript runs.
            def prose(value):
                if isinstance(value, str): return [value]
                if isinstance(value, list): return [text for item in value for text in prose(item)]
                if isinstance(value, dict): return [text for key, item in value.items() if key not in ('id','anchor','type') for text in prose(item)]
                return []
            visible_text = re.sub(r'\s+', ' ', ' '.join(parsed.text))
            for text in prose(article['sections']):
                # Split headings have their full wording in an accessible label.
                if re.sub(r'\s+', ' ', text) not in visible_text and text not in article_html:
                    errors.append(f'Article text missing from static HTML: {topic["id"]}: {text[:70]}')
    for page in data['pages'].values():
        for article_id in page.get('articleIds',[]):
            if article_id not in ids: errors.append(f'Unresolved article selection: {article_id}')
    for image in data['gallery']['images']:
        if not (site/image['src'].lstrip('/')).is_file(): errors.append('Missing gallery asset')
        if not image.get('alt','').strip(): errors.append('Missing image description')

    expected_urls = {'https://ronu.one/'}
    expected_urls.update('https://ronu.one/topic/' + topic['id'] + '/' for topic in data['topics'])
    expected_urls.update('https://ronu.one/section/' + section + '/' for section in data['site']['sectionOrder'])
    sitemap = ET.parse(site/'sitemap.xml')
    urls = [loc.text for loc in sitemap.findall('.//{http://www.sitemaps.org/schemas/sitemap/0.9}loc')]
    if set(urls) != expected_urls or len(urls) != len(expected_urls): errors.append('Sitemap must list each canonical page exactly once')
    for url in urls:
        page = site/urlsplit(url).path.lstrip('/')/'index.html'
        if not page.is_file(): errors.append(f'Sitemap URL does not resolve: {url}'); continue
        parsed = Document()
        parsed.feed(page.read_text(encoding='utf-8'))
        canonical = [link.get('href') for link in parsed.links if link.get('rel') == 'canonical']
        if canonical != [url]: errors.append(f'Canonical mismatch: {url}')
        if 'noindex' in parsed.metadata.get('robots', ''): errors.append(f'Sitemap URL is noindex: {url}')
        if not parsed.metadata.get('description'): errors.append(f'Missing description: {url}')
        if any(ref.startswith(('#topic/', '#section/', '#explore')) for ref in parsed.references): errors.append(f'Legacy navigation link: {url}')
    robots = (site/'robots.txt').read_text(encoding='utf-8')
    if 'Sitemap: https://ronu.one/sitemap.xml' not in robots or 'Disallow: /\n' in robots: errors.append('Invalid robots.txt')


# Visitor-record integration checks.
origin = 'https://ronu-records.rafatreno.workers.dev'
required = ['feedback.js','feedback.css','visits.js','records-config.js']
for name in required:
    if not (site/name).is_file(): errors.append(f'Missing visitor-record integration: {name}')
index_text = (site/'index.html').read_text(encoding='utf-8')
if origin not in index_text: errors.append('Worker origin missing from website CSP')
for name in ('feedback.js','visits.js','records-config.js'):
    if name not in index_text: errors.append(f'Website does not load {name}')
records_config = (site/'records-config.js').read_text(encoding='utf-8') if (site/'records-config.js').is_file() else ''
if origin not in records_config or 'enabled: true' not in records_config:
    errors.append('Visitor records are not configured for the verified service')
visits_text = (site/'visits.js').read_text(encoding='utf-8')
if 'Privacy choices' in visits_text or 'localStorage' in visits_text or 'consent:true' in visits_text:
    errors.append('Visitor tracker must not show or require a privacy choice')
for phrase in ('active_seconds','max_scroll','session_id','visibilitychange'):
    if phrase not in visits_text: errors.append(f'Visit engagement tracker missing: {phrase}')
for file in site.rglob('*'):
    if file.is_file() and file.suffix.lower() in {'.html','.js','.css','.json','.txt','.xml'}:
        text_value = file.read_text(encoding='utf-8', errors='ignore')
        if re.search(r"https?://[^/'\"\s]*private[^/'\"\s]*\.(?:workers\.dev|ronu\.one)\b", text_value, re.IGNORECASE):
            errors.append(f'{file.relative_to(root)}: private service URL in public files')
        if 'ADMIN_TOKEN' in text_value:
            errors.append(f'{file.relative_to(root)}: administrator credential name must not be in public site files')

if (site/'CNAME').read_text().strip() != 'ronu.one': errors.append('Custom domain mismatch')
if 'noindex' in (site/'index.html').read_text(): errors.append('Main page must not be noindex')
if errors:
    raise SystemExit('Site validation failed:\n- ' + '\n- '.join(errors))
print('Site validation passed: generated pages, crawlable content, metadata, sitemap, local references, syntax, catalogue and integrations.')
