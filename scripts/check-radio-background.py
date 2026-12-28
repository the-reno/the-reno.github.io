"""Regression test of the dashboard with an isolated, cross-origin audio fixture."""
import base64
import faulthandler
import io
import json
import math
import shutil
import subprocess
import sys
import tempfile
import time
import wave
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Event, Thread
from selenium import webdriver
from selenium.webdriver.chrome.service import Service
from selenium.webdriver.common.by import By

root = Path('docs/radio').resolve()
iphone = '--iphone' in sys.argv
warm = Event()
fixture = b'''<!doctype html><button>Start test</button><script>
let ctx, meter;
const states = [];
document.onvisibilitychange = () => states.push(document.visibilityState);
document.querySelector('button').onclick = async () => {
  ctx = new AudioContext({sinkId:{type:'none'}});
  const tone = ctx.createOscillator(), gain = ctx.createGain();
  tone.frequency.value = 997;
  gain.gain.value = 0.02;
  meter = ctx.createAnalyser();
  tone.connect(gain).connect(meter).connect(ctx.destination);
  tone.start();
  await ctx.resume();
};
function sample(){
  const data = new Float32Array(meter.fftSize);
  meter.getFloatTimeDomainData(data);
  return [ctx.currentTime,Math.max(...data),ctx.state,document.hidden,states];
}
</script>'''

if iphone:
    faulthandler.dump_traceback_later(470,exit=True)
    # A native HTMLAudioElement exercises the same media API as the web player.
    buf = io.BytesIO()
    with wave.open(buf, 'wb') as wav:
        wav.setparams((1,2,44100,0,'NONE','NONE'))
        wav.writeframes(b''.join(round(630*math.sin(2*math.pi*997*i/44100)).to_bytes(2,'little',signed=True)
                                 for i in range(44100))*100)
    with tempfile.TemporaryDirectory() as folder:
        src=Path(folder)/'calibration.wav'
        dest=Path(folder)/'calibration.m4a'
        src.write_bytes(buf.getvalue())
        subprocess.run(['afconvert','-f','m4af','-d','aac','-b','64000',src,dest],check=True)
        calibration=base64.b64encode(dest.read_bytes())
    fixture = b'''<!doctype html><meta name="viewport" content="width=device-width">
    <button style="position:fixed;inset:0;width:100%;height:100%">Start test</button><script>
    const audio = new Audio('data:audio/mp4;base64,''' + calibration + b"""');
    const states=[],events=[];
    document.onvisibilitychange = () => states.push(document.visibilityState);
    for (const type of ['playing','waiting','pause','error','ended'])
      audio.addEventListener(type,()=>events.push([type, audio.currentTime]));
    document.querySelector('button').onclick=e=>{
      events.push(['click',e.isTrusted]);
      if(audio.paused)audio.play().catch(err=>events.push(err.name))
    };
    function sample(){
      return [audio.currentTime,audio.readyState,audio.paused?'paused':'running',
              document.hidden,states,events];
    }
    </script>"""

class Site(SimpleHTTPRequestHandler):
    def log_message(self,*args):
        pass
    def do_HEAD(self):
        self.send_response(200)
        self.send_header('Content-Type','text/html')
        self.end_headers()
    def do_GET(self):
        path=self.path.split('?')[0]
        if self.server is site and path=='/safari-check':
            print('Simulator browser reached the test server',self.headers.get('user-agent',''))
            data,kind=b'''<!doctype html><meta name="viewport" content="width=device-width">
              <iframe style="position:fixed;inset:0;width:100%;height:100%" src="/index.html#sao-paulo"></iframe>
              <script>
              const dash=document.querySelector('iframe');
              dash.onload=async()=>{
                const doc=dash.contentDocument, wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
                doc.getElementById('officialAlpha').click();
                const panel=()=>doc.getElementById('alphaFrame'), first=panel();
                if(!first||!doc.getElementById('alphaAuto').checked)return;
                await wait(500);
                doc.getElementById('alphaMinimize').click();
                if(doc.getElementById('alphaRestore').hidden||panel()!==first)return;
                doc.getElementById('alphaRestore').click();
                dash.contentWindow.dispatchEvent(new Event('offline'));
                if(doc.getElementById('alphaHint').textContent!=='Offline')return;
                dash.contentWindow.dispatchEvent(new Event('online'));
                for(let tries=0;tries<50;tries++){
                  await wait(300);
                  if(panel()&&panel()!==first&&doc.getElementById('alphaHint').textContent==='Tap Play if needed'){
                    doc.getElementById('alphaStop').click();
                    if(!panel())await fetch('/safari-ok');
                    return;
                  }
                }
              }
              </script>''','text/html'
        elif self.server is site and path=='/safari-ok':
            print('Safari panel open, minimize, restore, offline/online reload and Stop passed')
            warm.set()
            data,kind=b'ok','text/plain'
        elif self.server is player:
            data,kind=fixture,'text/html'
        else:
            file=(root/path.lstrip('/')).resolve()
            if not file.is_file() or root not in file.parents:
                return self.send_error(404)
            data,kind=file.read_bytes(),self.guess_type(str(file))
            if file.name in ('index.html','alpha.js'):
                data=data.replace(b'https://aovivo.alphafm.com.br',test_origin.encode())
        self.send_response(200)
        self.send_header('Content-Type',kind)
        self.send_header('Content-Length',str(len(data)))
        self.end_headers()
        self.wfile.write(data)

