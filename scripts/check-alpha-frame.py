"""Check frame compatibility only. No player activation or media requests."""
import faulthandler
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright

web = "https://ronu.one/radio/"
provider = "https://aovivo.alphafm.com.br/"
root = Path("docs/radio").resolve()
real_panel = (root / "alpha.js").exists()
faulthandler.dump_traceback_later(38,exit=True)
counts = {}

def route_request(route):
    req = route.request
    url = urlsplit(req.url)
    kind = req.resource_type
    counts[kind]=counts.get(kind,0)+1
    if counts[kind] in [1,2,10,100,1000]:
        print('Requests',kind,counts[kind],url.hostname)
    if url.scheme != 'https' or req.method != 'GET':
        return route.abort()
    if url.hostname == 'ronu.one' and url.path.startswith('/radio/'):
        if not real_panel:
            return route.fulfill(content_type='text/html', body=(
                '<iframe id="alphaFrame" sandbox="allow-scripts allow-same-origin" '
                'allow="autoplay \'none\'" width="388" height="520" src="'+provider+'"></iframe>'))
        file = (root / (url.path[7:] or 'index.html')).resolve()
        if root in file.parents and file.is_file():
            return route.fulfill(path=file)
    if url.hostname == 'aovivo.alphafm.com.br':
        if req.resource_type == 'document' and req.url == provider:
            return route.continue_()
        if req.resource_type in ('script', 'stylesheet', 'font') and url.path.endswith(('.css','.js','.woff','.woff2')):
            return route.continue_()
    return route.abort()

def headers(res):
    if res.url == provider:
        print('Official page HTTP',res.status)
        print('X-Frame-Options',res.headers.get('x-frame-options','none'))
        print('Frame restrictions',[s.strip() for s in res.headers.get('content-security-policy','').split(';') if 'frame-ancestors' in s])

print('Checking player controls without media access')
with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='chrome',args=['--disable-background-networking'])
    ctx = browser.new_context(service_workers='block', viewport={'width':1360,'height':880})
    ctx.route('**/*',route_request)
    ctx.route_web_socket('**/*',lambda ws:ws.close())
    page = ctx.new_page()
    page.set_default_timeout(12000)
    page.on('response',headers)
    page.on('pageerror',lambda e: print('Script error',type(e).__name__,str(e).split(':')[0][:40]))
    page.goto(web+'#sao-paulo',wait_until='domcontentloaded')
    print('Dashboard loaded',real_panel)
    if real_panel:
        page.locator('#officialAlpha').click()
    frame = page.frame_locator('#alphaFrame')
    frame.locator('body').wait_for(state='attached')
    print('Frame origin', [urlsplit(f.url).hostname for f in page.frames])
    print('HTML loaded',frame.locator('body').evaluate("b=>[b.childElementCount,document.scripts.length,document.title]"))
    frame.locator('button').first.wait_for(state='attached',timeout=15000)
    print('Rendered controls',frame.locator('button').count())
    for width,height in [(1360,880),(375,760)]:
        page.set_viewport_size({'width':width,'height':height})
        print('Layout',width,frame.locator('body').evaluate("""b=>[innerWidth,innerHeight,b.scrollWidth,b.scrollHeight,
          [...b.querySelectorAll('button')].slice(0,10).map(el=>[el.title.slice(0,40),el.getAttribute('aria-label')?.slice(0,40),el.offsetWidth,el.offsetHeight,Math.round(el.getBoundingClientRect().y)])]"""))
    if real_panel:
        original=page.locator('#alphaFrame').element_handle().content_frame()
        page.locator('#alphaMinimize').click()
        page.locator('#alphaRestore').click()
        assert not original.is_detached() and len(ctx.pages)==1
        page.locator('#alphaStop').click()
        assert page.locator('#alphaFrame').count()==0
        print('One tab, same frame on restore, frame removed on stop')
    browser.close()
