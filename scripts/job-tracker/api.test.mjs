import assert from 'node:assert/strict';
import {LocalD1} from './local-d1.mjs';
import {onRequest} from '../../docs/job-tracker/functions/api/tracker.js';
import {createHash,randomBytes} from 'node:crypto';
const db=new LocalD1(),base='https://jobs.ronu.one';
function credentials(username) {
  return {username,password:'A!abcdef',salt:randomBytes(16).toString('hex'),proof:randomBytes(32).toString('hex')};
}
const a=credentials('first+test@example.com'),b=credentials('second-test@example.org');
function login({username,salt,proof,password}){
  return {action:'login',username,salt,proof:createHash('sha256').update('ronu-jobs-email-v1:'+proof+':'+password).digest('hex')};
}
async function call(status,body,cookie='',origin=base,host=base){
  const headers={cookie};
  if(body)Object.assign(headers,{Origin:origin,'Content-Type':'application/json','X-Ronu-Tracker':'1'});
  const res=await onRequest({env:{JOBS_DB:db},request:new Request(host+'/api/tracker',{headers,method:body?'POST':'GET',body:body?JSON.stringify(body):null})});
  const value=await res.json();
  assert.equal(res.status,status,JSON.stringify({action:body?.action,status:res.status,error:value.error}));
  assert.match(res.headers.get('cache-control'),/no-store/);
  const set=res.headers.get('set-cookie')||'';
  if(set)assert.match(set,/Path=\/; Secure; HttpOnly; SameSite=Strict/);
  return {...value,cookie:set.split(';')[0]};
}
assert.equal((await call(200)).user,null);
await call(401,{action:'save'});
await call(403,{action:'signup',...a},'','https://untrusted.example');
await call(404,null,'',base,'https://untrusted.example');
for(const username of ['first-test','no@domain','two@@example.com','a b@site.com','x@-test.net','a..b@test.net','.foo@site.net','x'.repeat(65)+'@example.com']){
  await call(422,{action:'signup',...a,username});
}
for(const password of ['A!bcdef','abcdefg!','Abcdefgh','Abcdefg ','Abcdefg1',null,undefined]){
  await call(422,{action:'signup',...a,password});
}
const alice=await call(200,{action:'signup',...a,username:'  FIRST+Test@Example.Com  '});
assert.equal(alice.user.username,a.username);
assert.ok(!JSON.stringify(alice).includes(a.password));
const accountRow=db.sqlite.prepare('SELECT * FROM accounts WHERE id=?').get(alice.user.id);
assert.ok(!JSON.stringify(accountRow).includes(a.password));
assert.notEqual(accountRow.verifier,login(a).proof);
const bob=await call(200,{action:'signup',...b});
await call(409,{action:'signup',...a,username:a.username.toUpperCase()});
await call(401,{...login(a),proof:a.proof});
assert.deepEqual(alice.state.companies,[]);
assert.notEqual(alice.user.id,bob.user.id);
assert.equal((await call(200,{action:'salt',username:a.username})).salt,a.salt);
const state={
 lastId:3,
 companies:[{id:1,name:'Fictional',url:'',login:'Not set up',notes:'Text & quotes "é"',last_checked:'',count:1,contacts:[{id:2,name:'Sample',position:'Recruiter',phone:'+1 212 555 0100',email:'test@example.com'}]}],
 positions:[[1,'Markets','Analyst','NY','USD','2026-12-09','Submitted','https://example.org/role',3]],
 applications:[['Fictional','Markets','Analyst','NY','2026-12-09','','','Submitted','2026-12-09','USD','https://example.org/role','Resume.pdf','','Call',3]],
 records:{3:{id:3,description:'Long description \\n text <b>保</b>',contact:2,published:'',deadline:'',due:'2026-12-11',submitted:'2026-12-09',outcome:'',archived:false,history:[['2026-12-09','Submitted'],['2026-12-09','Found']]}}
};
const save={action:'save',userId:alice.user.id,revision:0,state};
const x=await call(200,save,alice.cookie);
assert.equal(x.revision,1);
const check=await call(200,null,alice.cookie);
assert.deepEqual(check.state,state);
assert.deepEqual((await call(200,null,bob.cookie)).state.companies,[]);
await call(401,save,bob.cookie);
const second=await call(200,{...login(a),username:a.username.toUpperCase()});
assert.deepEqual(second.state,state);
state.companies[0].name='Other account';
await call(200,{...save,userId:bob.user.id},bob.cookie);
await call(409,save,second.cookie);
assert.deepEqual((await call(200,null,alice.cookie)).state,check.state);
assert.equal((await call(200,null,bob.cookie)).state.companies[0].name,'Other account');
state.companies[0].name='Fictional';
state.companies[0].contacts[0].name='Changed';
state.records[3].history.unshift(['2026-12-10','Call']);
state.positions[0][4]='GBP';state.applications[0][9]='GBP';
await call(200,{...save,revision:1},alice.cookie);
assert.deepEqual((await call(200,null,second.cookie)).state,state);
state.companies[0].contacts=[];state.companies.push({id:2,name:'Other',contacts:[{id:2,name:'Contact'}]});
await call(422,{...save,revision:2},alice.cookie);
state.records[3].contact='';state.companies.pop();
await call(200,{...save,revision:2},alice.cookie);
assert.deepEqual((await call(200,null,alice.cookie)).state,state);
const old=db.sqlite.prepare('SELECT count(*) n FROM contacts').get().n;
assert.equal(old,1);
assert.equal(db.sqlite.prepare('SELECT COUNT(*) n FROM pragma_foreign_key_check').get().n,0);
db.sqlite.exec("CREATE TRIGGER fail_test BEFORE UPDATE ON companies BEGIN SELECT RAISE(ABORT,'test transaction rollback'); END;");
state.companies[0].name='Should roll back';
await call(503,{...save,revision:3},second.cookie);
assert.equal((await call(200,null,second.cookie)).revision,3);
assert.equal((await call(200,null,second.cookie)).state.companies[0].name,'Fictional');
db.sqlite.exec('DROP TRIGGER fail_test;');
await call(200,{action:'logout',userId:alice.user.id},alice.cookie);
assert.equal((await call(200,null,alice.cookie)).user,null);
await call(401,save,alice.cookie);
assert.equal((await call(200,null,second.cookie)).user.username,a.username);
assert.equal((await call(200,null,bob.cookie)).state.companies[0].contacts[0].name,'Sample');
assert.equal(db.sqlite.prepare('SELECT verifier FROM accounts WHERE id=?').get(alice.user.id).verifier===a.proof,false);
db.sqlite.exec('UPDATE sessions SET expires_at=0');
assert.equal((await call(200,null,second.cookie)).user,null);
for(let i=0;i<12;i++)await call(401,{...login(a),proof:b.proof});
await call(429,{...login(a),proof:b.proof});
console.log('Passed: email normalization, password policy, schema, signup, second browser, user isolation, data roundtrip, logout, stale writes, rollback, invalid links, limits and expiry.');

