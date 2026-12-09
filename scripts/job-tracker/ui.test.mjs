import fs from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";
const html=fs.readFileSync("docs/job-tracker/index.html","utf8");
const code=html.split("<script>")[1].split("</script>")[0];
const storage=new Map([["jt-demo-colvis",'{"loc":true}'],["jt-demo-colw",'{"1":"23%"}'],["jt-demo-posw",'{"2":"47%"}']]);
function boot(query="",params={}){
 const controls={};
 const $=id=>controls[id]??={
  value:/^f-(?!position)/.test(id)?"All":"",innerHTML:"",setAttribute(){},style:{setProperty(){},removeProperty(){}},
  classList:{toggle(){},add(){},remove(){}},showModal(){},close(){},focus(){},insertAdjacentHTML(){},reset(){},addEventListener(){},elements:{description:{addEventListener(){}}}
 };
 const env=vm.createContext({URL,URLSearchParams,location:{search:query,...params.location},fetch:params.fetch,crypto,TextEncoder,AbortController,clearTimeout,setTimeout,window:{addEventListener(){}},navigator:{clipboard:{writeText:async s=>{clip=s}}},document:{hidden:true,body:{replaceChildren(){}},getElementById:$,querySelector(){},addEventListener(){}},
  matchMedia:()=>({matches:false}),localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
  FormData:function(form){return Object.entries(form.mock)},confirm:()=>true,alert:x=>{throw new Error(x)}});
 const run=src=>vm.runInContext(src,env);
 run(code.replace("void startTracker();","var started=startTracker();"));
 return {run,$,submit:mock=>{const el=$("record-form");el.mock=mock;el.onsubmit({preventDefault(){}});assert.equal($("error").textContent,"")}};
}
const {run,$,submit}=boot();
assert.equal($("appcount").textContent,"7 applications");
assert.equal(run("DATA.companies.length"),4);
assert.equal(run("DATA.positions.length"),15);
assert.equal(run("DATA.applications.every(a=>linkedApp(linkedPos(a))===a)"),true);
assert.equal($("cv-loc").checked,true);
assert.equal(run("COLW[1]"),"23%");
run("openCompany()");
assert.match($("dcpanel").innerHTML,/Contacts/);
assert.equal(run("POSW[2]"),"47%");
assert.equal(run("linkedApp(posList()[selPos])===DATA.applications[selApp]"),true);
const description="Position: FX Analyst\nCompany: Example Bank\nLocation: New York\nSalary: $120,000\nDeadline: 2027-03-06\nAssess cash flows <script>";
const parsed=run("parsePosting("+JSON.stringify(description)+")");
assert.equal(parsed.title,"FX Analyst");
assert.equal(parsed.company,"Example Bank");
assert.equal(parsed.deadline,"2027-03-06");
const fields={...parsed,description,found:"2026-12-09",url:"https://example.org/jobs/3"};
run("newApp()");submit(fields);
assert.equal(run("selApp"),0);
assert.equal(run("DATA.applications.length"),8);
assert.match($("app-detail").innerHTML,/cash flows &lt;script&gt;/);
run("newApp()");submit(fields);
assert.equal(run("DATA.applications.length"),8);
run("openCompany();postingForm(true)");submit({...fields,url:"https://example.org/jobs/4"});
assert.equal(run("posList().length"),2);
assert.equal(run("DATA.companies.length"),5);
run("addAppFromPos();saveField(10,'https://example.org/jobs/5')");
assert.equal(run("DATA.applications.length"),9);
assert.equal(run("linkedPos(DATA.applications[1])[7]"),fields.url);
assert.equal(run("linkedPos(DATA.applications[0])[7]"),"https://example.org/jobs/5");
run("contactForm(selCompany,0,DATA.applications[0][14])");
submit({name:"Jo & Sam",phone:"555-0101",position:"Recruiter",email:"jo@example.org"});
assert.match($("dcpanel").innerHTML,/Jo &amp; Sam/);
assert.match($("app-detail").innerHTML,/mailto:jo@example.org/);
run("autoStatus('Submitted');openCompany();applyPosStatus('Interview');openInApps();autoStatus('Offer')");
assert.equal(run("DATA.applications[0][7]"),"Offer");
assert.equal(run("DATA.applications[1][7]"),"Found");
run("autoStatus('Closed')");submit({outcome:"Offer accepted",note:"Start in May"});
assert.equal(run("posStatus(posList()[selPos])"),"Closed");
assert.equal(run("info(DATA.applications[0]).outcome"),"Offer accepted");
run("openCompany();archivePos();includeArchived=true;renderCompany()");
assert.equal(run("posList().length"),1);
run("archivePos();includeArchived=false;openInApps();autoStatus('Interview')");
assert.equal(run("info(DATA.applications[0]).outcome"),"");
run("logEvent()");submit({date:"2026-12-09",kind:"Call",text:"Check timeline"});
run("DATA.applications[0][13]='Call recruiter';doneNext();$('appsearch').value='nothing matches this';renderApps()");
assert.equal(run("selApp"),-1);
run("clearFilters();setSort('date');toggleCol('pub',true)");
assert.equal($("appcount").textContent,"9 applications");
const reload=boot("?view=dc");
assert.equal(reload.run("DATA.applications.length"),9);
assert.equal(reload.run("DATA.positions.length"),17);
assert.ok(reload.run("info(DATA.applications[0]).history.some(h=>h[1].includes('Call recruiter'))"));
assert.ok(reload.run("info(DATA.applications[0]).history.some(h=>h[1].includes('Offer accepted'))"));
assert.equal(reload.run("info(DATA.applications[0]).contact===findCompany('Example Bank').contacts[0].id"),true);
assert.equal(reload.run("COLVIS.pub"),true);
assert.equal(reload.run("webURL('javascript:alert(1)')"),"");
console.log("Passed classic tracker checks for original settings, job capture, contact linking, duplicate titles, outcomes, activity, archive, search and reload.");

