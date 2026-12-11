import "../app/codes.js";
import "../app/model.js";
import "../app/journal.js";
import "../app/log-fields.js";
import "../app/wire.js";
import "../app/import-plan.js";
import {logFromRow,appendLogs} from "./journal.js";
// Translate the existing tracker format at the API boundary. Only these fields reach D1.
export class Problem extends Error {
  constructor(status,message){super(message);this.status=status}
}
const check=(ok,message='Check the tracker data and try again.')=>{if(!ok)throw new Problem(422,message)};
const id=v=>{check(Number.isSafeInteger(v)&&v>0&&v<2**42);return v};
function str(v,max=400,required=false){
  if(v==null)v='';
  check(typeof v==='string'&&!v.includes('\0')&&v.length<=max&&(!required||v.trim()),
    'A field is missing or too long. Check the position, company and contact details.');
  return v;
}
function date(v){
  const d=str(v,10);
  check(!d||(/^\d{4}-\d{2}-\d{2}$/.test(d)&&!isNaN(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d),'Enter a valid date.');
  return d;
}
function url(v){
  if(!v)return '';
  v=str(v,3000);
  let u;try{u=new URL(v)}catch{}
  check(u&&['https:','http:'].includes(u.protocol)&&!u.username&&!u.password,'Check the links. Only web addresses are supported.');
  return v;
}
function list(v,max){
  check(Array.isArray(v)&&v.length<=max,'This tracker is too large to save in a single update.');
  return v;
}
const statuses=globalThis.TrackerModel.stages;
function normalize(s) {
  check(s && s.records && typeof s.records==='object');
  const rows={companies:[],contacts:[],positions:[],applications:[],activities:[],position_details:[]};
  const co=new Set(),people=new Map(),jobs=new Map(),applied=new Map();
  let last=0;
  for(const x of list(s.companies,500)){
    check(x&&!co.has(id(x.id)));co.add(x.id);last=Math.max(last,x.id);
    rows.companies.push([x.id,str(x.name,240,true),url(x.url),str(x.login,40),str(x.notes,30000),str(x.last_checked,60),rows.companies.length]);
    for(const p of list(x.contacts,500)){
      check(p&&!people.has(id(p.id)));people.set(p.id,x.id);last=Math.max(last,p.id);
      rows.contacts.push([p.id,x.id,str(p.name,240,true),str(p.position),str(p.phone,80),str(p.email,320),rows.contacts.length]);
    }
  }
  for(const a of list(s.applications,1500)){
    check(Array.isArray(a)&&!applied.has(id(a[14]))&&statuses.includes(a[7]));
    applied.set(a[14],a);
  }
  for(const p of list(s.positions,1500)){
    check(Array.isArray(p)&&p.length===9&&co.has(id(p[0]))&&!jobs.has(id(p[8])));
    const key=p[8],r=s.records[key],a=applied.get(key);
    check(r&&r.id===key);last=Math.max(last,key);jobs.set(key,p);
    if(s.detailsVersion===1&&(r.requisition||r.fitNotes))rows.position_details.push([key,str(r.requisition,150),str(r.fitNotes,8000)]);
    rows.positions.push([key,p[0],str(p[1]),str(p[2],700,true),str(p[3]),str(p[4]),date(p[5]),url(p[7]),
      str(r.description,180000),date(a?a[5]:r.published),date(a?a[6]:r.deadline),r.archived?1:0,s.positions.length-rows.positions.length]);
  }
  for(const [key,a] of applied){
    const p=jobs.get(key),r=s.records[key];
    check(p&&r&&(!r.contact||people.get(id(r.contact))===p[0]),'Select a contact at this company.');
    rows.applications.push([key,p[0],str(a[0],240,true),a[7],date(a[8]),str(a[11],600),url(a[12]),str(a[13],30000),
        date(r.due),date(r.submitted),str(r.outcome,120),r.contact||null,applied.size-rows.applications.length]);
    const logs=list(r.history,1500);
    logs.forEach((h,i)=>{check(Array.isArray(h));rows.activities.push([key,logs.length-i,date(h[0]),str(h[1],32000,true)])});
  }
  check(rows.contacts.length<=2500&&rows.activities.length<=12000);
  return {rows,last:Math.max(last,s.lastId?id(s.lastId):0)};
}
function inflate(account, companies, contacts, positions, applications, activities, details){
  const state={companies:[],positions:[],applications:[],records:{},lastId:account.last_id};
  const co=new Map(),pos=new Map();
  for(const c of companies){
    const x={id:c.id,name:c.name,url:c.careers_url,login:c.login_status,notes:c.notes,last_checked:c.last_checked,contacts:[],count:0};
    co.set(c.id,x);state.companies.push(x);
  }
  for(const p of contacts)co.get(p.company_id).contacts.push({id:p.id,name:p.name,position:p.position,phone:p.phone,email:p.email});
  for(const p of positions){
    const x=[p.company_id,p.area,p.title,p.location,p.salary,p.found,null,p.posting_url,p.id];
    pos.set(p.id,x);state.positions.push(x);if(!p.archived)co.get(p.company_id).count++;
    state.records[p.id]={id:p.id,description:p.description,contact:'',published:p.published,deadline:p.deadline,due:'',submitted:'',outcome:'',archived:!!p.archived,history:[]};
  }
  for(const a of applications){
    const key=a.position_id,p=pos.get(key),r=state.records[key];
    p[6]=a.status;
    Object.assign(r,{contact:a.contact_id||'',due:a.follow_up,submitted:a.submitted,outcome:a.outcome});
    state.applications.push([a.company_label,p[1],p[2],p[3],p[5],r.published,r.deadline,a.status,a.status_date,p[4],p[7],a.resume_name,a.resume_url,a.next_step,key]);
  }
  for(const h of activities)state.records[h.position_id].history.push([h.event_date,h.details]);
  for(const p of details){const r=state.records[p.position_id];if(p.requisition)r.requisition=p.requisition;if(p.fit_notes)r.fitNotes=p.fit_notes}
  return state;
}

const companyCols="id name careers_url login_status notes last_checked ordinal";
const contactCols="id company_id name position phone email ordinal";
const appCols="id company_id title area location salary found published deadline posting_url requisition description fit_notes archived status status_date contact_id next_step follow_up submitted outcome resume_name resume_url ordinal app_ordinal status_code outcome_code";
const layout=[["companies",companyCols],["contacts",contactCols],["applications",appCols]];
const mapRows=(names,rows)=>rows.map(row=>Object.fromEntries(names.split(" ").map((key,i)=>[key,row[i]])));
function unified(input){
  const raw=normalize(input),r=raw.rows;
  const app=new Map(r.applications.map(a=>[a[0],a])),details=new Map(r.position_details.map(d=>[d[0],d]));
  const apps=r.positions.map(p=>{
    const a=app.get(p[0]),d=details.get(p[0]);
    return [p[0],p[1],p[3],p[2],p[4],p[5],p[6],p[9],p[10],p[7],d?.[1]||"",p[8],d?.[2]||"",p[11],
      a?.[3]||"Mapped",a?.[4]||p[6],a?.[11]||null,a?.[7]||"",a?.[8]||"",a?.[9]||"",a?.[10]||"",a?.[5]||"",a?.[6]||"",p[12],a?.[12]??p[12],
      globalThis.TrackerCodes.codeFor("statuses",a?.[3]||"Mapped"),globalThis.TrackerCodes.codeFor("outcomes",a?.[10])||null];
  });
  return {rows:{companies:r.companies,contacts:r.contacts,applications:apps},rawHistory:r.activities,last:raw.last};
}
function asRecords(c,k,a){
  return {
    Companies:c.map(r=>({id:String(r.id),name:r.name,url:r.careers_url,login:r.login_status,notes:r.notes,lastChecked:r.last_checked})),
    Contacts:k.map(r=>({id:String(r.id),companyId:String(r.company_id),name:r.name,title:r.position,phone:r.phone,email:r.email})),
    Applications:a.map(r=>({id:String(r.id),companyId:String(r.company_id),title:r.title,area:r.area,location:r.location,salary:r.salary,
      found:r.found,published:r.published,deadline:r.deadline,url:r.posting_url,requisition:r.requisition,description:r.description,fitNotes:r.fit_notes,
      archived:!!r.archived,stage:globalThis.TrackerCodes.labels.get(r.status_code)||r.status,updated:r.status_date,contactId:r.contact_id?String(r.contact_id):"",nextStep:r.next_step,
      followUp:r.follow_up,submitted:r.submitted,outcome:globalThis.TrackerCodes.labels.get(r.outcome_code)||r.outcome,resumeName:r.resume_name,resumeUrl:r.resume_url}))
  };
}
const recordQueries=(db,uid)=>layout.map(([t])=>db.prepare(`SELECT * FROM ${t} WHERE user_id=? ORDER BY ${t==="applications"?"ordinal DESC":"ordinal"}`).bind(uid));
function legacyState(a,c,k,apps,logs){
  const firms=new Map(c.map(x=>[x.id,x.name]));
  const active=apps.filter(r=>r.status!=="Mapped").sort((x,y)=>y.app_ordinal-x.app_ordinal).map(r=>({...r,position_id:r.id,company_label:firms.get(r.company_id)}));
  const history=logs.filter(l=>l.legacy_order!=null).sort((x,y)=>y.legacy_order-x.legacy_order).map(h=>({position_id:Number(h.application_id),event_date:h.occurred_at,details:h.summary}));
  return inflate(a,c,k,apps,active,history,apps.map(p=>({...p,position_id:p.id})));
}
async function loadAccount(db,session,format=3){
  const uid=session.user_id;
  const [head,prefs,tables,c,k,a,l]=await db.batch([
    db.prepare("SELECT username,revision,last_id FROM accounts WHERE id=?").bind(uid),
    db.prepare("SELECT theme FROM account_preferences WHERE user_id=?").bind(uid),
    db.prepare("SELECT view,settings FROM account_table_preferences WHERE user_id=?").bind(uid),
    ...recordQueries(db,uid),
    db.prepare("SELECT * FROM logs WHERE user_id=?"+(format===4?"":" AND legacy_order IS NOT NULL")+" ORDER BY seq").bind(uid)]);
  const account=head.results[0];if(!account)throw new Problem(401,"Sign in again.");
  const result={user:{id:uid,username:account.username},revision:account.revision,preferences:{theme:prefs.results[0]?.theme||"dark",tables:Object.fromEntries(tables.results.map(row=>[row.view,JSON.parse(row.settings)]))}};
  if(format===4){
    result.workspace={...asRecords(c.results,k.results,a.results),Logs:l.results.map(logFromRow),lastId:account.last_id};
  }else result.state=legacyState(account,c.results,k.results,a.results,l.results);
  return result;
}
function command(input){
  if(!input)return {};
  check(typeof input==="object");
  const kind=input.kind;
  check(["manual","check","complete","import","export","backup"].includes(kind),"Unknown tracker action.");
  if(kind==="import")return {kind,history:input.history};
  if(["export","backup"].includes(kind))return {kind};
  const group=input.group||"Applications";check(["Applications","Companies","Contacts","Workspace"].includes(group));
  const record=kind==="manual"&&group==="Workspace"?"":String(id(Number(input.id)));
  if(kind!=="manual")return {kind,id:record};
  check(globalThis.TrackerJournal.manualTypes.includes(input.type),"Choose an event type.");
  const occurredAt=str(input.occurredAt,30,true);
  check(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(occurredAt)&&Number.isFinite(Date.parse(occurredAt))&&new Date(occurredAt).toISOString()===occurredAt,"Choose a valid event time.");
  const note=str(input.note,4000);
  check(input.type!=="Other event"||note.trim(),"Describe the event.");
  return {kind,group,id:record,type:input.type,note,occurredAt};
}
function importHistory(action,oldRecords,newRecords){
  check(!oldRecords.Companies.length&&!oldRecords.Contacts.length&&!oldRecords.Applications.length,"Import requires an empty tracker.");
  const ids=Object.fromEntries(Object.entries(newRecords).map(([k,a])=>[k,new Set(a.map(r=>r.id))]));
  const events=[];
  for(const e of list(action.history||[],12000)){
    check(e&&typeof e==="object");
    const occurredAt=str(e.occurredAt,30,true);
    if(occurredAt.length===10)date(occurredAt);else check(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(occurredAt)&&Number.isFinite(Date.parse(occurredAt)));
    const relation=(key,group)=>{const id=str(e[key],32);check(!id||ids[group].has(id));return id;};
    const details=e.changes||{};check(typeof details==="object"&&!Array.isArray(details));
    const safe={};
    for(const [key,v] of Object.entries(details)){
      check(key.length<=60&&v&&typeof v==="object"&&Object.hasOwn(v,"from")&&Object.hasOwn(v,"to"));
      safe[key]={from:v.from,to:v.to};
    }
    events.push({type:"Imported · "+str(e.type,100,true),summary:str(e.summary,32000,true),occurredAt,changes:safe,step:e.step===true,
      applicationId:relation("applicationId","Applications"),companyId:relation("companyId","Companies"),contactId:relation("contactId","Contacts")});
  }
  return events;
}

async function receipt(db,uid,op){
  const r=await db.prepare("SELECT * FROM tracker_operations WHERE user_id=? AND id=?").bind(uid,op).first();
  if(!r)return null;
  const logs=(await db.prepare("SELECT * FROM logs WHERE user_id=? AND seq>? AND seq<=? ORDER BY seq").bind(uid,r.first_seq,r.last_seq).all()).results;
  return {revision:r.revision,logs:logs.map(logFromRow)};
}
function statements(db,uid,marker,table,names,keys,rows){
  const cols=names.split(' '), pk=cols.slice(0,keys),others=cols.slice(keys);
  const values=cols.map((_,i)=>`json_extract(j.value,'$[${i}]')`);
  const update=others.map(k=>k+'=excluded.'+k).join(',');
  const changed=others.map(k=>table+'.'+k+' IS NOT excluded.'+k).join(' OR ');
  const owns='EXISTS(SELECT 1 FROM accounts WHERE id=? AND write_marker=?)';
  const ins=`INSERT INTO ${table} (user_id,${cols.join(',')})
    SELECT ?,${values.join(',')} FROM json_each(?) AS j WHERE ${owns}
    ON CONFLICT(user_id,${pk.join(',')}) DO UPDATE SET ${update} WHERE ${changed}`;
  const del=`DELETE FROM ${table} WHERE user_id=? AND ${owns} AND (${pk.join(',')}) NOT IN
    (SELECT ${values.slice(0,keys).join(',')} FROM json_each(?) AS j)`;
  return [db.prepare(ins).bind(uid,JSON.stringify(rows),uid,marker),
    db.prepare(del).bind(uid,uid,marker,JSON.stringify(rows.map(row=>row.slice(0,keys))))];
}
async function importWorkbook(db,session,body,now){
  const uid=session?.user_id;
  if(!uid||body.userId!==uid)throw new Problem(401,"Sign in to your tracker again.");
  const book=body.book;
  check(book&&typeof book==="object"&&(book.undo||book.rows),"Choose an Excel workbook.");
  const batch=await globalThis.TrackerImport.fingerprint(book);
  const op="excel-"+batch;
  if(await receipt(db,uid,op))return {already:true};
  const current=await loadAccount(db,session,4);
  if(current.revision!==body.revision)throw new Problem(409,"Your tracker changed. Reload it and review the import again.");
  const w=globalThis.TrackerWire.readWorkspace(current.workspace);
  let plan;
  try{plan=globalThis.TrackerImport.plan(w,book,body.today,batch)}
  catch(e){throw new Problem(422,e.message)}
  if(plan.already)return {already:true};
  check(!plan.issues.length,plan.issues[0]?.message);
  check(plan.events.length,"This workbook has no changes.");
  const copy=globalThis.TrackerWire.readWorkspace({...plan.data,lastId:plan.lastId});
  const state=globalThis.TrackerWire.write(copy);
  check(new TextEncoder().encode(JSON.stringify(state)).length<1490000,"The resulting tracker exceeds the save limit. Shorten long descriptions.");
  // Preview and commit both run the same rules, with the revision check repeated inside the write batch.
  return saveAccount(db,session,{userId:uid,operationId:op,revision:body.revision,format:4,state},now,plan.events);
}

async function saveAccount(db,session,body,now,workbookEvents=null){
  const uid=session.user_id;
  if(body.userId!==uid)throw new Problem(401,"The account changed. Reload to sign in again.");
  check(Number.isSafeInteger(body.revision)&&body.revision>=0);
  const op=body.operationId||crypto.randomUUID();
  check(typeof op==="string"&&/^[a-zA-Z0-9-]{8,80}$/.test(op));
  const already=await receipt(db,uid,op);if(already)return already;
  const current=await db.batch([db.prepare("SELECT revision FROM accounts WHERE id=?").bind(uid),...recordQueries(db,uid)]);
  if(current[0].results[0]?.revision!==body.revision){
    const done=await receipt(db,uid,op);if(done)return done;
    throw new Problem(409,"A newer copy was saved elsewhere. Download your unsaved changes before reloading.");
  }
  const {rows,rawHistory,last}=unified(body.state);
  if(body.state.detailsVersion!==1){
    const old=new Map(current[3].results.map(a=>[a.id,a]));
    for(const a of rows.applications){const p=old.get(a[0]);if(p){a[10]=p.requisition;a[12]=p.fit_notes;}}
  }
  if(body.format!==4){
    const previous=new Map(current[3].results.map(row=>[row.id,row]));
    for(const row of rows.applications){const old=previous.get(row[0]);if(row[14]==="Mapped"&&old?.status==="Mapped"){
      for(let i=15;i<=22;i++)row[i]=old[appCols.split(" ")[i]];
    }}
  }
  const oldRecords=asRecords(...current.slice(1).map(s=>s.results));
  const newRecords=asRecords(...layout.map(([t,cols])=>mapRows(cols,rows[t])));
  const action=command(body.event);
  if(action.kind==="manual"&&action.group!=="Workspace"&&!newRecords[action.group].some(a=>a.id===action.id))throw new Problem(422,"Choose an application.");
  const events=workbookEvents||globalThis.TrackerJournal.changes(oldRecords,newRecords,action);
  if(action.kind==="import")events.unshift(...importHistory(action,oldRecords,newRecords));
  if(body.format!==4&&rawHistory.length){
    const known=(await db.prepare("SELECT application_id,legacy_order,summary,occurred_at FROM logs WHERE user_id=? AND legacy_order IS NOT NULL").bind(uid).all()).results;
    const seen=new Set(known.map(h=>JSON.stringify([Number(h.application_id),h.legacy_order,h.occurred_at,h.summary])));
    const jobs=new Map(newRecords.Applications.map(p=>[p.id,p]));
    for(const h of rawHistory.slice().sort((a,b)=>a[1]-b[1])){
      if(seen.has(JSON.stringify(h)))continue;
      events.push({type:"Earlier history",summary:h[3],step:globalThis.TrackerJournal.legacyType(h[3]),applicationId:String(h[0]),companyId:jobs.get(String(h[0])).companyId,legacyOrder:h[1],occurredAt:h[2]});
    }
  }
  const marker=crypto.randomUUID(),guard="EXISTS(SELECT 1 FROM accounts WHERE id=? AND write_marker=?)";
  const lock=db.prepare(`UPDATE accounts SET revision=revision+1,write_marker=?,last_id=?,updated_at=? WHERE id=? AND revision=? AND EXISTS
    (SELECT 1 FROM sessions WHERE token_hash=? AND user_id=? AND expires_at>?) RETURNING revision`).bind(marker,last,now,uid,body.revision,session.token_hash,uid,now);
  const pairs=layout.map(([table,cols])=>statements(db,uid,marker,table,cols,1,rows[table]));
  const insertLog=appendLogs(db,uid,events,new Date().toISOString(),guard,[uid,marker]);
  const recordReceipt=db.prepare(`INSERT INTO tracker_operations(user_id,id,revision,first_seq,last_seq)
    SELECT ?,?,revision,coalesce((SELECT max(seq) FROM logs WHERE user_id=?),0)-?,coalesce((SELECT max(seq) FROM logs WHERE user_id=?),0)
    FROM accounts WHERE id=? AND write_marker=?`).bind(uid,op,uid,events.length,uid,uid,marker);
  const result=await db.batch([lock,...pairs.map(p=>p[0]),...pairs.reverse().map(p=>p[1]),insertLog,recordReceipt]);
  if(!result[0].results.length){
    const done=await receipt(db,uid,op);if(done)return done;
    throw new Problem(409,"A newer copy was saved elsewhere. Download your unsaved changes before reloading.");
  }
  return {revision:result[0].results[0].revision,logs:result.at(-2).results.map(logFromRow)};
}

async function workspaceEvent(db,session,body,now){
  if(!session||body.userId!==session.user_id)throw new Problem(401,"Sign in again.");
  const kind=body.event?.kind,op=body.operationId,uid=session.user_id;
  check(["export","backup"].includes(kind)&&typeof op==="string"&&/^[a-zA-Z0-9-]{8,80}$/.test(op));
  let guard="EXISTS(SELECT 1 FROM sessions WHERE user_id=? AND token_hash=? AND expires_at>?) AND NOT EXISTS(SELECT 1 FROM tracker_operations WHERE user_id=? AND id=?)";
  const args=[uid,session.token_hash,now,uid,op],type=kind==="export"?"Excel exported":"Workspace downloaded";
  if(kind==="export"&&body.revision!=null){
    check(Number.isSafeInteger(body.revision));
    guard+=" AND EXISTS(SELECT 1 FROM accounts WHERE id=? AND revision=?)";
    args.push(uid,body.revision);
  }
  const meta=kind==="export"?{workbook:op,revision:body.revision}:{};
  const save=appendLogs(db,uid,[{type,summary:type,meta}],new Date().toISOString(),guard,args);
  const mark=db.prepare(`INSERT OR IGNORE INTO tracker_operations(user_id,id,revision,first_seq,last_seq)
    SELECT ?,?,revision,(SELECT max(seq)-1 FROM logs WHERE user_id=?),(SELECT max(seq) FROM logs WHERE user_id=?)
    FROM accounts WHERE id=? AND ${guard}`).bind(uid,op,uid,uid,uid,...args);
  await db.batch([save,mark]);
  const stored=await receipt(db,uid,op);
  if(!stored&&kind==="export"&&body.revision!=null)throw new Problem(409,"Reload before exporting the latest records.");
  if(!stored)throw new Problem(401,"Sign in again.");
  return {logs:stored.logs};
}

export {loadAccount,saveAccount,workspaceEvent,importWorkbook};
