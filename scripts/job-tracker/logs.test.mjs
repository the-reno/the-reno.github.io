import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {LocalD1} from "./local-d1.mjs";
import {schema,preferencesSchema,initialize} from "../../docs/job-tracker/database/schema.js";
import {loadAccount} from "../../docs/job-tracker/database/state.js";
import {onRequest} from "../../docs/job-tracker/functions/api/tracker.js";
const db=new LocalD1();
db.sqlite.exec(schema+preferencesSchema);
db.sqlite.exec(`
INSERT INTO accounts(id,username,salt,verifier,created_at,updated_at,last_id) VALUES('existing','old','x','y',1,1,4);
INSERT INTO companies VALUES('existing',1,'Acme','','','','',0);
INSERT INTO contacts VALUES('existing',2,1,'A. Example','Recruiter','','',0);
INSERT INTO positions VALUES('existing',3,1,'Risk','Mapped role','','','2026-12-01','','Original posting','','',0,2);
INSERT INTO positions VALUES('existing',4,1,'Risk','Submitted role','','','2026-12-02','','Second posting','','',1,1);
INSERT INTO position_details VALUES('existing',3,'00009','Good fit');
INSERT INTO applications VALUES('existing',4,1,'Acme','Submitted','2026-12-08','','','Call','2026-12-12','2026-12-07','',2,1);
INSERT INTO activities VALUES('existing',4,1,'2026-12-08','Found');
INSERT INTO activities VALUES('existing',4,2,'2026-12-08','Submitted');
`);
const base="https://jobs.ronu.one";
async function api(cookie,body,status=200){
  const res=await onRequest({env:{JOBS_DB:db},request:new Request(base+"/api/tracker?format=4",{method:body?"POST":"GET",headers:body?{Cookie:cookie,Origin:base,"Content-Type":"application/json","X-Ronu-Tracker":"1"}:{Cookie:cookie},body:body?JSON.stringify({...body,format:4}):undefined})});
  const v=await res.json();assert.equal(res.status,status,JSON.stringify(v));return {v,cookie:res.headers.get("Set-Cookie")?.split(";")[0]};
}
const cookie="a".repeat(64),sha=createHash("sha256").update(cookie).digest("hex"),session="__Host-ronu_jobs="+cookie;
db.sqlite.prepare("INSERT INTO sessions VALUES(?,'existing',?)").run(sha,Math.floor(Date.now()/1000)+900);
await Promise.all([initialize(db),initialize(db)]);
const migrated=(await api(session)).v;
assert.equal(migrated.workspace.Applications.length,2);
const [mapped,active]=migrated.workspace.Applications;
assert.equal(mapped.stage,"Mapped");assert.equal(mapped.requisition,"00009");assert.equal(mapped.fitNotes,"Good fit");assert.equal(mapped.id,"3");
assert.equal(active.archived,true);assert.equal(active.contactId,"2");assert.equal(active.nextStep,"Call");assert.equal(active.submitted,"2026-12-07");
assert.deepEqual(migrated.workspace.Logs.filter(l=>l.eventCode==="EV09").map(l=>[l.seq,l.summary,l.occurredAt,l.recordedAt]),[[1,"Found","2026-12-08",""],[2,"Submitted","2026-12-08",""]]);
const baselines=migrated.workspace.Logs.filter(e=>e.eventCode==="EV04");
assert.deepEqual(baselines.map(e=>e.entityCode),["ET02","ET03","ET01","ET01"]);
for(const event of baselines){
  const group=TrackerCodes.groupOf(event);
  const record=migrated.workspace[group].find(x=>x.id===(event.applicationId||event.contactId||event.companyId));
  for(const f of TrackerCodes.byGroup(group))assert.equal(event.changes[f.key].to,record[f.key],f.label);
}
const compat=await loadAccount(db,{user_id:"existing"});
const state=compat.state;state.detailsVersion=1;let rev=migrated.revision;
function req(event){return {action:"save",userId:"existing",operationId:crypto.randomUUID(),revision:rev,state:structuredClone(state),event};}
async function apply(body){
  const result=(await api(session,body)).v;rev=result.revision;return result.logs;
}
state.records[3].requisition="00009";state.records[3].fitNotes="Good fit";
const transition=async stage=>{state.applications[0][7]=stage;state.positions[1][6]=stage;return apply(req());};
const first=await transition("Interview"),second=await transition("Submitted"),third=await transition("Interview");
assert.deepEqual([first,second,third].map(l=>[l.length,l[0].changes.stage.from,l[0].changes.stage.to]),[[1,"Submitted","Interview"],[1,"Interview","Submitted"],[1,"Submitted","Interview"]]);
assert.ok(first[0].seq<second[0].seq&&second[0].seq<third[0].seq);
assert.equal(first[0].recordedAt.slice(0,10),third[0].recordedAt.slice(0,10));
const prior="2026-12-06T15:30:00.000Z",manual=req({kind:"manual",group:"Applications",id:"3",type:"Call",note:"Spoke about the role",occurredAt:prior});
const m=(await apply(manual))[0];
assert.equal(m.occurredAt,prior);assert.ok(m.recordedAt&&m.recordedAt!==prior);assert.ok(m.step);
const retry=(await api(session,manual)).v;assert.equal(retry.logs[0].seq,m.seq);
await api(session,{...manual,operationId:crypto.randomUUID()},409);
assert.equal((await api(session)).v.workspace.Logs.length,6+migrated.workspace.Logs.filter(l=>l.eventCode==="EV04").length);
state.records[3].fitNotes="Updated fit";
const detail=(await apply(req()))[0];assert.equal(detail.step,false);assert.equal(detail.changes.fitNotes.from,"Good fit");
await apply(req({kind:"check",id:"1"}));await apply(req({kind:"check",id:"1"}));await apply(req({kind:"export"}));
await api(session,{action:"preference",key:"theme",value:"white",userId:"existing"});
await api(session,{action:"preference",key:"theme",value:"white",userId:"existing"});
const all=(await api(session)).v.workspace;
assert.equal(all.Logs.filter(e=>e.type==="Careers page checked").length,2);assert.equal(all.Logs.filter(e=>e.type==="Appearance changed").length,1);assert.equal(all.Logs.filter(e=>e.type==="Excel exported").length,1);
const other=await api("",{action:"signup",username:"fictional@example.test",password:"Sample!x",salt:"1".repeat(32),proof:"2".repeat(64)});
assert.equal(other.v.workspace.Applications.length,0);assert.deepEqual(other.v.workspace.Logs.map(e=>e.type),["Account created","Signed in"]);
await api(other.cookie,{...req(),userId:"existing"},401);
const download={action:"workspaceEvent",userId:"existing",operationId:crypto.randomUUID(),event:{kind:"export"}};
const audit=(await api(session,download)).v.logs[0];
assert.equal((await api(session,download)).v.logs[0].seq,audit.seq);
const afterDownload=(await api(session)).v;assert.equal(afterDownload.revision,rev);
assert.equal(afterDownload.workspace.Logs.length,all.Logs.length+1);
const emptyState=structuredClone(state);emptyState.companies[0].name="Imported firm";
const imported={action:"save",userId:other.v.user.id,operationId:crypto.randomUUID(),revision:0,state:emptyState,event:{kind:"import",history:[{type:"Call",summary:"Earlier conversation",occurredAt:prior,step:true,applicationId:"3",companyId:"1",contactId:"",changes:{}}]}};
const importEvents=(await api(other.cookie,imported)).v.logs;assert.ok(importEvents.some(e=>e.type==="Imported · Call"&&e.occurredAt===prior&&e.applicationId==="3"));
await api(other.cookie,{...imported,revision:1,operationId:crypto.randomUUID()},422);
const baseline=afterDownload.workspace.Logs.length;
db.sqlite.exec("CREATE TRIGGER test_log_rollback BEFORE INSERT ON logs BEGIN SELECT RAISE(ABORT,'rollback'); END;");
state.companies[0].notes="failure";
await api(session,req(),503);
db.sqlite.exec("DROP TRIGGER test_log_rollback");
const kept=(await api(session)).v;assert.equal(kept.revision,rev);assert.equal(kept.workspace.Companies[0].notes,"");assert.equal(kept.workspace.Logs.length,baseline);
assert.equal(db.sqlite.prepare("SELECT count(*) AS n FROM pragma_foreign_key_check").get().n,0);
console.log("Passed: v3 migration, mapped and archived records, date-only history, same-day transitions, manual event time, idempotent retry, conflict and transaction rollback, export, preferences and account isolation.");