import {LocalD1} from './local-d1.mjs';
import {onRequest} from '../../docs/job-tracker/functions/api/tracker.js';
import {onRequest as inboxRequest} from '../../docs/job-tracker/functions/api/v1/[[path]].js';
const inboxDb=new LocalD1();
let clip='';
const db=new LocalD1(),origin='https://jobs.ronu.one',name='cloud+test@example.org';
const phrase='A!bcdefg';
function client(){
 let cookie='',offline=false,dropReply=false;
 const calls=[];
 
 const params={location:{protocol:'https:',hostname:'jobs.ronu.one',reload(){}},
 async fetch(url,opts){
   if(offline)throw new Error('offline');
   const request=new Request(origin+url,{...opts,headers:{...opts.headers,origin,cookie}});
   const action=opts.body&&JSON.parse(opts.body);
   if(action&&action.action!=='signup')assert.equal(Object.hasOwn(action,'password'),false);
   calls.push({url,body:opts.body,headers:opts.headers});
   const r=await (url.startsWith('/api/v1/')?inboxRequest:onRequest)({request,env:{JOBS_DB:db,DB:inboxDb}});
   if(dropReply){dropReply=false;throw new Error('lost reply')}
   if(r.headers.has('Set-Cookie'))cookie=r.headers.get('Set-Cookie').split(';')[0];
   return r;
 }};
 return {boot:()=>boot('',params),offline:v=>{offline=v},calls,loseNext:()=>{dropReply=true}};
}
async function auth(ui,signup){
 await ui.run('started');ui.run('authDialog('+signup+')');
 assert.equal(ui.$('username').type,'email');
 assert.equal(ui.$('password').minLength,signup?8:1);
 assert.equal(ui.$('auth-legacy').hidden,signup);
 ui.$('username').value=signup?'  CLOUD+Test@Example.org  ':name;ui.$('password').value=phrase;
 await ui.run('authenticate({preventDefault(){}})');
 assert.equal(ui.$('auth-error').textContent,'');
 assert.equal(ui.run('signedIn.username'),name);
}
const deviceA=client(),deviceB=client(),first=deviceA.boot();
// Older accounts used the username as part of the PBKDF2 salt. They keep that exact input.
const legacy=client().boot();
await legacy.run('started');legacy.run('authDialog(false,true)');
assert.equal(legacy.$('username').type,'text');
const oldSalt='c'.repeat(32),oldName='older-user',oldPass='an older long passphrase';
const oldProof=await legacy.run("deriveProof("+JSON.stringify(oldPass)+",'older-user','"+oldSalt+"')");
const oldHash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('ronu-jobs-v1:old-account:'+oldSalt+':'+oldProof));
db.sqlite.prepare('INSERT INTO accounts(id,username,salt,verifier,created_at,updated_at) VALUES(?,?,?,?,0,0)')
  .run('old-account',oldName,oldSalt,Buffer.from(oldHash).toString('hex'));
