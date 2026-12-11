import {appendLogs,simpleEvent} from '../../database/journal.js';
import {initialize} from '../../database/schema.js';
import {Problem,loadAccount,saveAccount,workspaceEvent,importWorkbook} from '../../database/state.js';
import {savePreference} from '../../database/preferences.js';

const SITE='https://jobs.ronu.one';
const NAME='__Host-ronu_jobs';
const DAYS=7*86400;
const cap=1500000;
const encoder=new TextEncoder();
const hex=b=>Array.from(new Uint8Array(b),n=>n.toString(16).padStart(2,'0')).join('');
const random=n=>hex(crypto.getRandomValues(new Uint8Array(n)));
const hash=async v=>hex(await crypto.subtle.digest('SHA-256',encoder.encode(v)));
function send(value,status=200,cookie){
  const headers={'Cache-Control':'private, no-store, max-age=0','Content-Type':'application/json; charset=utf-8',
    'X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin','Vary':'Cookie'};
  if(cookie!==undefined)headers['Set-Cookie']=`${NAME}=${cookie}; Max-Age=${cookie?DAYS:0}; Path=/; Secure; HttpOnly; SameSite=Strict`;
  return new Response(JSON.stringify(value),{status,headers});
}
function requireThat(ok,status=400,message='Invalid request.'){
  if(!ok)throw new Problem(status,message);
}
async function readBody(request){
  requireThat(request.headers.get('content-type')?.split(';')[0].trim()==='application/json',415);
  const err='The tracker exceeds the 1.5 MB save limit. Download your changes and shorten large descriptions.';
  requireThat(Number(request.headers.get('content-length')||0)<=cap,413,err);
  const reader=request.body?.getReader();requireThat(reader);
  let size=0,raw='';const decoder=new TextDecoder();
  for(;;){
    const {done,value}=await reader.read();if(done)break;
    size+=value.byteLength;
    if(size>cap){await reader.cancel();throw new Problem(413,err)}
    raw+=decoder.decode(value,{stream:true});
  }
  let body;try{body=JSON.parse(raw+decoder.decode())}catch{}
  requireThat(body&&typeof body.action==='string');return body;
}
async function throttle(db,scope,who,max,period,now,message='Too many attempts. Please wait and try again later.'){
  const bucket=await hash(scope+':'+who+':'+Math.floor(now/period));
  const hit=await db.prepare(`INSERT INTO auth_limits(bucket,hits,expires_at) VALUES(?,1,?)
    ON CONFLICT(bucket) DO UPDATE SET hits=hits+1 WHERE hits<? RETURNING hits`)
    .bind(bucket,now+period,max).first();
  requireThat(hit,429,message);
}
async function sessionFor(request,db,now){
  const token=(request.headers.get('Cookie')||'').split(';').map(s=>s.trim()).find(s=>s.startsWith(NAME+'='))?.slice(NAME.length+1);
  if(!token||!/^[a-f0-9]{64}$/.test(token))return null;
  return db.prepare('SELECT user_id,token_hash FROM sessions WHERE token_hash=? AND expires_at>?').bind(await hash(token),now).first();
}
function validEmail(value){
  if(value.length>254)return false;
  const parts=value.split('@');
  if(parts.length!==2)return false;
  const [local,domain]=parts,labels=domain.split('.');
  return local.length<=64&&/^[a-z0-9!#$%&'*+\/=?^_\x60{|}~.-]+$/.test(local)&&
    !local.startsWith('.')&&!local.endsWith('.')&&!local.includes('..')&&labels.length>1&&
    labels.every(s=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(s))&&
    /^[a-z][a-z0-9-]+$/.test(labels.at(-1));
}
function validPassword(value){
  return typeof value==='string'&&value.length<=256&&Array.from(value).length>=8&&
    /\p{Lu}/u.test(value)&&/[\p{P}\p{S}]/u.test(value)&&!/[\r\n\0]/.test(value);
}
const passwordRule='Use at least 8 characters, including one uppercase letter and one special character like !, @ or #.';
const oldUsername=value=>/^[a-z0-9][a-z0-9_.-]{2,39}$/.test(value);
async function authenticate(db,body,ip,now){
  const {action,salt}=body;
  const username=typeof body.username==='string'?body.username.trim().toLowerCase():'';
  const email=validEmail(username);
  requireThat(email||(action!=='signup'&&oldUsername(username)),422,'Enter a valid email address.');
  if(action==='signup')requireThat(validPassword(body.password),422,passwordRule);
  await throttle(db,'auth',ip,55,600,now);
  const user=await db.prepare('SELECT id,salt,verifier FROM accounts WHERE username=?').bind(username).first();
  if(action==='salt')return send({salt:user?.salt||random(16)});
  let proof=body.proof;
  requireThat(typeof proof==='string'&&/^[a-f0-9]{64}$/.test(proof)&&typeof salt==='string'&&/^[a-f0-9]{32}$/.test(salt));
  const uid=user?.id||crypto.randomUUID();
  // Check the actual password during HTTPS registration. Bind it to the browser's
  // salted PBKDF2 output. Email sign-in repeats this step locally and sends only
  // the resulting proof. Existing usernames keep their original verifier.
  if(action==='signup')proof=await hash('ronu-jobs-email-v1:'+proof+':'+body.password);
  const verifier=await hash('ronu-jobs-v1:'+uid+':'+salt+':'+proof);
  const start=[];
  if(action==='signup'){
    await throttle(db,'signup',ip,8,3600,now);
    requireThat(!user,409,'That email is already registered. Sign in instead.');
    start.push(db.prepare('INSERT INTO accounts(id,username,salt,verifier,created_at,updated_at) VALUES(?,?,?,?,?,?)').bind(uid,username,salt,verifier,now,now));
  }else{
    await throttle(db,'login',username,14,600,now);
    const expected=user?.verifier||'0'.repeat(64);
    let diff=0;for(let i=0;i<64;i++)diff|=verifier.charCodeAt(i)^expected.charCodeAt(i);
    requireThat(user&&user.salt===salt&&diff===0,401,email?'Incorrect email address or password.':'Incorrect username or password.');
  }
  const token=random(32),token_hash=await hash(token);
  const session={user_id:uid,token_hash};
  const create=db.prepare('INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(?,?,?)').bind(token_hash,uid,now+DAYS);
  try{
    await db.batch([...start,db.prepare('DELETE FROM sessions WHERE expires_at<=?').bind(now),
        db.prepare('DELETE FROM auth_limits WHERE expires_at<=?').bind(now),create,appendLogs(db,uid,[...(action==="signup"?[simpleEvent("Account created")]:[]),simpleEvent("Signed in")],new Date().toISOString())]);
  }catch(err){
    if(action==='signup'&&String(err).includes('accounts.username'))throw new Problem(409,'That email is already registered. Sign in instead.');
    throw err;
  }
  return send(await loadAccount(db,session,body.format),200,token);
}
export async function onRequest({request,env}){
  try{
    const db=env.JOBS_DB,now=Math.floor(Date.now()/1000);
    const origin=request.headers.get('Origin'),site=request.headers.get('Sec-Fetch-Site');
    requireThat(new URL(request.url).origin===SITE,404);
    requireThat((!origin||origin===SITE)&&(!site||site==='same-origin'||site==='none'),403);
    requireThat(request.method==='POST'||request.method==='GET',405);
    if(request.method==='POST')requireThat(origin===SITE&&request.headers.get('X-Ronu-Tracker')==='1',403);
    requireThat(db,503,'Private trackers are temporarily unavailable.');
    await initialize(db);
    const session=await sessionFor(request,db,now);
    if(request.method==='GET')return send(session?await loadAccount(db,session,new URL(request.url).searchParams.get('format')==='4'?4:3):{user:null});
    const body=await readBody(request);
    if(body.action==='workbook')return send(await importWorkbook(db,session,body,now));
    if(body.action==='workspaceEvent')return send(await workspaceEvent(db,session,body,now));
    if(body.action==='preference')return send(await savePreference(db,session,body,now));
    if(['chatHistory','chatSend','chatClear'].includes(body.action))return send({error:'This feature has been retired.'},410);
    if(body.action==='logout'){
      if(session){
        requireThat(body.userId===session.user_id,409,'The active account has changed. Reload this page.');
        await db.batch([appendLogs(db,session.user_id,[simpleEvent("Signed out")],new Date().toISOString(),
          "EXISTS(SELECT 1 FROM sessions WHERE token_hash=? AND user_id=?)",[session.token_hash,session.user_id]),
          db.prepare('DELETE FROM sessions WHERE token_hash=?').bind(session.token_hash)]);
      }
      return send({user:null},200,'');
    }
    if(body.action==='save'){
      requireThat(session,401,'Session expired. Download unsaved changes before signing in again.');
      return send(await saveAccount(db,session,body,now));
    }
    requireThat(['signup','salt','login'].includes(body.action));
    requireThat(!session,409,'Already signed in on another tab. Reload this page.');
    return await authenticate(db,body,request.headers.get('CF-Connecting-IP')||'local',now);
  }catch(e){
    if(e instanceof Problem)return send({error:e.message},e.status);
    // Never put request data or database error details in a client response.
    return send({error:'Could not reach the database. Try again shortly.'},503);
  }
}
