import assert from 'node:assert/strict';
import {LocalD1} from './local-d1.mjs';
import {schema,initialize} from '../../docs/job-tracker/database/schema.js';
import {onRequest} from '../../docs/job-tracker/functions/api/tracker.js';
import {onRequest as retired} from '../../docs/job-tracker/functions/api/v1/[[path]].js';

const db=new LocalD1(),now=Math.floor(Date.now()/1000);
const prefs=(cookie,body)=>onRequest({env:{JOBS_DB:db},request:new Request('https://jobs.ronu.one/api/tracker',body?{
  method:'POST',headers:{Cookie:cookie,Origin:'https://jobs.ronu.one','Content-Type':'application/json','X-Ronu-Tracker':'1'},body:JSON.stringify(body)
}:{headers:{Cookie:cookie}})});
const hex=n=>Buffer.from(crypto.getRandomValues(new Uint8Array(n))).toString('hex');
async function account(name){
  const r=await prefs('',{action:'signup',username:name+'@example.test',password:'Testing!',salt:hex(16),proof:hex(32)});
  assert.equal(r.status,200);const b=await r.json();
  return {id:b.user.id,cookie:r.headers.get('set-cookie').split(';')[0]};
}
const a=await account('one'),b=await account('two');
const get=async c=>(await prefs(c.cookie)).json();
const set=async(c,key,value,uid=c.id)=>prefs(c.cookie,{action:'preference',userId:uid,key,value});
assert.equal((await get(a)).preferences.theme,'dark');
assert.equal((await set(a,'theme','white')).status,200);
const table={columns:['company','stage','found'],sortBy:'position',sortDir:'asc',stages:['Found','Offer']};
assert.equal((await set(a,'positions',table)).status,200);
assert.deepEqual((await get(a)).preferences,{theme:'white',tables:{positions:table}});
assert.equal((await get(a)).revision,0);assert.equal((await get(b)).preferences.theme,'dark');
assert.equal((await set(a,'theme','other')).status,422);
assert.equal((await set(a,'theme','dark',b.id)).status,401);
assert.equal((await set(a,'companies',{columns:[]})).status,422);
assert.equal((await prefs('',{action:'preference',userId:a.id,key:'theme',value:'white'})).status,401);
for(const action of ['chatHistory','chatSend','chatClear'])assert.equal((await prefs(a.cookie,{action})).status,410);
for(const method of ['GET','POST','PATCH','DELETE']){
  for(const path of ['connection/status','keys','inbox/messages','tracker/applications','skill.md']){
    const r=retired({request:new Request('https://jobs.ronu.one/api/v1/'+path,{method})});assert.equal(r.status,410);
  }
}
assert.equal(db.sqlite.prepare("SELECT count(*) n FROM sqlite_master WHERE name LIKE '%chat%'").get().n,0);
for(const version of [1,2]){
  const old=new LocalD1();old.sqlite.exec(schema);
  old.sqlite.exec("INSERT INTO accounts(id,username,salt,verifier,created_at,updated_at) VALUES('u','old','s','v',1,1);INSERT INTO companies VALUES('u',1,'Kept','','','','',0)");
  if(version===2)old.sqlite.exec("CREATE TABLE chat_conversations(id TEXT PRIMARY KEY);CREATE TABLE chat_messages(id INTEGER PRIMARY KEY,thread TEXT REFERENCES chat_conversations(id), text TEXT);INSERT INTO chat_conversations VALUES('t');INSERT INTO chat_messages VALUES(1,'t','Historical text');INSERT INTO tracker_schema VALUES(2)");
  await Promise.all([initialize(old),initialize(old)]);
  assert.equal(old.sqlite.prepare('SELECT max(version) v FROM tracker_schema').get().v,4);
  assert.equal(old.sqlite.prepare('SELECT name FROM companies').get().name,'Kept');
  if(version===2)assert.equal(old.sqlite.prepare('SELECT text FROM archived_chat_messages').get().text,'Historical text');
  assert.equal(old.sqlite.prepare('SELECT count(*) n FROM pragma_foreign_key_check').get().n,0);
}
console.log('Passed: theme and table preferences, account isolation, retired routes, new installation and both older schema migrations.');
