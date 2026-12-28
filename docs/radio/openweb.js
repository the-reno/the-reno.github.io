// Receive-only OpenWebRX 1.x and OpenWebRX+ client. All frequencies are Hz.
// Wire formats: jketterl/openwebrx (owrx/connection.py), jketterl/csdr (ADPCM).
// The receiver owns the shared RF profile. A tune changes only our demodulator.
function connectOpen(rx, hz, hooks) {
  'use strict';
  let socket, ended = false, started = false, timer, ready;
  let config = Object.create(null), dial = null, wanted = Math.round(hz);
  let decoder = null, lastAudio = 0;
  const api = {tune, close};
  const filters = {
    am: [-4000, 4000], nfm: [-4000, 4000], wfm: [-75000, 75000],
    lsb: [-3000, -300], usb: [300, 3000]
  };
  function close() {
    if (ended) return;
    ended = true;
    clearInterval(timer);
    clearTimeout(ready);
    if (socket) {
      socket.onopen = socket.onmessage = socket.onerror = socket.onclose = null;
      socket.close();
    }
  }
  function fail(message, transient = false) {
    if (ended) return;
    close();
    hooks.fail(message, transient);
  }
  function send(message) {
    if (ended || socket.readyState !== 1) return;
    socket.send(typeof message === 'string' ? message : JSON.stringify(message));
  }
  function tune(value) {
    const f = Math.round(value);
    if (ended || !Number.isSafeInteger(f) || f <= 0) return false;
    if (dial && (f < dial.low || f > dial.high)) return false;
    if (f === wanted) return true;
    wanted = f;
    if (started && dial) send({type:'dspcontrol', params:{offset_freq:f-dial.center}});
    return true;
  }
  function configure() {
    if (ended) return;
    const center = Math.round(config.center_freq);
    const width = Math.round(config.samp_rate);
    if (!Number.isSafeInteger(center) || center < 0 ||
        !Number.isSafeInteger(width) || width < 8000) return;
    const initial = Number.isFinite(config.start_freq) ? config.start_freq :
      center + (Number.isFinite(config.start_offset_freq) ? config.start_offset_freq : 0);
    const stated = String(config.start_mod || '').toLowerCase();
    let mode;
    if (initial >= 87500000 && initial <= 108000000 && width >= 160000) mode = 'wfm';
    else if (initial >= 530000 && initial <= 1710000) mode = 'am';
    else if (stated === 'sam') mode = 'am';
    else if (Object.hasOwn(filters, stated)) mode = stated;
    else if (initial < 30000000) mode = initial < 10000000 ? 'lsb' : 'usb';
    else mode = 'nfm';
    if (mode === 'wfm' && width < 160000) mode = 'nfm';
    const [low_cut, high_cut] = filters[mode];
    const low = Math.max(1, Math.ceil(center-width/2-low_cut));
    const high = Math.floor(center+width/2-high_cut);
    if (high <= low) return fail('The current band is too narrow for this mode.');
    if (dial && dial.center === center && dial.low === low && dial.high === high && dial.mode === mode) return;
    dial = {center, low, high, mode};
    if (!Number.isSafeInteger(wanted) || wanted < low || wanted > high) {
      wanted = Math.round(Math.max(low, Math.min(high, initial)));
    }
    hooks.band(low, high, wanted, mode);
    if (ended) return;
    if (hooks.probe) { close(); hooks.probe(); return; }
    decoder = null;
    send({type:'dspcontrol', params:{mod:mode, low_cut, high_cut, offset_freq:wanted-center, squelch_level:-150}});
    send({type:'dspcontrol', action:'start'});
    started = true;
    lastAudio = Date.now();
  }
  function status(data) {
    if (data[0] !== '{') return;
    let message;
    try { message = JSON.parse(data); } catch { return; }
    const v = message.value;
    if (message.type === 'backoff') {
      return fail(/too many|busy|full/i.test(message.reason) ?
        'All slots are in use. Choose another receiver.' : 'The receiver denied access.');
    }
    if (message.type === 'sdr_error') return fail('No antenna is available on this receiver.');
    if (message.type === 'smeter' && Number.isFinite(v) && v > 0 && started) {
      hooks.signal(10 * Math.log10(v));
    }
    if (message.type !== 'config' || !v || typeof v !== 'object') return;
    for (const key of ['center_freq','samp_rate','start_freq','start_offset_freq','start_mod','audio_compression']) {
      if (Object.hasOwn(v,key)) config[key] = v[key];
    }
    if (config.audio_compression && !['adpcm','none'].includes(config.audio_compression))
      return fail('This receiver’s audio format isn’t supported.');
    if (config.center_freq == null || config.samp_rate == null) return;
    // A device can send separate config records while its shared profile changes.
    clearTimeout(ready);
    ready = setTimeout(configure, 60);
  }
  function audio(frame) {
    if (!started || frame.byteLength < 2 || frame.byteLength > 1048576) return;
    const bytes = new Uint8Array(frame);
    const channel = bytes[0];
    if (channel !== 2 && channel !== 4) return;
    let out;
    if (config.audio_compression === 'adpcm') {
      decoder ||= openWebIma();
      out = decoder(bytes.subarray(1));
    } else {
      const view = new DataView(frame);
      out = new Float32Array((frame.byteLength-1) >> 1);
      for (let i=0; i<out.length; i++) out[i] = view.getInt16(1+2*i,true)/32768;
    }
    if (!out.length) return;
    lastAudio = Date.now();
    hooks.audio(out, channel === 4 ? 48000 : 12000);
  }
  try {
    const url = new URL(rx.url);
    if (url.protocol !== 'https:' || url.username || url.password) throw new Error();
    url.protocol = 'wss:';
    url.search = url.hash = '';
    url.pathname = url.pathname.replace(/(?:\/index\.html?)?\/*$/i,'') + '/ws/';
    socket = new WebSocket(url.href);
    socket.binaryType = 'arraybuffer';
  } catch {
    queueMicrotask(() => fail('This receiver doesn’t offer a secure connection.'));
    return api;
  }
  lastAudio = Date.now();
  timer = setInterval(() => {
    if (Date.now()-lastAudio > (started ? 10000 : 15000))
      fail(started ? 'No audio received.' : 'The receiver timed out.', true);
  }, 1000);
  socket.onopen = () => {
    send('SERVER DE CLIENT client=RonuRadio type=receiver');
    send({type:'connectionproperties',params:{output_rate:12000,hd_output_rate:48000}});
  };
  socket.onmessage = event => {
    if (ended) return;
    if (typeof event.data === 'string') status(event.data);
    else if (event.data instanceof ArrayBuffer) audio(event.data);
  };
  socket.onclose = e => fail('The receiver closed the connection.', [1001,1005,1006,1011,1012,1013].includes(e.code));
  return api;
}

// IMA ADPCM with CSDR sync records. Each sync record and its payload may
// span multiple WebSocket messages. Audio is little-nibble first.
function openWebIma() {
  const sizes = [7,8,9,10,11,12,13,14,16,17,19,21,23,25,28,31,34,37,41,45,
    50,55,60,66,73,80,88,97,107,118,130,143,157,173,190,209,230,253,279,
    307,337,371,408,449,494,544,598,658,724,796,876,963,1060,1166,1282,
    1411,1552,1707,1878,2066,2272,2499,2749,3024,3327,3660,4026,4428,
    4871,5358,5894,6484,7132,7845,8630,9493,10442,11487,12635,13899,15289,
    16818,18500,20350,22385,24623,27086,29794,32767];
  const delta = [-1,-1,-1,-1,2,4,6,8], header = new Uint8Array(8);
  const state = new DataView(header.buffer);
  let index = 0, level = 0, pos = 0, remaining = 0;
  function sample(n) {
    const step = sizes[index];
    let d = (step >> 3) + ((n & 4) ? step : 0) + ((n & 2) ? step >> 1 : 0) + ((n & 1) ? step >> 2 : 0);
    level = Math.max(-32768,Math.min(32767,level + ((n & 8) ? -d : d)));
    index = Math.min(88, Math.max(0, index + delta[n & 7]));
    return level / 32768;
  }
  return bytes => {
    const pcm = new Float32Array(2*bytes.length);
    let count = 0;
    for (const b of bytes) {
      if (remaining) {
        pcm[count++] = sample(b & 15);
        pcm[count++] = sample(b >> 4);
        remaining--;
      } else if (pos < 4 && b !== 'SYNC'.charCodeAt(pos)) {
        pos = b === 83 ? 1 : 0;
      } else {
        header[pos++] = b;
        if (pos === 8) {
          pos = 0;
          const next = state.getUint16(4,true);
          if (next <= 88) {
            index = next;
            level = state.getInt16(6,true);
            remaining = 1001;
          }
        }
      }
    }
    return pcm.subarray(0,count);
  };
}
