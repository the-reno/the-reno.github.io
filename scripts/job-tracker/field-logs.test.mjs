import assert from "node:assert/strict";
import vm from "node:vm";
import {readFile} from "node:fs/promises";
import {onRequest} from "../../docs/job-tracker/functions/api/tracker.js";
import {LocalD1} from "./local-d1.mjs";

const db=new LocalD1(),origin="https://jobs.ronu.one",ctx=vm.createContext({Intl,Date,crypto,URL});
for(const file of ["codes","model","journal","log-fields","wire","sheets"])
  vm.runInContext(await readFile(new URL("../../docs/job-tracker/app/"+file+".js",import.meta.url),"utf8"),ctx);
const [M,F,J,W,S]=vm.runInContext("[TrackerModel,TrackerLogFields,TrackerJournal,TrackerWire,TrackerSheets]",ctx);
let cookie="",me,revision;
async function api(action,status=200){
  const request=new Request(origin+"/api/tracker?format=4",action?{method:"POST",headers:{Origin:origin,Cookie:cookie,"X-Ronu-Tracker":"1","Content-Type":"application/json"},body:JSON.stringify({...action,format:4})}:{headers:{Cookie:cookie}});
  const res=await onRequest({env:{JOBS_DB:db},request});
  const data=await res.json();assert.equal(res.status,status,JSON.stringify(data));
  if(res.headers.has("Set-Cookie"))cookie=res.headers.get("Set-Cookie").split(";")[0];
  return data;
}
const user=await api({action:"signup",username:"fieldtest@example.test",password:"Sample!x",salt:"1".repeat(32),proof:"2".repeat(64)});
me=user.user.id;revision=user.revision;
const w=W.readWorkspace(user.workspace,user.preferences);
const firm=M.saveCompany(w,{name:"Test Finance",notes:"Original"}).record;
const second=M.saveCompany(w,{name:"Example Research"}).record;
const person=M.saveContact(w,{name:"A. Example",companyId:firm.id,email:"first@example.test"}).record;
const p=M.savePosition(w,{company:firm.name,title:"Treasury Analyst",found:"2026-12-01"}).record;
M.startApplication(w,p.id,"Mapped");
function operation(){return {action:"save",userId:me,revision,operationId:crypto.randomUUID(),state:W.write(w)}}
async function save(){
  const op=operation(),response=await api(op);
  revision=response.revision;return {op,events:response.logs};
}
const created=await save();
assert.equal(created.events.find(e=>e.type==="Application added").changes.stage.to,"Mapped");
function edit(group,id,key,to,closing){
  const r=F.record(w,group,id);
  F.apply(w,group,id,key,F.value(r,key),to,closing);
}
edit("Applications",p.id,"contactId",person.id);
await save();
edit("Applications",p.id,"stage","Submitted");
const submission=await save(),event=submission.events[0];
assert.equal(submission.events.length,1);assert.deepEqual(event.changes.stage,{from:"Mapped",to:"Submitted"});
assert.ok(event.changes.submitted.to);
assert.equal((await api(submission.op)).logs[0].seq,event.seq);
edit("Applications",p.id,"stage","Interview");await save();
const saved=(await api()).workspace;
const book=S.fromWorkspace(W.readWorkspace(saved)),logs=book[3];
assert.deepEqual(Array.from(logs.columns.slice(0,5),c=>c.label),["Log ID","Field","From","To","Time (UTC)"]);
const fieldRow=logs.rows.findIndex(r=>r[0]===event.seq+".FL03"&&r[1]==="Status"),target=logs.targets[fieldRow];
assert.equal(logs.rows[fieldRow][3],"Submitted");
assert.ok(logs.rows.some(r=>r[0]===event.seq+".FL18"&&r[1]==="Date submitted"));
assert.deepEqual([target.group,target.id,target.key],["Applications",p.id,"stage"]);
const current=F.value(F.record(w,target.group,target.id),target.key);
assert.equal(current,"Interview");
assert.throws(()=>F.apply(w,target.group,target.id,target.key,"Submitted","Offer"),/changed while/);
assert.throws(()=>F.apply(w,target.group,target.id,target.key,current,"Closed",""),/closing outcome/);
F.apply(w,target.group,target.id,target.key,current,"Closed","Offer accepted");
const closed=(await save()).events[0];
assert.deepEqual(closed.changes.stage,{from:"Interview",to:"Closed"});
assert.equal(closed.changes.outcome.to,"Offer accepted");
assert.ok(closed.seq>event.seq);
edit("Applications",p.id,"stage","Found");assert.equal((await save()).events[0].changes.outcome.from,"Offer accepted");
assert.throws(()=>edit("Applications",p.id,"outcome","Other"),/available field/);
assert.throws(()=>edit("Contacts",person.id,"companyId",second.id),/linked to a position/);
edit("Applications",p.id,"companyId",second.id);
const relink=(await save()).events[0];
assert.equal(relink.changes.companyId.to,second.id);assert.equal(relink.changes.contactId.to,"");
assert.throws(()=>edit("Applications",p.id,"contactId",person.id),/available value/);
edit("Contacts",person.id,"companyId",second.id);
edit("Contacts",person.id,"email","new@example.test");
edit("Companies",second.id,"name","Example Research Group");
edit("Applications",p.id,"archived","true");
edit("Applications",p.id,"resumeName","Treasury resume.pdf");
edit("Applications",p.id,"fitNotes","First review");
assert.throws(()=>edit("Companies",second.id,"lastChecked","2026-02-31"),/valid date/);
assert.throws(()=>edit("Contacts",person.id,"email","broken email"),/email address/);
const updated=await save();
assert.ok(updated.events.some(e=>e.contactId===person.id&&e.changes.email?.to==="new@example.test"));
assert.ok(updated.events.some(e=>e.companyId===second.id&&e.changes.name?.to==="Example Research Group"));
edit("Applications",p.id,"fitNotes","First review");assert.equal((await save()).events.length,0);
const final=(await api()).workspace,record=final.Applications[0];
assert.equal(record.archived,true);assert.equal(record.stage,"Found");assert.equal(record.resumeName,"Treasury resume.pdf");assert.equal(record.companyId,second.id);
assert.deepEqual(final.Logs.find(e=>e.seq===event.seq).changes.stage,{from:"Mapped",to:"Submitted"});
const history=W.readWorkspace(final),originalCount=history.logs.length;
history.logs.push({seq:2000,type:"Earlier history",summary:"A note",occurredAt:"2026-02-01",changes:{}},
  {seq:2001,type:"Application edited",applicationId:p.id,changes:{description:{from:"a".repeat(36000),to:"b".repeat(36000)}},occurredAt:"2026-12-01T14:00:00.001Z"},
  {seq:2002,type:"Appearance changed",changes:{theme:{from:"dark",to:"white"}},occurredAt:"2026-12-01T14:00:00.001Z"});
const grid=S.fromWorkspace(history)[3],past=grid.rows.findIndex(r=>r[0]==="2000");
assert.deepEqual(Array.from(grid.rows[past].slice(1,5)),["","","","2026-02-01"]);
const profile=grid.rows.findIndex(r=>r[0]==="2002"),description=grid.rows.findIndex(r=>r[0]==="2001");
assert.equal(grid.targets[past],null);assert.equal(grid.targets[profile].group,"Profile");
assert.ok(profile<description&&description<past);
assert.ok(grid.rows.every((row,i)=>!i||grid.rows[i-1][4]>=row[4]));
assert.equal(grid.columns[4].label,"Time (UTC)");
assert.ok(grid.columns.some(c=>c.label==="To (2)"));
assert.ok(grid.rows.length>originalCount+3);
assert.equal(J.changes(J.collections(w),J.collections(w)).length,0);
console.log("Passed: field corrections from earlier logs, linked-record updates, timestamped multi-field history, atomic D1 saves, current-value validation, same-event rows, legacy events and long workbook cells.");
