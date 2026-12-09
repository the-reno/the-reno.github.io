import assert from 'node:assert/strict';
import {LocalD1} from './local-d1.mjs';
import {onRequest} from '../../docs/job-tracker/functions/api/tracker.js';
import {schema,initialize} from '../../docs/job-tracker/database/schema.js';

const db=new LocalD1(),sql=db.sqlite,site='https://jobs.ronu.one';
const clock=Date.now;
const now=clock();
Date.now=()=>now;
sql.exec(schema);
sql.exec(`INSERT INTO accounts (id,username,salt,verifier,revision,created_at,updated_at)
  VALUES('existing','existing','salt','verifier',7,1,2);
  INSERT INTO companies VALUES('existing',1,'Existing company','','','','',0);`);
await Promise.all([initialize(db),initialize(db)]);
assert.equal(sql.prepare('SELECT MAX(version) v FROM tracker_schema').get().v,2);
assert.equal(sql.prepare("SELECT revision FROM accounts WHERE id='existing'").get().revision,7);
assert.equal(sql.prepare('SELECT name FROM companies').get().name,'Existing company');
const prompts=[];
const ai={run:async(model,{messages})=>{
  assert.equal(model,'@cf/mistralai/mistral-small-3.1-24b-instruct');
  prompts.push(messages);return {response:'Synthetic reply '+prompts.length};
}};
async function call(user,body,status=200,provider=ai,origin=site){
  const request=new Request(site+'/api/tracker',{method:'POST',headers:{
    cookie:user?.cookie||'',Origin:origin,'Content-Type':'application/json','X-Ronu-Tracker':'1'
  },body:JSON.stringify({userId:user?.id,...body})});
  const result=await onRequest({request,env:{JOBS_DB:db,AI:provider}});
  const json=await result.json();
  assert.equal(result.status,status,JSON.stringify({action:body.action,status:result.status,error:json.error}));
  assert.match(result.headers.get('cache-control'),/no-store/);
  return {...json,cookie:result.headers.get('set-cookie')?.split(';')[0]};
}
async function signup(username){
  const result=await call(null,{action:'signup',username:username+'@example.org',password:'New-User',proof:'a'.repeat(64),salt:'b'.repeat(32)});
  return {id:result.user.id,cookie:result.cookie};
}
const a=await signup('alpha'),b=await signup('bravo'),history={action:'chatHistory'};
await call(null,history,401);
await call(a,history,403,ai,'https://wrong.example');
await call(b,{...history,userId:a.id},401);
const {thread}=await call(a,history),other=(await call(b,history)).thread;
assert.notEqual(thread,other);
const turn=(text,latest=0,conversation=thread)=>({action:'chatSend',thread:conversation,latest,turnId:crypto.randomUUID(),text});
const initial=turn('Interview for the example company\n<test> & ü');
await call(b,initial,409);
await call(a,{...initial,userId:b.id},401);
for(const text of [' \n ','\0','x'.repeat(16001),null])await call(a,turn(text),422);
await call(a,{...initial,role:'assistant'},422);
await call(a,{...initial,messages:[]},422);
await call(a,initial,503,null);
const saved=await call(a,initial);
assert.equal(saved.latest,2);
assert.equal(saved.messages[0].content,initial.text);
assert.deepEqual(saved.messages.map(m=>m.role),['user','assistant']);
assert.deepEqual((await call(a,initial)).messages,saved.messages);
assert.equal(prompts.length,1);
await call(a,{...initial,text:'edited retry'},409);
await call(a,turn('Stale'),409);
const follow=turn('What about next week?',2);
await call(a,follow);
assert.deepEqual(prompts[1].slice(1),[
  {role:'user',content:initial.text},{role:'assistant',content:'Synthetic reply 1'},{role:'user',content:follow.text}
]);
assert.equal((await call(a,history)).messages.length,4);
assert.deepEqual((await call(b,history)).messages,[]);
await call(b,turn('different private chat',0,other));
assert.deepEqual(prompts[2].slice(1),[{role:'user',content:'different private chat'}]);
assert.equal(sql.prepare('SELECT revision FROM accounts WHERE id=?').get(a.id).revision,0);
const clear={action:'chatClear',thread,latest:4};
await call(b,clear,409);
await call(a,{...clear,latest:2},409);
const bad=turn('retry a failed provider',4);
const error=await call(a,bad,503,{run(){throw Error('untrusted provider detail')}});
assert.doesNotMatch(error.error,/untrusted/);
assert.equal((await call(a,history)).latest,4);
sql.exec(`CREATE TRIGGER fail_reply BEFORE INSERT ON chat_messages WHEN NEW.role='assistant'
  BEGIN SELECT RAISE(ABORT,'fail second write'); END;`);
await call(a,bad,503);
assert.equal((await call(a,history)).messages.length,4);
sql.exec('DROP TRIGGER fail_reply');
const gate=Promise.withResolvers(),inside=Promise.withResolvers();
const pending=call(a,bad,200,{run(){inside.resolve();return gate.promise}});
await inside.promise;
await call(a,turn('another tab',4),409);
await call(a,clear,409);
gate.resolve({response:'ok'});
assert.equal((await pending).latest,6);
await call(a,turn('rate check',6));
await call(a,turn('excess',8),429);
// Exercise >1 page, keeping test timing independent of throttle windows.
for(let n=8;n<48;n+=2){
  sql.exec('DELETE FROM auth_limits');
  await call(a,turn('Synthetic '+n,n));
}
assert.equal(prompts.at(-1).length,18);
const page=await call(a,history);
assert.equal(page.messages.length,40);
assert.equal(page.more,true);
assert.equal(page.messages[0].seq,9);
const earlier=await call(a,{...history,thread,before:9});
assert.deepEqual(earlier.messages.map(m=>m.seq),[1,2,3,4,5,6,7,8]);
assert.equal(earlier.more,false);
await call(b,{...history,thread,before:9},409);
const app={action:'save',revision:0,state:{companies:[{id:1,name:'Never in prompt',contacts:[]}],positions:[],applications:[],records:{}}};
assert.equal((await call(a,app)).revision,1);
assert.equal((await call(a,history)).latest,48);
await call(a,turn('After save',48));
assert.ok(!JSON.stringify(prompts.at(-1)).includes('Never in prompt'));
await call(a,{...clear,latest:50});
const empty=await call(a,history);
assert.notEqual(empty.thread,thread);
assert.equal(empty.messages.length,0);
await call(a,initial,409);
assert.equal(sql.prepare('SELECT count(*) n FROM chat_messages WHERE user_id=?').get(a.id).n,0);
assert.equal(sql.prepare('SELECT name FROM companies WHERE user_id=?').get(a.id).name,'Never in prompt');
assert.equal((await call(b,history)).messages.length,2);
await call(b,turn('sign out mid-request',2,other),409,{async run(){
  await call(b,{action:'logout'});return {response:'Must not be saved'};
}});
await call(b,history,401);
assert.equal(sql.prepare('SELECT count(*) n FROM chat_messages WHERE user_id=?').get(b.id).n,2);
assert.deepEqual(sql.prepare('PRAGMA foreign_key_check').all(),[]);
Date.now=clock;
console.log('Passed migration, session and account isolation, multi-turn context, retry, concurrent tabs, rollback, rate limit, pagination, clear and sign-out.');
