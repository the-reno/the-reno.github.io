// Data only. No receiver connections, scripts from the provider or network lookups.
let polygons = [];

// Optional country lookup for the two sources that only supply coordinates.
// Keep the same Natural Earth geometry and delta encoding as the dashboard.
export function setReceiverAtlas(atlas) {
  if (typeof atlas === 'string') {
    const data = atlas.match(/^\s*const atlas=(.+);[ \t]*$/m);
    if (!data) throw new Error('Unrecognized atlas');
    atlas = JSON.parse(data[1]);
  }
  polygons = atlas.countries.flatMap(([code,,,rings]) => {
    if (!/^[A-Z]{2}$/.test(code)) return [];
    return rings.map(encoded => {
      let i = 0, x = 0, y = 0, left = 180, right = -180, top = -90, bottom = 90;
      const points = [];
      function delta() {
        let n = 0, shift = 0, b;
        do {
          b = encoded.charCodeAt(i++) - 63;
          n |= (b & 31) << shift;
          shift += 5;
        } while (b >= 32);
        return (n >>> 1) ^ -(n & 1);
      }
      while (i < encoded.length) {
        x += delta(); y += delta();
        points.push([x / 50, y / 50]);
        left = Math.min(left, x / 50); right = Math.max(right, x / 50);
        top = Math.max(top, y / 50); bottom = Math.min(bottom, y / 50);
      }
      return {code, points, left, right, top, bottom};
    });
  });
}

function countryAt(x, y) {
  const hits = new Set();
  for (const {code, points, left, right, top, bottom} of polygons) {
    if (x < left || x > right || y < bottom || y > top) continue;
    let inside = false;
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
      const [a, b] = points[i], [c, d] = points[j];
      if ((b > y) !== (d > y) && x < a + (y - b) * (c - a) / (d - b)) inside = !inside;
    }
    if (inside && !hits.delete(code)) hits.add(code);
  }
  return hits.values().next().value || 'ZZ';
}

function publicURL(value) {
  if (typeof value !== 'string' || value.length > 512 || !/^https?:\/\/[^/]/i.test(value)
    || /[\s\\?#@]/.test(value)) return null;
  let url;
  try { url = new URL(value); } catch { return null; }
  const host = url.hostname;
  // Require a DNS name with a public-looking suffix. URL canonicalizes numeric IPs.
  if (url.username || url.password || url.port === '0' || host.length > 253 ||
    !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(host) ||
    /\.(?:localhost|local|home|lan|internal|intranet|corp|test|invalid|onion|arpa|nip\.io|sslip\.io|xip\.io|localtest\.me)$/.test(host) ||
    !/^\/[a-zA-Z0-9_./~-]*$/.test(url.pathname)) return null;
  return url.href.replace(/\/+$/, '');
}

const clean = (text, max = 80) => typeof text === 'string' ?
  text.replace(/<[^>]*>|[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069<>]/g, ' ')
    .replace(/\s+/g, ' ').trim().slice(0, max).replace(/[\uD800-\uDBFF]$/, '') : '';
const numeric = val => typeof val === 'number' || (typeof val === 'string' && /^-?\d{1,3}(?:\.\d+)?$/.test(val.trim())) ? Number(val) : NaN;

function base(kind, raw, coords, label, city) {
  const url = publicURL(raw.url);
  if (!url || !Array.isArray(coords)) return;
  const [lat, lon] = coords.map(numeric);
  if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180) || (!lat && !lon)) return;
  const code = clean(raw.country).toUpperCase();
  const country = /^[A-Z]{2}$/.test(code) ? code : countryAt(lon, lat);
  const name = clean(label) || new URL(url).hostname;
  return {kind, name, city: clean(city, 55) || name, country, url, lat, lon, status: 1};
}

function fm(raw) {
  const status = numeric(raw.status);
  if (status !== 1 && status !== 2) return;
  const row = base('fm-dx', raw, raw.coords, raw.name, raw.city);
  if (!row) return;
  let [low, high] = row.country === 'JP' ? [76, 95] : [87.5, 108];
  if (raw.bwLimit) {
    const m = clean(raw.bwLimit).replaceAll(',', '.').match(/^(\d+(?:\.\d+)?)\s*[-–]\s*(\d+(?:\.\d+)?)\s*(?:MHz)?$/i);
    if (!m) return;
    low = Math.max(64, Number(m[1])); high = Math.min(108, Number(m[2]));
    if (!(low < high)) return;
  }
  return {...row, status, low, high};
}

function kiwi(raw) {
  const {id, bands, ext_api} = raw;
  if (raw.offline || raw.flagged || !Number.isInteger(ext_api) || ext_api < 1 ||
    typeof id !== 'string' || !/^[a-zA-Z0-9_-]{6,64}$/.test(id) ||
    !Array.isArray(bands) || bands.length !== 2 || !bands.every(Number.isFinite) ||
    bands[0] < 0 || bands[0] >= bands[1] || bands[1] > 1e10) return;
  const row = base('kiwi', raw, raw.gps, raw.name, clean(raw.loc).split(/[,|]/)[0]);
  if (row) return {...row, id, ext_api, bands};
}

function receiverBook(html) {
  // Receiverbook embeds its map as JSON in a script. Never evaluate the script.
  const start = /\b(?:var|let|const)\s+receivers\s*=\s*(?=\[)/.exec(html);
  if (!start) throw new Error('Missing Receiverbook map');
  const data = html.slice(start.index + start[0].length);
  let depth = 0, quoted = false;
  for (let i = 0; i < data.length; i++) {
    if (quoted && data[i] === '\\') { i++; continue; }
    if (data[i] === '"') quoted = !quoted;
    if (quoted) continue;
    if (data[i] === '[') depth++;
    if (data[i] === ']' && --depth === 0) return JSON.parse(data.slice(0, i + 1));
  }
  throw new Error('Incomplete Receiverbook map');
}

export function parseReceivers(kind, body) {
  if (typeof body !== 'string' || body.length > 8_000_000) throw new Error('Invalid directory size');
  const data = kind === 'openwebrx' ? receiverBook(body) : JSON.parse(body);
  const entries = kind === 'openwebrx' ? data : kind === 'fm-dx' ? data?.dataset :
    kind === 'kiwi' && data?.schema === 1 ? data.receivers : null;
  if (!Array.isArray(entries) || entries.length > 20_000) throw new Error('Unsupported directory schema');
  const rows = new Map();
  function save(row) {
    if (row && !rows.has(row.url)) rows.set(row.url, row);
  }
  for (const raw of entries) {
    if (!raw || typeof raw !== 'object') continue;
    if (kind === 'fm-dx') save(fm(raw));
    else if (kind === 'kiwi') save(kiwi(raw));
    else {
      // Caller requests the FM broadcast map. Coordinates are GeoJSON order.
      const coords = raw.location?.coordinates;
      if (!Array.isArray(coords)) continue;
      for (const item of Array.isArray(raw.receivers) ? raw.receivers : [raw]) {
        if (!/^OpenWebRX\+?$/i.test(item?.type)) continue;
        save(base(kind, {url:item.url || raw.url, country:raw.country}, [coords[1], coords[0]],
          item.label || raw.label, raw.city || raw.label));
      }
    }
  }
  if (!rows.size) throw new Error('No usable receivers');
  return [...rows.values()].sort((a, b) => a.url < b.url ? -1 : a.url > b.url ? 1 : 0);
}