legacy.$('username').value=oldName;legacy.$('password').value=oldPass;
await legacy.run('authenticate({preventDefault(){}})');
assert.equal(legacy.run('signedIn.id'),'old-account');
await legacy.run('logOut()');
await first.run('started');first.run('authDialog(true)');
for(const [identifier,pwd,pattern] of [
 [oldName,phrase,/email address/],[name,'A!short',/8 characters/],[name,'onlylower!',/uppercase/],
 [name,'OnlyLetters',/special character/],[name,'A spaces',/special character/]
]){
 first.$('username').value=identifier;first.$('password').value=pwd;
 await first.run('authenticate({preventDefault(){}})');
 assert.match(first.$('auth-error').textContent,pattern);
 assert.equal(first.run('signedIn'),null);
}
assert.equal(first.run("validPassword('Éabcdef!')"),true);
assert.equal(first.run("validPassword('Aabcdef_')"),true);
assert.equal(first.run("validPassword('Xlonger!phrase')"),true);
const before=storage.get('jt-demo-v1');
await auth(first,true);
assert.equal(first.run("DATA.applications.length"),0);
assert.ok(first.$('account-nav').innerHTML.includes('Import browser data'));
first.run('copyLocal()');first.submit({});
assert.equal(await first.run('flushTracker()'),true);
assert.equal(first.run('version'),1);
assert.equal(first.run("DATA.applications.length"),9);
first.run('newApp()');first.submit({...fields,company:'Private Firm',title:'Personal Role',url:''});
first.run("autoStatus('Submitted');contactForm(linkedPos(DATA.applications[0])[0],0,DATA.applications[0][14])");
first.submit({name:'Private Recruiter',phone:'555-0101',position:'HR',email:'recruiter@example.org'});
first.run("logEvent()");first.submit({kind:'Email',date:'2026-12-09',text:'Private follow-up'});
assert.equal(await first.run('flushTracker()'),true);
assert.equal(storage.get('jt-demo-v1'),before);
const other=deviceB.boot();
await auth(other,false);
assert.equal(other.run("DATA.applications[0][2]"),'Personal Role');
assert.equal(other.run("DATA.applications[0][7]"),'Submitted');
assert.equal(other.run("findCompany('Private Firm').contacts[0].name"),'Private Recruiter');
assert.ok(other.run("info(DATA.applications[0]).history[0][1]").includes('Private follow-up'));
deviceB.offline(true);
other.run("autoStatus('Interview')");
assert.equal(await other.run('flushTracker()'),false);
assert.equal(other.run('unsaved&&blocked'),true);
deviceB.offline(false);
assert.equal(await other.run('flushTracker()'),true);
first.run("autoStatus('Closed')");first.submit({outcome:'Other',note:''});
assert.equal(await first.run('flushTracker()'),false);
assert.ok(first.$('save-alert').textContent.includes('newer'));
const reloadA=deviceA.boot();await reloadA.run('started');
assert.equal(reloadA.run('DATA.applications[0][7]'),'Interview');
assert.equal(storage.get('jt-demo-v1'),before);
const speak=async (ui,msg)=>{
 ui.$('chat-text').value=msg;
 await ui.run('sendChat({preventDefault(){}})');
};
// Simulate the external AI with an isolated client. Website fetch never receives or uses a Bearer header.
reloadA.run("activeView='connect';renderConnection()");
await reloadA.run('syncConnection()');
assert.equal(reloadA.$('connect-badge').textContent,'Not connected');
await reloadA.run("manageKey('issue')");
assert.equal(reloadA.$('connect-badge').textContent,'Waiting for your AI');
await reloadA.run('copyConnector(true)');
assert.equal(reloadA.$('key-value').textContent,'');
assert.ok(/^jt_[0-9a-f]{64}$/.test(clip));
assert.ok(!JSON.stringify([...storage]).includes(clip));
assert.ok(!JSON.stringify(deviceA.calls).includes(clip));
const aiCall=async (path,body)=>{
 const request=new Request(origin+'/api/v1'+path,{method:body?'POST':'GET',
  headers:{Authorization:'Bearer '+clip,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});
 const res=await inboxRequest({request,env:{DB:inboxDb,JOBS_DB:db}});
 assert.ok(res.ok,path+' '+res.status); return res.json();
};
await reloadA.run('syncConnection()');
assert.equal(reloadA.$('connect-badge').textContent,'Waiting for your AI');
await aiCall('/tracker/applications');
await reloadA.run('syncConnection()');
assert.equal(reloadA.$('connect-badge').textContent,'Connected');
assert.match(reloadA.$('last-call').textContent,/Last call/);
reloadA.run("activeView='chat'");
await reloadA.run('loadChat()');
await speak(reloadA,clip);
assert.ok(!JSON.stringify(deviceA.calls).includes(clip));
await speak(reloadA,'<img src=x>\nFictional job');
assert.match(reloadA.$('chat-log').innerHTML,/Queued/);
assert.match(reloadA.$('chat-log').innerHTML,/&lt;img src=x&gt;/);
const items=await aiCall('/inbox/messages?status=new');
assert.equal(items.messages.length,1);
const path='/inbox/messages/'+items.messages[0].id;
await aiCall(path);await reloadA.run('loadChat()');
assert.match(reloadA.$('chat-log').innerHTML,/Picked up/);
await aiCall('/tracker/applications',{role:'Test Role',company:'Fictional Acme',next_step:'Check details'});
await aiCall(path+'/reply',{reply:'<b>Saved</b>'});
await reloadA.run('loadChat()');
assert.match(reloadA.$('chat-log').innerHTML,/Replied/);
assert.match(reloadA.$('chat-log').innerHTML,/&lt;b&gt;Saved/);
assert.equal(reloadA.run('DATA.applications[0][2]'),'Test Role');
assert.equal(reloadA.run("findCompany('Private Firm').contacts[0].name"),'Private Recruiter');
assert.ok(!JSON.stringify(deviceA.calls).includes(clip));
assert.ok(!JSON.stringify([...storage]).includes('Fictional job'));
await other.run('loadChat()');assert.match(other.$('chat-log').innerHTML,/Replied/);
deviceB.offline(true);await speak(other,'My second message');
assert.equal(other.$('chat-text').value,'My second message');
deviceB.offline(false);deviceB.loseNext();
await speak(other,'My second message');
assert.equal(other.$('chat-text').value,'My second message');
await speak(other,'My second message');
assert.equal(other.$('chat-text').value,'');
assert.equal((await aiCall('/inbox/messages')).messages.length,2);
await reloadA.run('loadChat()');await reloadA.run('clearChat()');
assert.equal(reloadA.run('conversation.messages.length'),0);
assert.equal(reloadA.run('DATA.applications[0][2]'),'Test Role');
assert.equal(storage.get('jt-demo-v1'),before);
console.log('Passed browser-to-inbox round trip with simulated AI, safe rendering, status, real tracker update, offline retry, clearing and storage isolation.');
await reloadA.run('logOut()');
const guest=deviceA.boot();await guest.run('started');
assert.equal(guest.run('signedIn'),null);assert.equal(guest.run("DATA.companies.some(c=>c.name==='Private Firm')"),false);
assert.equal(guest.run("DATA.applications.length"),9);
assert.ok(!JSON.stringify([...storage]).includes(phrase));
console.log('Passed existing username compatibility, eight-character email signup, end-to-end account, import, offline, unsaved edits, concurrent tabs, two devices, logout and demo isolation tests.');

