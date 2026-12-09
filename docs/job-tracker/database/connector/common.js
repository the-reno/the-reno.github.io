export class ApiError extends Error {
  constructor(status, message) { super(message); this.status = status }
}
export function check(ok, status = 400, message = 'Invalid request.') {
  if (!ok) throw new ApiError(status, message);
}
export const iso = () => new Date().toISOString();
export function value(input, max, required = false) {
  check(typeof input === 'string' && !input.includes('\0') && input.length <= max && (!required || input.trim()),
    422, 'A required field is missing or the text is too long.');
  check(!/jt_[a-z0-9_-]{25,}/i.test(input), 422, 'Keep API keys off this site. Use only the secure connect card.');
  return input.trim();
}
export function fields(data, names) {
  check(Object.keys(data).every(k => names.includes(k)), 422, 'Unexpected field. Account identity comes from your credential.');
}
export async function readBody(request) {
  check(request.headers.get('Content-Type')?.split(';')[0].trim() === 'application/json', 415, 'Send JSON.');
  const max = 192000;
  check(+(request.headers.get('Content-Length') || 0) <= max, 413, 'Request too large.');
  const stream = request.body?.getReader();
  check(stream);
  let size = 0, raw = '';
  const decoder = new TextDecoder();
  for (;;) {
    const {done, value} = await stream.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) { await stream.cancel(); throw new ApiError(413, 'Request too large.') }
    raw += decoder.decode(value, {stream:true});
  }
  let data;
  try { data = JSON.parse(raw + decoder.decode()) } catch {}
  check(data && typeof data === 'object' && !Array.isArray(data));
  return data;
}
