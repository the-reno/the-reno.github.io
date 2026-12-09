import {ApiError,check,fields,iso,readBody} from './common.js';
import {listMessages,pickUp,queue,reply,clear} from './inbox.js';
import {listTracker,writeTracker} from './tracker.js';

const SITE='https://jobs.ronu.one';
const encoder=new TextEncoder();
const bytes=s=>encoder.encode(s);
const hex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');
const random=()=>hex(crypto.getRandomValues(new Uint8Array(32)));
const noStore={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin','Vary':'Cookie, Authorization'};
const json=(data,status=200)=>Response.json(data,{status,headers:noStore});
// Tokens stay valid when switching between Pages and the dedicated Worker.
// Browser sessions are already opaque, DB-verified cookies on both runtimes.
const digest=async raw=>hex(await crypto.subtle.digest('SHA-256',bytes(raw)));
async function newCredential(secret,uid) {
  const entropy=random();
  if (!secret) return 'jt_'+entropy; // Pages uses Web Crypto directly.
  const pepper=await crypto.subtle.importKey('raw',bytes(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  return 'jt_'+hex(await crypto.subtle.sign('HMAC',pepper,bytes(uid+':'+entropy)));
}

async function identify(request, env) {
  const h=request.headers, header=h.get('Authorization');
  const token=h.get('Cookie')?.match(/(?:^|;\s*)__Host-ronu_jobs=([a-f0-9]{64})(?:;|$)/)?.[1];
  const origin=h.get('Origin'),site=h.get('Sec-Fetch-Site');
  check((!origin || origin===SITE) && (!site || ['same-origin','none'].includes(site)),403,'Origin denied.');
  if (header!==null) {
    check(!token,403,'Use one credential at a time.');
    const key=header.match(/^Bearer (jt_[a-f0-9]{64})$/)?.[1];
    check(key,401,'Invalid credential.');
    const hash=await digest(key);
    const minute=Math.floor(Date.now()/60000);
    const auth=await env.DB.prepare(`UPDATE api_keys SET hits=CASE WHEN minute=? THEN min(121,hits+1) ELSE 1 END,minute=?
      WHERE key_hash=? RETURNING user_id,key_id,hits`).bind(minute,minute,hash).first();
    check(auth,401,'Invalid or revoked key.');
    check(auth.hits<=120,429,'Too many calls. Try again in a minute.');
    const live=await env.JOBS_DB.prepare('SELECT id FROM accounts WHERE id=?').bind(auth.user_id).first();
    check(live,401,'Account unavailable.');
    return auth;
  }
  check(token,401,'Sign in to use the Connector.');
  check(h.get('X-Ronu-Tracker')==='1' && (request.method==='GET'||origin===SITE),403,'Use your tracker session.');
  const hashed=hex(await crypto.subtle.digest('SHA-256',bytes(token)));
  const session=await env.JOBS_DB.prepare('SELECT user_id FROM sessions WHERE token_hash=? AND expires_at>?')
    .bind(hashed,Math.floor(Date.now()/1000)).first();
  check(session && session.user_id===h.get('X-Ronu-Account'),401,'Your session changed. Reload and sign in again.');
  return session;
}
async function keyAction(env,uid,path,data) {
  const db=env.DB;
  fields(data,['key_id']);
  if (path==='/keys/revoke') {
    check(typeof data.key_id==='string');
    const removed=await db.prepare('DELETE FROM api_keys WHERE user_id=? AND key_id=? RETURNING user_id').bind(uid,data.key_id).first();
    check(removed,409,'The key has changed. Refresh Connect.');
    return {revoked:true};
  }
  const raw=await newCredential(env.SESSION_SECRET,uid), hash=await digest(raw), id=crypto.randomUUID(), at=iso();
  const created=path==='/keys'
    ? await db.prepare('INSERT INTO api_keys(user_id,key_id,key_hash,issued_at) VALUES(?,?,?,?) ON CONFLICT(user_id) DO NOTHING RETURNING key_id').bind(uid,id,hash,at).first()
    : await db.prepare(`UPDATE api_keys SET key_id=?,key_hash=?,issued_at=?,last_used_at=NULL,minute=0,hits=0
        WHERE user_id=? AND key_id=? RETURNING key_id`).bind(id,hash,at,uid,data.key_id??'').first();
  check(created,409,'The key has changed. Refresh Connect.');
  return {api_key:raw,api_key_id:id};
}
async function record(db,uid,keyId,operation) {
  const at=iso();
  const [used]=await db.batch([
    db.prepare('UPDATE api_keys SET last_used_at=max(coalesce(last_used_at,?),?) WHERE user_id=? AND key_id=? RETURNING key_id').bind(at,at,uid,keyId),
    db.prepare(`INSERT INTO api_activity(user_id,key_id,operation,at)
      SELECT user_id,key_id,?,? FROM api_keys WHERE user_id=? AND key_id=?
      ON CONFLICT(user_id,key_id,operation) DO UPDATE SET at=max(at,excluded.at)`).bind(operation,at,uid,keyId)
  ]);
  check(used.results.length,401,'Key revoked.');
}
async function connection(db,uid) {
  const k=await db.prepare('SELECT key_id,last_used_at FROM api_keys WHERE user_id=?').bind(uid).first();
  const last=k?.last_used_at || null;
  return {connected:!!last,status:!k?'not_connected':last?'connected':'waiting',api_key_id:k?.key_id||null,last_muse_call_at:last,last_call_at:last};
}
async function execute(request,env,url) {
  check(env.DB && env.JOBS_DB,503,'Connector unavailable.');
  check(!url.searchParams.has('key') && !url.searchParams.has('api_key') && !url.searchParams.has('user_id'),400);
  const path=url.pathname.slice('/api/v1'.length), method=request.method;
  const {user_id:uid,key_id:keyId}=await identify(request,env);
  const ai=!!keyId, db=env.DB;
  const read=method==='GET',post=method==='POST';
  let result, code=200, match;
  if (read && path==='/connection/status') {
    if (ai) await record(db,uid,keyId,'test');
    return json(await connection(db,uid));
  }
  if (post && ['/keys','/keys/regenerate','/keys/revoke'].includes(path)) {
    check(!ai,403,'Key management requires a signed-in browser.');
    return json(await keyAction(env,uid,path,await readBody(request)),path==='/keys/revoke'?200:201);
  }
  if (read && path==='/inbox/messages') {
    result=await listMessages(db,uid,url.searchParams,ai);
    if (!ai) {
      const info=await env.JOBS_DB.prepare('SELECT revision FROM accounts WHERE id=?').bind(uid).first();
      result.revision=info?.revision;
      result.connection=await connection(db,uid);
    }
  } else if (post && path==='/inbox/messages') {
    check(!ai,403,'Messages must come from the website.');
    const data=await readBody(request);
    return json(await queue(db,uid,data),201);
  } else if (post && path==='/inbox/clear') {
    check(!ai,403,'Only the website can clear chat.');
    return json(await clear(db,uid,await readBody(request)));
  } else {
    check(ai,403,'Use the AI connection for this operation.');
    if (read && (match=path.match(/^\/inbox\/messages\/([1-9]\d{0,14})$/))) {
      result=await pickUp(db,uid,+match[1]);
    } else if (post && (match=path.match(/^\/inbox\/messages\/([1-9]\d{0,14})\/reply$/))) {
      result=await reply(db,uid,+match[1],await readBody(request));
    } else if (read && (match=path.match(/^\/tracker\/(applications|positions|companies)$/))) {
      result=await listTracker(env.JOBS_DB,uid,match[1],url.searchParams);
    } else if (post && path==='/tracker/applications') {
      result=await writeTracker(env.JOBS_DB,uid,null,await readBody(request)); code=201;
    } else if (method==='PATCH' && (match=path.match(/^\/tracker\/applications\/([1-9]\d{0,14})$/))) {
      result=await writeTracker(env.JOBS_DB,uid,+match[1],await readBody(request));
    } else throw new ApiError(404,'Unknown Connector endpoint.');
  }
  if (ai) await record(db,uid,keyId,method+' '+path.replace(/\/\d+(?=\/|$)/,'/:id'));
  return json(result,code);
}
export async function handle(request,env,files={}) {
  try {
    const url=new URL(request.url);
    check(url.origin===SITE && url.pathname.startsWith('/api/v1/'),404,'Unknown host or path.');
    const name=url.pathname.slice(8);
    if (request.method==='GET' && Object.hasOwn(files,name)) {
      return new Response(files[name],{headers:{'Content-Type':'text/markdown; charset=utf-8','X-Content-Type-Options':'nosniff',
        'Cache-Control':'public, max-age=300','Content-Disposition':'attachment; filename="'+name+'"'}});
    }
    return await execute(request,env,url);
  } catch(e) {
    if (e instanceof ApiError) return json({error:e.message},e.status);
    return json({error:'The Connector is temporarily unavailable. Please retry.'},503);
  }
}