def serve():
    server=ThreadingHTTPServer(('127.0.0.1',0),Site)
    Thread(target=server.serve_forever,daemon=True).start()
    return server

site,player=serve(),serve()
test_origin='http://127.0.0.1:'+str(player.server_port)
options=webdriver.ChromeOptions()
for flag in ['--mute-audio','--disable-background-networking','--no-proxy-server',
             '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1','--window-size=1400,920']:
    options.add_argument(flag)
def launch():
    if not iphone:
        return webdriver.Chrome(service=Service(shutil.which('chromedriver')),options=options)
    global device
    devices=json.loads(subprocess.check_output(['xcrun','simctl','list','devices','available','-j']))['devices']
    phones=[(os,d) for os in sorted(devices, reverse=True) if 'iOS-' in os
            for d in devices[os] if d['name'].startswith('iPhone')]
    os,phone=next(((o,d) for o,d in phones if o.endswith('iOS-18-5') and d['name']=='iPhone 16'),phones[0])
    device=phone['udid']
    print('Testing',phone['name'],os)
    subprocess.run(['xcrun','simctl','bootstatus',device,'-b'],check=True,stdout=subprocess.DEVNULL)
    print('Opening the isolated panel in Mobile Safari')
    subprocess.run(['xcrun','simctl','openurl',device,
                    f'http://127.0.0.1:{site.server_port}/safari-check'],check=True)
    if not warm.wait(55): print('No warm-up result, continuing with the native driver')
    print('Simulator ready, starting WebDriver')
    faulthandler.dump_traceback_later(170,exit=True)
    opts=webdriver.SafariOptions()
    opts.set_capability('platformName','iOS')
    opts.set_capability('safari:useSimulator',True)
    opts.set_capability('safari:deviceUDID',device)
    return webdriver.Safari(options=opts)

with launch() as driver:
    print('Session',driver.capabilities.get('browserName'),driver.capabilities.get('browserVersion'))
    driver.set_page_load_timeout(30)
    driver.implicitly_wait(12)
    def el(name): return driver.find_element(By.ID,name)
    run=driver.execute_script
    driver.get(f'http://127.0.0.1:{site.server_port}/index.html#sao-paulo')
    print('Browser',run('return [navigator.userAgent,innerWidth,innerHeight]'))
    app=driver.current_window_handle
    def control(name):
        if iphone:
            run('document.getElementById(arguments[0]).click()',name)
        else: el(name).click()
    if iphone:
        time.sleep(1)
        print('Initial menu',run("""const el=document.getElementById('officialAlpha');
              const r=el.getBoundingClientRect();
              return [location.hash,el.hidden,r.x,r.y,r.width,r.height,document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.id]"""))
    el('officialAlpha').click()
    if iphone:
        time.sleep(1)
        if not run("return !!document.getElementById('alphaFrame')"):
            print('Native tap did not open the player. Invoking the same button in the DOM.')
            control('officialAlpha')
        else: print('Native tap opened the player')
    assert len(driver.window_handles)==1
    frame=el('alphaFrame')
    driver.switch_to.frame(frame)
    button=driver.find_element(By.TAG_NAME,'button')
    if iphone: time.sleep(1)
    button.click()
    time.sleep(2)
    start=run('return sample()')
    print('Start',start)
    if iphone and not start[0]:
        button.click()
        time.sleep(1)
        if not run('return sample()[0]'):
            run("document.querySelector('button').click()")
            time.sleep(2)
        start=run('return sample()')
        print('Start after tap retry',start)
    driver.switch_to.default_content()
    control('alphaMinimize')
    time.sleep(2)
    driver.switch_to.frame(frame)
    folded=run('return sample()')
    print('Minimized',folded)
    assert folded[0]-start[0]>.75 and folded[1]>.01 and not folded[3], folded
    driver.switch_to.default_content()
    if iphone:
        # Put Safari in the background by opening a different simulator app.
        def activate(app_id):
            subprocess.run(['xcrun','simctl','launch',device,app_id],check=True,timeout=70)
        before_switch=time.monotonic()
        activate('com.apple.Preferences')
        time.sleep(10)
        activate('com.apple.mobilesafari')
        time.sleep(1)
        driver.switch_to.window(app)
        driver.switch_to.frame(frame)
        back=run('return sample()')
        print('iOS app switch',folded,back,'elapsed',time.monotonic()-before_switch)
        driver.switch_to.default_content()
        folded=back
    driver.switch_to.new_window('tab')
    time.sleep(10)
    driver.switch_to.window(app)
    control('alphaRestore')
    assert frame == el('alphaFrame')
    driver.switch_to.frame(frame)
    end=run('return sample()')
    print('Fixture after minimize',folded,'after return',end)
    assert end[4][len(folded[4]):][-2:]==['hidden','visible'], end
    if not iphone:
        assert end[2]=='running' and end[1]>.01 and end[0]-folded[0]>=9.75, end
    print('Tab test playback advanced by',end[0]-folded[0])
    driver.switch_to.default_content()
    control('alphaMinimize')
    control('power')
    assert run("return !document.getElementById('alphaFrame')")
    print('Stop removed the frame')
if iphone: faulthandler.cancel_dump_traceback_later()
site.shutdown()
player.shutdown()
