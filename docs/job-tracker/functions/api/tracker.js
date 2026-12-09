import {initialize} from '../../database/schema.js';
import {Problem,loadAccount,saveAccount} from '../../database/state.js';
import {chat} from '../../database/chat.js';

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
async function authenticate(db,body,ip,now){
  const {action,username,salt,proof}=body;
  requireThat(typeof username==='string'&&/^[a-z0-9][a-z0-9_.-]{2,39}$/.test(username),422,'Use a username of 3–40 letters, digits, dots, underscores or hyphens.');
  await throttle(db,'auth',ip,55,600,now);
  const user=await db.prepare('SELECT id,salt,verifier FROM accounts WHERE username=?').bind(username).first();
  if(action==='salt')return send({salt:user?.salt||random(16)});
  requireThat(typeof proof==='string'&&/^[a-f0-9]{64}$/.test(proof)&&typeof salt==='string'&&/^[a-f0-9]{32}$/.test(salt));
  const uid=user?.id||crypto.randomUUID();
  // The browser stretches the passphrase with PBKDF2-HMAC-SHA256 and a random per-account salt.
  // The verifier stored here is not the reusable login proof.
  const verifier=await hash('ronu-jobs-v1:'+uid+':'+salt+':'+proof);
  const start=[];
  if(action==='signup'){
    await throttle(db,'signup',ip,8,3600,now);
    requireThat(!user,409,'That username is taken. Choose another or sign in.');
    start.push(db.prepare('INSERT INTO accounts(id,username,salt,verifier,created_at,updated_at) VALUES(?,?,?,?,?,?)').bind(uid,username,salt,verifier,now,now));
  }else{
    await throttle(db,'login',username,14,600,now);
    const expected=user?.verifier||'0'.repeat(64);
    let diff=0;for(let i=0;i<64;i++)diff|=verifier.charCodeAt(i)^expected.charCodeAt(i);
    requireThat(user&&user.salt===salt&&diff===0,401,'Incorrect username or password.');
  }
  const token=random(32),token_hash=await hash(token);
  const session={user_id:uid,token_hash};
  const create=db.prepare('INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(?,?,?)').bind(token_hash,uid,now+DAYS);
  try{
    await db.batch([...start,db.prepare('DELETE FROM sessions WHERE expires_at<=?').bind(now),
        db.prepare('DELETE FROM auth_limits WHERE expires_at<=?').bind(now),create]);
  }catch(err){
    if(action==='signup'&&String(err).includes('accounts.username'))throw new Problem(409,'That username is taken.');
    throw err;
  }
  return send(await loadAccount(db,session),200,token);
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
    if(request.method==='GET')return send(session?await loadAccount(db,session):{user:null});
    const body=await readBody(request);
    if(['chatHistory','chatSend','chatClear'].includes(body.action)){
      return send(await chat(db,env.AI,session,body,now,throttle));
    }
    if(body.action==='logout'){
      if(session){
        requireThat(body.userId===session.user_id,409,'The active account has changed. Reload this page.');
        await db.prepare('DELETE FROM sessions WHERE token_hash=?').bind(session.token_hash).run();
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

