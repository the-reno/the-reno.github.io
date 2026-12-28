"""Regression test of the dashboard with an isolated, cross-origin audio fixture."""
import shutil
import time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from selenium import webdriver
from selenium.webdriver.chrome.service import Service
from selenium.webdriver.common.by import By

root = Path('docs/radio').resolve()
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

class Site(SimpleHTTPRequestHandler):
    def log_message(self,*args):
        pass
    def do_GET(self):
        path=self.path.split('?')[0]
        if self.server is player:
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
with webdriver.Chrome(service=Service(shutil.which('chromedriver')),options=options) as driver:
    driver.implicitly_wait(5)
    def el(name): return driver.find_element(By.ID,name)
    run=driver.execute_script
    driver.get(f'http://127.0.0.1:{site.server_port}/index.html#sao-paulo')
    app=driver.current_window_handle
    el('officialAlpha').click()
    assert len(driver.window_handles)==1
    frame=el('alphaFrame')
    driver.switch_to.frame(frame)
    driver.find_element(By.TAG_NAME,'button').click()
    time.sleep(.5)
    start=run('return sample()')
    driver.switch_to.default_content()
    el('alphaMinimize').click()
    time.sleep(1)
    driver.switch_to.frame(frame)
    folded=run('return sample()')
    assert folded[0]-start[0]>.75 and folded[1]>.01 and not folded[3], folded
    driver.switch_to.default_content()
    driver.switch_to.new_window('tab')
    time.sleep(10)
    driver.switch_to.window(app)
    el('alphaRestore').click()
    assert frame == el('alphaFrame')
    driver.switch_to.frame(frame)
    end=run('return sample()')
    print('Fixture after minimize',folded,'after return',end)
    assert end[2]=='running' and end[4][-2:]==['hidden','visible'], end
    assert end[1]>.01 and end[0]-folded[0]>=9.75, end
    driver.switch_to.default_content()
    el('alphaMinimize').click()
    el('power').click()
    assert run("return !document.getElementById('alphaFrame')")
    print('Background playback clock advanced, signal present, Stop removed the frame')
site.shutdown()
player.shutdown()
