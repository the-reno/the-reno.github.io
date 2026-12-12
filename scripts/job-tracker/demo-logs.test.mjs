import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import vm from "node:vm";
const root=new URL("../../docs/job-tracker/app/",import.meta.url);
const sources=await Promise.all(["codes","model","journal","log-fields","wire","import-plan","tracker","account","sheets","database"].map(
  name=>readFile(new URL(name+".js",root),"utf8")));
const key="ronu.jobs.design-preview.v1.data.alex";
const now="2026-12-12T00:00:00.123Z";
function open(initial){
  const storage=new Map(initial?[[key,JSON.stringify(initial)]]:[]);
  const listeners={};
  const ctx=vm.createContext({Intl,Date,crypto,URL,URLSearchParams,TextEncoder,
    location:new URL("https://tracker.example.chatgpt.site/?view=database&sheet=logs"),
    window:{addEventListener:(name,fn)=>listeners[name]=fn},
    document:{addEventListener(){}},localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)}});
  const run=code=>vm.runInContext(code,ctx);
  sources.forEach(run);
  return {storage,run,ctx,...run("({db,M,J:TrackerJournal,C:TrackerCodes,S:TrackerSheets,I:TrackerImport})")};
}
const fresh=open(),{M,J,C,S,I}=fresh;
function replay(w){
  const initial={},rows=new Map();
  for(const e of w.logs){
    const group=C.groupOf(e);
    if(!group||e.meta?.historical)continue;
    const id=e.applicationId||e.contactId||e.companyId,ref=group+"/"+id;
    if(["EV04","EV01"].includes(C.eventCode(e))){
      assert.ok(!initial[ref],"duplicate starting event");
      initial[ref]=e.seq;
      rows.set(ref,{});
    }
    if(!rows.has(ref))continue;
    for(const [k,v] of Object.entries(e.changes||{})){
      if(e.eventCode==="EV02")assert.equal(rows.get(ref)[k]??"",v.from);
      rows.get(ref)[k]=v.to;
    }
    if(group!=="Companies")assert.ok(initial["Companies/"+rows.get(ref).companyId]<e.seq);
    if(group==="Applications"&&rows.get(ref).contactId)assert.ok(initial["Contacts/"+rows.get(ref).contactId]<e.seq);
  }
  const data=J.collections(w);
  for(const group of C.groups)for(const row of data[group]){
    const record=rows.get(group+"/"+row.id);
    assert.ok(record);
    for(const f of C.byGroup(group))assert.equal(C.value(f.key,record[f.key]),C.value(f.key,row[f.key]),f.label);
  }
}
for(const kind of ["guest","alex","jordan"]){
  const w=M.sampleWorkspace(kind);
  assert.equal(w.positions.length,w.applications.length);
  assert.equal(w.logs.filter(e=>e.eventCode==="EV01").length,w.positions.length+w.companies.length+w.contacts.length);
  assert.ok(w.logs.every(e=>e.eventCode!=="EV09"));
  assert.ok(w.logs.some(e=>e.changes.stage?.from==="Mapped"&&e.changes.stage.to==="Found"));
  assert.equal(J.prepareDemo(w,now),0);
  replay(w);
}
assert.equal(fresh.storage.has(key),false);
const dates=M.sampleWorkspace(),before=J.collections(dates);
M.updateApplication(dates,"p1",{stage:"Offer"});
assert.equal(M.application(dates,"p1").submitted,"");
const [change]=J.changes(before,J.collections(dates));
assert.deepEqual(Object.keys(change.changes),["stage"]);
assert.equal(change.changes.stage.from,"Interview");
assert.equal(change.changes.stage.to,"Offer");
M.updateApplication(dates,"p2",{stage:"Submitted"});
assert.equal(M.application(dates,"p2").submitted,M.localDay());
M.updateApplication(dates,"p2",{stage:"Interview",submitted:"2026-12-01"});
M.updateApplication(dates,"p2",{stage:"Offer"});
assert.equal(M.application(dates,"p2").submitted,"2026-12-01");
dates.applications=dates.applications.filter(a=>a.positionId!=="p6");
assert.equal(M.startApplication(dates,"p6","Interview").record.submitted,"");
const migratedSource=M.sampleWorkspace();
migratedSource.applications=migratedSource.applications.filter(a=>a.stage!=="Mapped");
migratedSource.applications.forEach(a=>delete a.outcome);
migratedSource.logs=J.legacy(migratedSource);
const marker=crypto.randomUUID();
J.addLocal(migratedSource,[{type:"Excel exported",summary:"Excel exported",changes:{},meta:{workbook:marker}}],"2026-12-11T22:59:27.655Z");
assert.equal(migratedSource.logs.length,27);
migratedSource.theme="white";migratedSource.prefs.query="Saved filter";
migratedSource.positions[0].fitNotes="Keep my notes";
const oldJson=JSON.stringify(migratedSource.logs);
const saved=open(migratedSource),w=saved.db;
assert.equal(w.logs.length,50);
assert.equal(w.logs.filter(e=>e.eventCode==="EV04").length,23);
assert.equal(w.applications.length,12);
assert.equal(w.theme,"white");assert.equal(w.prefs.query,"Saved filter");
assert.equal(w.positions[0].fitNotes,"Keep my notes");
assert.equal(JSON.stringify(w.logs.slice(0,27)),oldJson);
assert.equal(JSON.stringify(open(JSON.parse(saved.storage.get(key))).db.logs),JSON.stringify(w.logs));
replay(w);
const grid=S.fromWorkspace(w)[3],ids=grid.rows.map(r=>r[0]);
assert.equal(new Set(ids).size,ids.length);
assert.ok(grid.rows.some(r=>r[1]==="Status"&&r[3]==="Mapped"&&r[19]==="EV04"));
assert.ok(grid.rows.some(r=>r[1]==="Fit notes"&&r[3]==="Keep my notes"));
assert.ok(grid.rows.every((r,i)=>!i||grid.rows[i-1][4]>=r[4]));
assert.ok(grid.rows.every((r,i)=>r[19]!=="EV04"||grid.targets[i]===null));
const priorExport={exportId:marker,format:"1",rows:{Applications:[[2,{"Application ID":"p1",Stage:"Submitted"}]]}};
const proposed=I.plan(w,priorExport,"2026-12-12","batch");
assert.equal(proposed.issues.length,0);
assert.equal(proposed.events[0].changes.stage.from,"Interview");
const mixed=M.copy(migratedSource);
J.addLocal(mixed,[{type:"Company added",companyId:"north",changes:{name:{from:"",to:"Northbridge Bank"}}},
  {type:"Import completed",changes:{},meta:{batch:"previous"}}],now);
assert.equal(J.prepareDemo(mixed,now),22);
assert.equal(I.lastBatch(mixed.logs),"previous");
assert.equal(J.prepareDemo(mixed,now),0);
const empty=M.emptyWorkspace();assert.equal(J.prepareDemo(empty,now),0);assert.equal(empty.logs.length,0);
const browser=fresh.run("browserImport()");
const linked=browser.history.find(e=>e.changes.contactId?.to);
assert.ok(browser.imported.contacts.some(c=>c.id===linked.changes.contactId.to));
assert.equal(linked.contactId,linked.changes.contactId.to);
console.log("Passed: sample replay, 27-row migration, legacy exports, dates, preserved notes, undo, mapped roles, linked IDs and duplicate protection.");
