"""Check the official controls using a local calibration tone. No external media."""
import io
import math
import re
import sys
import wave
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright

web = "https://ronu.one/radio/"
provider = "https://aovivo.alphafm.com.br/"
root = Path("docs/radio").resolve()
media_requests = []
test = io.BytesIO()
with wave.open(test,'wb') as wav:
    wav.setparams((1,1,16000,0,'NONE','NONE'))
    second = bytes(128+round(6*math.sin(2*math.pi*997*i/16000)) for i in range(16000))
    wav.writeframes(second*40)
tone = test.getvalue()

def route_request(route):
    req = route.request
    url = urlsplit(req.url)
    if req.resource_type=='media':
        media_requests.append('fixture')
        headers={'Access-Control-Allow-Origin':'*','Accept-Ranges':'bytes','Cache-Control':'no-store'}
        match=re.fullmatch(r'bytes=(\d+)-(\d*)',req.headers.get('range',''))
        if not match:
            return route.fulfill(content_type='audio/wav',body=tone,headers=headers)
        start=int(match[1])
        stop=min(len(tone)-1,int(match[2] or len(tone)-1))
        if start>stop:
            return route.fulfill(status=416)
        headers['Content-Range']=f'bytes {start}-{stop}/{len(tone)}'
        return route.fulfill(status=206,content_type='audio/wav',body=tone[start:stop+1],headers=headers)
    if url.scheme != 'https' or req.method != 'GET':
        return route.abort()
    if url.hostname == 'ronu.one' and url.path.startswith('/radio/'):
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

print('Checking player controls without external media access')
with sync_playwright() as pw:
    firefox = '--firefox' in sys.argv
    browser = pw.firefox.launch(headless=False) if firefox else pw.chromium.launch(
        channel='chrome',headless=False,args=['--disable-background-networking','--mute-audio'],
        ignore_default_args=['--disable-backgrounding-occluded-windows',
                             '--disable-background-timer-throttling','--disable-renderer-backgrounding'])
    ctx = browser.new_context(service_workers='block', viewport={'width':1360,'height':880})
    ctx.route('**/*',route_request)
    # Keep intercepted sockets unconnected. Do not contact the station's audio service.
    ctx.route_web_socket('**/*',lambda ws:None)
    # Measure only the test WAV, including players whose audio node is detached.
    ctx.add_init_script("""{
      window.testEvents=[];
      const stamp=(a,event)=>window.testEvents.push([event,Math.round(a.currentTime*100)/100,a.readyState]);
      const play=HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play=function(...args){
        if(this instanceof HTMLAudioElement){
          if(window.testMeter!==this){
            for(const k of ['play','playing','pause','error','waiting','ended','emptied'])
              this.addEventListener(k,()=>stamp(this,k));
          }
          window.testMeter=this;
          stamp(this,'request');
        }
        const result=play.apply(this,args);
        if(result)result.catch(e=>stamp(this,e.name));
        return result;
      };
    }""")
    page = ctx.new_page()
    if not firefox:
        # Playwright emulates a focused page by default, even on a background tab.
        session = ctx.new_cdp_session(page)
        session.send('Emulation.setFocusEmulationEnabled', {'enabled':False})
    page.set_default_timeout(12000)
    page.on('response',headers)
    page.goto(web+'#sao-paulo',wait_until='domcontentloaded')
    page.locator('#officialAlpha').click()
    frame = page.frame_locator('#alphaFrame')
    frame.locator('button').first.wait_for(state='attached',timeout=15000)
    print('Frame origin', [urlsplit(f.url).hostname for f in page.frames])
    print('HTML loaded',frame.locator('body').evaluate("b=>[b.childElementCount,document.scripts.length,document.title]"))
    print('Rendered controls',frame.locator('button').count())
    for width,height in [(1360,880),(375,760)]:
        page.set_viewport_size({'width':width,'height':height})
        print('Layout',width,frame.locator('body').evaluate("""b=>[innerWidth,innerHeight,b.scrollWidth,b.scrollHeight,
          [...b.querySelectorAll('button')].filter(el=>el.offsetWidth&&el.offsetHeight&&el.getBoundingClientRect().top<innerHeight).map(el=>[el.title.slice(0,30),el.getAttribute('aria-label')?.slice(0,30),el.querySelector('svg')?.getAttribute('class')?.split(' ').slice(0,2),el.offsetWidth,Math.round(el.getBoundingClientRect().top)])]"""))
    original=page.locator('#alphaFrame').element_handle().content_frame()
    def meter():
        return original.evaluate("""()=>{const m=window.testMeter||document.querySelector('audio');
               return m ? [m.currentTime,m.paused,m.readyState,m.duration===40] : null}""")
    page.wait_for_timeout(1800)
    print('Before Play',meter(),original.evaluate('window.testEvents.slice(-8)'))
    play=original.locator('button[title="Play" i]:visible, button[aria-label="Play" i]:visible, button:has(svg.lucide-play):visible')
    if not play.count():
        play=original.get_by_role('button', name=re.compile('^play$|reproduzir|ouvir ao vivo|^tocar$',re.I))
    print('Play controls',play.count())
    for attempt in range(2):
        if meter() and not meter()[1]: break
        if play.count()!=1: break
        play.evaluate('el=>el.scrollIntoView({block:"center"})')
        play.click(timeout=5000)
        page.wait_for_timeout(1800)
        print('After Play',attempt,meter(),original.evaluate('window.testEvents.slice(-10)'))
    prior=meter()
    print('Test signal before minimize',prior,'local media responses',len(media_requests))
    page.locator('#alphaMinimize').click()
    page.wait_for_timeout(4200)
    after=meter()
    print('Test signal with controls minimized',after,'local media responses',len(media_requests),original.evaluate('window.testEvents.slice(-10)'))
    assert prior and prior[3] and not prior[1] and media_requests, 'Calibration signal did not start'
    assert after[0]-prior[0]>3.8 and not after[1]
    # In Firefox each Playwright page opens in a separate foreground window.
    # Use real tabs in headed Chrome to test document visibility changes.
    if not firefox:
        assert not page.evaluate('document.hidden') and len(ctx.pages)==1
        other=ctx.new_page()
        other.bring_to_front()
        for _ in range(20):
            if page.evaluate('document.hidden'): break
            other.wait_for_timeout(150)
        assert page.evaluate('document.hidden'), 'Expected an inactive browser tab'
        print('Player hidden',original.evaluate('document.hidden'))
        start=meter()
        other.wait_for_timeout(10000)
        end=meter()
        assert original.evaluate('document.hidden')
        print('Official UI in background',start,end)
        other.close()
        page.bring_to_front()
        assert not page.evaluate('document.hidden')
        assert end[0]-start[0]>9.5 and not end[1]
    page.locator('#alphaRestore').click()
    assert not original.is_detached() and len(ctx.pages)==1
    page.locator('#alphaStop').click()
    assert page.locator('#alphaFrame').count()==0
    print('One tab, same frame on restore, frame removed on stop')
    browser.close()
