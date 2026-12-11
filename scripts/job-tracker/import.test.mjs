import assert from "node:assert/strict";
import {LocalD1} from "./local-d1.mjs";
import {onRequest} from "../../docs/job-tracker/functions/api/tracker.js";
const db=new LocalD1(),origin="https://jobs.ronu.one";
async function api(actor,body,expected=200){
  const req=new Request(origin+"/api/tracker?format=4",{method:body?"POST":"GET",headers:{Cookie:actor.cookie||"",Origin:origin,
    "X-Ronu-Tracker":"1","Content-Type":"application/json"},body:body?JSON.stringify({...body,userId:actor.id,format:4}):undefined});
  const response=await onRequest({env:{JOBS_DB:db},request:req});
  const value=await response.json();
  assert.equal(response.status,expected,JSON.stringify(value).slice(0,500));
  if(response.headers.has("Set-Cookie"))actor.cookie=response.headers.get("Set-Cookie").split(";")[0];
  return value;
}
async function signup(username){
  const actor={};
  const user=await api(actor,{action:"signup",username,password:"Sample!x",salt:"3".repeat(32),proof:"1".repeat(64)});
  actor.id=user.user.id;return actor;
}
const a=await signup("transfer@example.test"),b=await signup("separate@example.test");
const today="2026-12-11";
const apply=(book,revision,expected=200,actor=a)=>api(actor,{action:"workbook",revision,book,today},expected);
const first={rows:{Companies:[[2,{"Company":"Sunrise Sample","Company ID":"NEW-C1"}]],
  Contacts:[[2,{"Name":"A. Example","Company ID":"NEW-C1","Contact ID":"NEW-K1",Phone:"+0001"}]],
  Applications:[[2,{"Position":"Analyst","Company ID":"NEW-C1","Contact ID":"NEW-K1",Stage:"ST03 · Submitted","Requisition number":"00002"}],
    [3,{"Position":"VP","Company ID":"NEW-C1"}]]}};
