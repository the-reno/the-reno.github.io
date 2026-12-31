"""Check the official controls using a local calibration tone. No external media."""
import base64
import io
import math
import re
import subprocess
import sys
import tempfile
import wave
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright

web = "https://ronu.one/radio/"
provider = "https://aovivo.alphafm.com.br/"
webkit = '--webkit' in sys.argv
root = Path("docs/radio").resolve()
media_requests = []
probes = []
test = io.BytesIO()
with wave.open(test,'wb') as wav:
    wav.setparams((1,2,44100,0,'NONE','NONE'))
    second = b''.join(round(630*math.sin(2*math.pi*997*i/44100)).to_bytes(2,'little',signed=True)
                      for i in range(44100))
    wav.writeframes(second*40)
tone = test.getvalue()
if webkit:
    with tempfile.TemporaryDirectory() as folder:
        src=Path(folder)/'calibration.wav'
        dest=Path(folder)/'calibration.m4a'
        src.write_bytes(tone)
        subprocess.run(['afconvert','-f','m4af','-d','aac','-b','64000',src,dest],check=True)
        test_url='data:audio/mp4;base64,'+base64.b64encode(dest.read_bytes()).decode('ascii')

def route_request(route):
    req = route.request
    url = urlsplit(req.url)
    if (req.method=='HEAD' and req.url == provider) or url.hostname=='raw.githubusercontent.com':
        probes.append(req.method)
        return route.abort()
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
            if webkit:
                # Safari's media process can run outside Playwright's route interceptor.
                # Append a second policy, keeping any provider frame restrictions intact.
                response=route.fetch(max_redirects=0)
                assert response.status==200, 'Unexpected player response'
                policy="media-src blob: data:; connect-src 'none'; child-src 'none'; object-src 'none'"
                prior=response.headers.get('content-security-policy','')
                return route.fulfill(response=response,headers={**response.headers,'content-security-policy':
                    (prior+', ' if prior else '')+policy})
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
    browser = pw.webkit.launch(headless=True) if webkit else pw.firefox.launch(headless=False) if firefox else pw.chromium.launch(
        channel='chrome',headless=False,args=['--disable-background-networking','--mute-audio'],
        ignore_default_args=['--disable-backgrounding-occluded-windows',
                             '--disable-background-timer-throttling','--disable-renderer-backgrounding'])
    device=pw.devices['iPhone 13'] if webkit else dict(viewport={'width':1360,'height':880})
    ctx = browser.new_context(service_workers='block', **device)
    def activate(control):
        if webkit: control.tap(timeout=8000)
        else: control.click(timeout=8000)
    ctx.route('**/*',route_request)
    # Keep intercepted sockets unconnected. Do not contact the station's audio service.
    ctx.route_web_socket('**/*',lambda ws:None)
    if webkit:
        ctx.add_init_script("""if(location.origin==='https://aovivo.alphafm.com.br'){
          const local='CALIBRATION_URL';
          window.testSource=local;
          const proto=HTMLMediaElement.prototype;
          const descriptor=Object.getOwnPropertyDescriptor(proto,'src');
          Object.defineProperty(proto,'src',{...descriptor,set(value){
            descriptor.set.call(this,this instanceof HTMLAudioElement && value ? local : value);
          }});
          const nativePlay=proto.play;
          proto.play=function(...args){
            if(this instanceof HTMLAudioElement && this.src!==local)this.src=local;
            return nativePlay.apply(this,args);
          };
        }""".replace('CALIBRATION_URL',test_url))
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
    page.set_default_timeout(12000)
    page.on('response',headers)
    def observe_request(req):
        if req.resource_type in ('xhr','fetch') and req.frame == page.main_frame:
            # The wheel and hands use a local mesh. Keep all signal probes forbidden.
            if req.method=='GET' and req.url.split('?',1)[0]==web+'v5-driver.bin':
                return
            probes.append(req.resource_type)
    page.on('request', observe_request)
    page.goto(web+'#sao-paulo',wait_until='domcontentloaded')
    assert not page.locator('dialog[open],#world,#globe,#testAlpha,#signalBar,'
                            '#driveStart,#driveExit,.ignition,#power,#ridePower,#love,#saveStation').count()
    def check_player(connected=True):
        assert page.locator('#alphaFrame').count()==int(connected)
        assert page.locator('#reconnect').is_enabled()==connected
    check_player()
    assert page.locator('#alphaPanel.stowed').count()==1 and page.locator('#alphaPanel').is_hidden()
    original=page.locator('#alphaFrame').element_handle().content_frame()
    page.locator('#driveTools').wait_for()
    page.wait_for_function("()=>Number(document.getElementById('tripSpeed').textContent)>11")
    # Start without any interaction. Pause during multi-size layout checks so
    # the radio's moving buttons have a stable hit target on every device.
    activate(page.locator('#drivePause'))
    print('One minimized player and a moving car before first input')
    assert page.locator('#station').inner_text().lower() == 'alpha fm'
    # The notebook opens from the center console or the compact toolbar.
    assert not page.locator('#book time, #caption, .print-bottom').count()
    assert not page.locator('.album').text_content().strip()
    page.evaluate("document.fonts.ready.then(()=>true)")
    fold = page.locator('#fold')
    notes_button = page.locator('#driveNotes')
    book = page.locator('#book')
    def check_notebook(opened):
        (fold if opened else notes_button).wait_for(state='visible')
        book.wait_for(state='visible' if opened else 'hidden')
        for button in (fold,notes_button):
            assert button.get_attribute('aria-expanded') == str(opened).lower(), page.viewport_size
        # Measure settled pages, without waiting on any looping cabin motion.
        page.locator('#journal').evaluate("""el=>Promise.allSettled(
            el.getAnimations({subtree:true})
              .filter(a=>Number.isFinite(a.effect?.getComputedTiming().endTime))
              .map(a=>a.finished)).then(()=>true)""")

    def toggle_notebook(opened):
        activate(notes_button if opened else fold)
        check_notebook(opened)

    def check_mounts():
        assert page.locator('.album .tape:visible').count()==2, ('Missing tape',page.viewport_size)
        # Two rotated bounding boxes can touch without their paper edges touching.
        # Sample the intersection to check that the prints themselves overlap.
        assert page.locator('.album').evaluate("""album=>{
            album.scrollIntoView({block:'center',behavior:'instant'});
            const prints=[...album.querySelectorAll('.print')];
            const [a,b]=prints.map(p=>p.getBoundingClientRect());
            const left=Math.max(0,a.left,b.left), right=Math.min(innerWidth,a.right,b.right);
            const top=Math.max(0,a.top,b.top), bottom=Math.min(innerHeight,a.bottom,b.bottom);
            if (right<=left || bottom<=top) return false;
            for (let i=1;i<10;i++) for (let j=1;j<10;j++) {
                const stack=document.elementsFromPoint(left+(right-left)*i/10,top+(bottom-top)*j/10);
                if (prints.every(p=>stack.includes(p))) return true;
            }
            return false;
        }"""), ('Prints do not overlap',page.viewport_size)

    def check_photo(selector):
        assert page.locator(selector).evaluate("""async img=>{
            await img.decode();
            const w=img.clientWidth, h=img.clientHeight;
            const paper=getComputedStyle(img.parentElement);
            if (paper.paddingBottom!==paper.paddingTop || paper.paddingLeft!==paper.paddingTop ||
                !parseFloat(paper.borderTopLeftRadius)) return false;
            const rect=img.getBoundingClientRect();
            if (rect.left < -1 || rect.right > innerWidth+1) return false;
            if (img.id==='enlargement' && (rect.top < -1 || rect.bottom > innerHeight+1)) return false;
            return w>0 && h>0 && Math.abs(h - w*img.naturalHeight/img.naturalWidth)<=1;
        }"""), ('Photo cropped or hidden', selector, page.viewport_size)

    for width,height in [(844,390),(1024,768),(768,1024),(320,568),(390,844),(1360,880)]:
        page.set_viewport_size({'width':width,'height':height})
        page.wait_for_function('width=>Math.abs(innerWidth-width)<=1',arg=width,timeout=3500)
        page.evaluate('window.scrollTo(0,0)')
        check_notebook(False)
        assert notes_button.evaluate("""button=>{
            const r=button.getBoundingClientRect();
            return button.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2))
        }"""), ('Notebook obstructed',width,height)
        toggle_notebook(True)
        check_mounts()
        for photo in ('#rubaiyat img','#dinhos img'):
            check_photo(photo)
            assert page.locator(photo).evaluate("""img=>{
                img.scrollIntoView({block:'center',behavior:'instant'});
                const r=img.getBoundingClientRect();
                return img.closest('button').contains(document.elementFromPoint(
                    r.left+r.width/2,r.top+r.height/2))
            }"""), ('Photo obstructed',photo,width,height)
        activate(page.locator('#dinhos'))
        check_photo('#enlargement')
        assert page.locator('#snapshot').evaluate("""dialog=>{
            const p=dialog.querySelector('.photo-paper').getBoundingClientRect();
            return dialog.open && [...dialog.querySelectorAll('button')].every(btn=>{
                const r=btn.getBoundingClientRect();
                return r.width>=44 && r.height>=44 &&
                    (r.right<=p.left || r.left>=p.right || r.bottom<=p.top || r.top>=p.bottom) &&
                    btn.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));
            });
        }"""), ('Viewer controls obstructed',width,height)
        activate(page.locator('#closePhoto'))
        if width==390:
            notes=page.locator('#notes')
            notes.fill('Lunch on Alameda Santos')
            toggle_notebook(False)
            toggle_notebook(True)
            assert notes.input_value()=='Lunch on Alameda Santos'
        toggle_notebook(False)
    page.set_viewport_size(device['viewport'])
    page.evaluate('window.scrollTo(0,0)')
    print('Both prints, notebook and external viewer controls reachable at six viewport sizes')
    print('Notebook opens and closes, preserves notes and displays two overlapping, taped prints')
    activate(page.locator('#station'))
    page.locator('#alphaPanel').wait_for(state='visible')
    check_player()
    assert not original.is_detached(), 'Opening the player replaced the automatic connection'
    frame = page.frame_locator('#alphaFrame')
    frame.locator('button').first.wait_for(state='attached',timeout=15000)
    print('Frame origin', [urlsplit(f.url).hostname for f in page.frames])
    print('HTML loaded',frame.locator('body').evaluate("b=>[b.childElementCount,document.scripts.length,document.title]"))
    print('Rendered controls',frame.locator('button').count())
    for width,height in ([(390,844)] if webkit else [(1360,880),(375,760)]):
        page.set_viewport_size({'width':width,'height':height})
        print('Layout',width,frame.locator('body').evaluate("""b=>[innerWidth,innerHeight,b.scrollWidth,b.scrollHeight,
          [...b.querySelectorAll('button')].filter(el=>el.offsetWidth&&el.offsetHeight&&el.getBoundingClientRect().top<innerHeight).map(el=>[el.title.slice(0,30),el.getAttribute('aria-label')?.slice(0,30),el.querySelector('svg')?.getAttribute('class')?.split(' ').slice(0,2),el.offsetWidth,Math.round(el.getBoundingClientRect().top)])]"""))
    def meter():
        return original.evaluate("""()=>{const m=window.testMeter||document.querySelector('audio');
               return m ? [m.currentTime,m.paused,m.readyState,Math.abs(m.duration-40)<0.2,
                 m.error?.code,m.currentSrc?.slice(0,15)] : null}""")
    page.wait_for_timeout(1800)
    print('Before Play',meter(),original.evaluate('window.testEvents.slice(-8)'))
    play=original.locator('button[title="Play" i]:visible, button[aria-label="Play" i]:visible, button:has(svg.lucide-play):visible')
    if not play.count():
        play=original.get_by_role('button', name=re.compile('^play$|reproduzir|ouvir ao vivo|^tocar$',re.I))
    print('Play controls',play.count())
    reconnect=original.locator('button[aria-label*="Reconectar" i]:visible')
    for attempt in range(4):
        if meter() and not meter()[1]: break
        dialog=original.locator('[role=dialog]:visible')
        if dialog.count():
            print('Prompt',dialog.first.inner_text()[:200])
            dismiss=dialog.first.get_by_role('button',name=re.compile('fechar|close|agora n.o|mais tarde|cancelar|depois|continuar no navegador|n.o, obrigado',re.I))
            if not dismiss.count():
                dismiss=dialog.first.locator('button:has(svg.lucide-x)')
            if not dismiss.count(): break
            activate(dismiss.first)
            page.wait_for_timeout(500)
            continue
        action=reconnect if reconnect.count() else play
        if action.count()!=1: break
        print('Action',action.get_attribute('aria-label'))
        action.evaluate('el=>el.scrollIntoView({block:"center"})')
        activate(action)
        page.wait_for_timeout(1800)
        print('After Play',attempt,meter(),original.evaluate('window.testEvents.slice(-10)'))
    if webkit and not meter() and reconnect.count()==1:
        # With external media blocked, Alpha's iOS UI may show its own outage
        # overlay before creating any audio element. Test that state explicitly,
        # then exercise the host's controls with an independent HTMLAudioElement.
        print('WebKit official UI reports interruption before audio. Verifying its recovery controls.')
        assert reconnect.is_visible()
        activate(page.locator('#alphaMinimize'))
        activate(page.locator('#officialAlpha'))
        assert not original.is_detached() and len(ctx.pages)==1
        print('WebKit isolated in-frame test begins. The following audio is a separate fixture.')
        def fixture(route):
            if route.request.resource_type!='document':
                return route.fallback()
            route.fulfill(content_type='text/html',body="""<!doctype html>
                <meta name="viewport" content="width=device-width">
                <button style="padding:30px">Start tone</button>
                <script>
                  window.testSource='CALIBRATION_URL';
                  const tone = new Audio(window.testSource);
                  document.querySelector('button').onclick=()=>tone.play();
                </script>""".replace('CALIBRATION_URL',test_url))
        ctx.route(provider,fixture)
        activate(page.locator('#alphaReload'))
        tone_button=frame.get_by_role('button',name='Start tone')
        tone_button.wait_for()
        original=page.locator('#alphaFrame').element_handle().content_frame()
        activate(tone_button)
        page.wait_for_timeout(1600)
    prior=meter()
    print('Test signal before minimize',prior,'local media responses',len(media_requests))
    activate(page.locator('#alphaMinimize'))
    page.wait_for_timeout(4200)
    after=meter()
    print('Test signal with controls minimized',after,'local media responses',len(media_requests),original.evaluate('window.testEvents.slice(-10)'))
    local=original.evaluate('window.testMeter?.currentSrc===window.testSource && !!window.testSource') if webkit else bool(media_requests)
    assert prior and prior[3] and not prior[1] and local, 'Calibration signal did not start'
    assert after[0]-prior[0]>3.8 and not after[1]
    activate(page.locator('#officialAlpha'))
    assert not original.is_detached() and len(ctx.pages)==1
    page.wait_for_timeout(600)
    restored=meter()
    assert restored and restored[3] and not restored[1] and restored[0]>after[0]
    print('Same local calibration signal after restoring',restored,'WebKit fixture',webkit)
    for selector in ('#officialAlpha','#station','#read','#tune','#volume'):
        activate(page.locator('#alphaMinimize'))
        activate(page.locator(selector))
        assert page.locator('#alphaPanel').is_visible()
        check_player()
        assert not original.is_detached()
    activate(page.locator('#alphaMinimize'))
    toggle_notebook(True)
    activate(page.locator('#rubaiyat'))
    assert page.locator('#snapshot').is_visible()
    for photo in ('rubaiyat','dinhos'):
        if photo == 'dinhos':
            activate(page.locator('#otherPhoto'))
        check_photo('#enlargement')
        src = page.locator('#enlargement').get_attribute('src')
        assert urlsplit(src).path.endswith(f'/{photo}.webp')
        assert src == page.locator(f'#{photo} img').evaluate('img=>img.src')
    print('Both notebook photos decoded without cropping and match their enlargements')
    activate(page.locator('#closePhoto'))
    assert page.locator('.print img').evaluate_all('images=>images.length===2 && images.every(i=>i.naturalWidth>0)')
    toggle_notebook(False)
    check_player()
    assert not original.is_detached()
    # The embedded-player layout test above finishes at phone width.
    # Restore desktop for Chrome and Firefox. WebKit keeps the iPhone view.
    page.set_viewport_size(device['viewport'])
    activate(page.locator('#drivePause'))
    def driver_displays():
        # Compare the actual rendered pixels, independent of CSS cabin movement.
        return page.evaluate("""()=>{
            const sample=document.createElement('canvas');
            sample.width=192; sample.height=96;
            const ctx=sample.getContext('2d');
            return ['rearGlass','sideGlass','instruments'].map(id=>{
                const canvas=document.getElementById(id);
                ctx.clearRect(0,0,192,96);
                ctx.drawImage(canvas,0,0,192,96);
                return sample.toDataURL();
            });
        }""")

    def check_driver_layout():
        # Compare against the 1920 × 1080 Blender frame, independent of viewport
        # cropping. Allow for the slight rotation and perspective of a moving cabin.
        radio,notes=page.locator('body.pov .cabin').evaluate("""cabin=>{
            const c=cabin.getBoundingClientRect();
            return ['dashboard','driveNotes'].map(id=>{
                const r=cabin.querySelector('#'+id).getBoundingClientRect();
                return [(r.x-c.x)/c.width,(r.y-c.y)/c.height,r.width/c.width,r.height/c.height];
            });
        }""")
        x,y,w,h=radio
        assert .55<x<.61 and .47<y<.53 and .21<w<.27 and .09<h<.15, ('V5 radio misaligned',radio)
        x,y,w,h=notes
        assert .66<x+w/2<.73 and .87<y+h/2<.94 and w>.08 and h>.06, ('V5 notebook misaligned',notes)
        # The two mirror canvases render the rearward road from the driver's seat.
        assert page.locator('#mirrorSelect option').evaluate_all(
            'options=>options.map(option=>option.value)'
        ) == ['rear','wing']
        for selector in ('.spokes','#rearGlass','#sideGlass','#instruments','#mirrorAdjust','#gazeToggle'):
            assert page.locator(selector).evaluate("""el=>{
                const r=el.getBoundingClientRect(),s=getComputedStyle(el);
                const x=r.x+r.width/2,y=r.y+r.height/2;
                return r.width>20 && r.height>10 && s.visibility==='visible' && Number(s.opacity)>0 &&
                       x>0 && x<innerWidth && y>0 && y<innerHeight;
            }"""), ('Driver view off screen',selector,page.viewport_size)
        assert page.locator('.knees').evaluate('el=>el.getBoundingClientRect().top<innerHeight && el.offsetWidth>0')
        for selector in ('#volume','#station','#read','#driveNotes','#tune','#officialAlpha','#reconnect','#gazeToggle'):
            assert page.locator(selector).evaluate("""b=>{
                const r=b.getBoundingClientRect();
                return !b.disabled && b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
            }"""), ('Radio control obstructed',selector,page.viewport_size)

    def cabin_state():
        return page.evaluate("""()=>[
            document.querySelector('.cabin').style.transform,
            document.querySelector('.spokes').style.transform,
            document.querySelector('#speedDial').style.getPropertyValue('--pointer')
        ]""")
    # The car may already be cruising. Request a speed change before comparing
    # the pointer and the motion of the cabin and steering wheel.
    activate(page.locator('#faster'))
    page.wait_for_function("()=>Number(document.getElementById('tripSpeed').textContent)>15")
    if not webkit:
        check_driver_layout()
        live=driver_displays()
    moving=cabin_state()
    page.wait_for_timeout(460)
    assert all(x!=y for x,y in zip(moving,cabin_state())), 'Cabin or instrument not following the road'
    if not webkit:
        for name,before,after in zip(('rear mirror','side mirror','gauges'),live,driver_displays()):
            assert before!=after, ('Frozen driver display',name)
        # Cabin movement can prevent a locator from settling. Hit the actual
        # center of the station control just as a driver would.
        r=page.locator('#station').bounding_box()
        page.mouse.click(r['x']+r['width']/2,r['y']+r['height']/2)
        page.locator('#alphaPanel').wait_for(state='visible')
        activate(page.locator('#alphaMinimize'))
        check_player()
        assert not original.is_detached() and not meter()[1]
    activate(page.locator('#drivePause'))
    stopped=cabin_state()
    def mileage():
        return page.evaluate("""()=>[
          document.getElementById('tripDistance').textContent,
          document.getElementById('tripTime').textContent,
          Number(localStorage.getItem('ronu.sdr.odometer-m'))
        ]""")
    stopped_meter=mileage()
    assert stopped_meter[2]>0, 'No distance accumulated before pause'
    for mode in ('tripDistance','tripTime','odoTotal'):
        activate(page.locator('#meter'))
        assert page.locator('#'+mode).is_visible(), ('Distance selector',mode)
    if not webkit:
        still=driver_displays()
    page.wait_for_timeout(290)
    assert stopped_meter==mileage(), 'Odometer advanced during pause'
    assert stopped==cabin_state(), 'Cabin moving while paused'
    if not webkit:
        assert still==driver_displays(), 'Mirrors or gauges moving while paused'
        print('Desktop mirrors and gauges advance and pause. Radio reachable from behind the wheel')
    activate(page.locator('#drivePause'))
    print('Steering, suspension and speedometer respond to driving and pause together')
    for view in ['chase','road','driver']:
        activate(page.locator('#cameraView'))
        assert page.locator('body').get_attribute('data-camera')==view
        check_player()
    activate(page.locator('#drivePause'))
    assert mileage()[2]>stopped_meter[2], 'Mileage did not advance after resume'
    print('Odometer, trip and driving time survive pause and camera changes')
    check_notebook(False)
    activate(page.locator('#officialAlpha'))
    check_player()
    assert not original.is_detached() and len(ctx.pages)==1
    resumed=meter()
    assert resumed and not resumed[1] and resumed[0]>restored[0], resumed
    print('Local test audio advanced across dashboard interactions',round(resumed[0]-restored[0],2))
    print('Same Alpha frame through radio presets, both photos, three cameras and pause')
    assert page.locator('#alphaAuto').is_checked()
    page.evaluate("window.dispatchEvent(new Event('offline'))")
    assert page.locator('#alphaHint').inner_text()=='Offline'
    page.evaluate("for (let i=0;i<3;i++) window.dispatchEvent(new Event('online'))")
    page.get_by_text('Tap Play if needed',exact=True).wait_for(timeout=14000)
    assert original.is_detached() and page.locator('#alphaFrame').count()==1 and len(ctx.pages)==1
    recovered=page.locator('#alphaFrame').element_handle().content_frame()
    page.evaluate("window.dispatchEvent(new Event('online'))")
    page.wait_for_timeout(1100)
    assert not recovered.is_detached()
    print('Player reloaded once after a simulated network interruption and repeated online events')
    page.evaluate("for (const k of ['offline','online']) window.dispatchEvent(new Event(k))")
    activate(page.locator('#alphaStop'))
    page.wait_for_timeout(1100)
    check_player(False)
    assert not probes, probes
    print('One tab, same frame on restore, stop cancels pending retry, no signal probes')
    saved=mileage()[2]
    page.reload(wait_until='domcontentloaded')
    check_player()
    page.wait_for_function("()=>Number(document.getElementById('tripSpeed').textContent)>0")
    activate(page.locator('#drivePause'))
    assert mileage()[2]>saved, 'Reload did not continue the accumulated odometer'
    assert not probes, probes
    print('Reload preserves and advances the lifetime odometer')
    browser.close()