const added=await apply(first,0);
assert.equal(added.logs.length,5);
assert.equal(added.logs.at(-1).eventCode,"EV35");
assert.equal(added.logs[0].entityCode,"ET02");
assert.equal(added.logs[2].sourceCode,"SR02");
assert.equal((await apply(first,0)).already,true);
const after=await api(a);
assert.equal(after.revision,1);
assert.equal(after.workspace.Applications[0].contactId,"2");
assert.equal(after.workspace.Applications[0].stage,"Submitted");
assert.equal(after.workspace.Applications[1].stage,"Mapped");
assert.equal(after.workspace.Applications[0].requisition,"00002");
assert.equal(after.workspace.Contacts[0].phone,"+0001");
assert.equal(db.sqlite.prepare("SELECT count(*) n FROM field_dictionary").get().n,31);
assert.equal(db.sqlite.prepare("SELECT status_code FROM applications WHERE id=3").get().status_code,"ST03");
const initialId=added.logs[2].seq+".FL03";
assert.equal(db.sqlite.prepare("SELECT to_value FROM log_rows WHERE user_id=? AND log_id=?").get(a.id,initialId).to_value,"ST03");
const invalid=[
  {Contacts:[[2,{Name:"Zero","Company ID":"404"}]]},
  {Companies:[[2,{Company:"Sunrise Sample"}]]},
  {Applications:[[2,{Position:"Analyst",Company:"Sunrise Sample"}]]},
  {Applications:[[2,{Position:"New",Company:"Sunrise Sample",Stage:"ST06"}]]},
  {Applications:[[2,{Position:"New",Company:"Sunrise Sample",Stage:"ST03 · Closed"}]]},
  {Companies:[[2,{Company:"Another company"}]],Contacts:[[2,{Name:"Unknown",Company:"Another company",Email:"invalid"}]]}
];
for(const rows of invalid)await apply({rows},1,422);
assert.equal((await api(a)).workspace.Companies.length,1);
const marker=crypto.randomUUID();
const exportToExcel=async(id,revision)=>api(a,{action:"workspaceEvent",operationId:id,revision,event:{kind:"export"}});
await exportToExcel(marker,1);
const contactOnly={rows:{Contacts:[[2,{Name:"B. Example","Company ID":"1",Email:"b@example.test"}]]}};
await apply(contactOnly,1);
const current=await api(a);
assert.equal(current.workspace.Contacts.length,2);assert.equal(current.workspace.Applications.length,2);
const edit={exportId:marker,format:"1",rows:{Applications:[[2,{"Application ID":"3",Stage:"Interview"}]]}};
await apply(edit,0,422,b);assert.equal((await api(b)).workspace.Applications.length,0);
await apply(edit,1,409);const changed=await apply(edit,2);
assert.equal(changed.logs[0].changes.stage.to,"Interview");
const conflict=structuredClone(edit);conflict.rows.Applications[0][1].Stage="Offer";
await apply(conflict,3,422);
const marker2=crypto.randomUUID();await exportToExcel(marker2,3);
const correction={exportId:marker2,format:"1",rows:{Logs:[[2,{"Log ID":String(changed.logs[0].seq),To:"Offer"}]]}};
const corrected=await apply(correction,3);
assert.equal(corrected.logs[0].eventCode,"EV03");
assert.equal(corrected.logs[0].meta.corrects,String(changed.logs[0].seq));
assert.equal((await api(a)).workspace.Applications[0].stage,"Offer");
const earlier=structuredClone(correction);earlier.rows.Logs[0][1]={"Log ID":initialId,To:"Found"};
await apply(earlier,4,422);
earlier.exportId=crypto.randomUUID();await exportToExcel(earlier.exportId,4);
const prior=await apply(earlier,4);assert.equal(prior.logs[0].meta.historical,true);
assert.equal((await api(a)).workspace.Applications[0].stage,"Offer");
await apply({undo:corrected.logs[0].meta.batch},5,422);
await apply({undo:prior.logs[0].meta.batch},5);
const upload={rows:{Companies:[[2,{Company:"To reverse"}]]}};
db.sqlite.exec("CREATE TRIGGER test_failure BEFORE INSERT ON logs BEGIN SELECT RAISE(ABORT,'rollback'); END;");
await apply(upload,6,503);
db.sqlite.exec("DROP TRIGGER test_failure");
assert.equal((await api(a)).workspace.Companies.length,1);
const fresh=await apply(upload,6);
await apply({undo:fresh.logs.at(-1).meta.batch},7);
const final=await api(a);assert.equal(final.workspace.Companies.length,1);
assert.equal(final.workspace.Applications.length,2);assert.equal(final.workspace.Contacts.length,2);
assert.equal(db.sqlite.prepare("SELECT count(*) n FROM pragma_foreign_key_check").get().n,0);
const lastMarker=crypto.randomUUID();
await exportToExcel(lastMarker,8);
await api(a,{action:"workspaceEvent",operationId:crypto.randomUUID(),revision:7,event:{kind:"export"}},409);
const managed=rows=>({rows,exportId:lastMarker,format:"1"});
const changeId=String(corrected.logs[0].seq);
await apply(managed({Logs:[[2,{"Log ID":changeId,Field:"Name",To:"Found"}]]}),8,422);
await apply(managed({Applications:[[2,{"Application ID":"3",Stage:"Interview"}]],Logs:[[2,{"Log ID":changeId,To:"Submitted"}]]}),8,422);
const closing=await apply(managed({Applications:[[2,{"Application ID":"3",Stage:"ST06",Outcome:"OC01"}]]}),8);
assert.equal(closing.logs.length,2);
const [transition]=closing.logs;
assert.equal(transition.changes.stage.to,"Closed");
assert.equal(transition.changes.outcome.to,"Offer accepted");
assert.equal(TrackerCodes.timeline(closing.logs)[0].summary,"Offer → Closed · Offer accepted");
assert.equal(db.sqlite.prepare("SELECT count(DISTINCT log_id) AS n FROM log_rows WHERE user_id=? AND event_id=?").get(a.id,transition.seq).n,2);
const actions=(await api(a)).workspace.Logs;
assert.equal(TrackerCodes.timeline(actions).find(e=>e.seq===changed.logs[0].seq).summary,"Submitted → Offer");
const rebuilt=new Map();
for(const e of actions){
  const group=TrackerCodes.groupOf(e);
  if(!group||e.meta?.historical)continue;
  const key=group+"/"+(e.applicationId||e.contactId||e.companyId);
  if(e.eventCode==="EV39"){rebuilt.delete(key);continue}
  const r=rebuilt.get(key)||{};
  for(const [k,diff] of Object.entries(e.changes))r[k]=diff.to;
  rebuilt.set(key,r);
}
const saved=(await api(a)).workspace;
assert.equal(rebuilt.size,5);
for(const name of TrackerCodes.groups)for(const r of saved[name]){
  const replay=rebuilt.get(name+"/"+r.id);
  for(const f of TrackerCodes.byGroup(name))assert.equal(TrackerCodes.value(f.key,replay[f.key]),r[f.key],f.label);
}
console.log("Passed: typed codes, links, new and updated records, isolated accounts, retries, rollback, conflicts, historical corrections and undo.");
