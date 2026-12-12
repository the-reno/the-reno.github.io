"use strict";
globalThis.TrackerImport=(()=>{
  const C=globalThis.TrackerCodes,J=globalThis.TrackerJournal,M=globalThis.TrackerModel;
  const order=["Companies","Contacts","Applications"];
  const refKeys={Applications:"applicationId",Companies:"companyId",Contacts:"contactId"};
  const dateKeys=new Set(["found","published","deadline","submitted","followUp","lastChecked"]);
  const byId=(rows,id)=>rows.find(r=>r.id===id);
  const raw=v=>v==null?"":String(v);
  const clean=v=>raw(v).trim();
  const norm=v=>M.norm(raw(v));
  const has=(row,key)=>Object.hasOwn(row,key);
  function check(ok,msg){if(!ok)throw Error(msg)}
  function decode(list,input){
    const value=clean(input);
    if(!value)return "";
    const match=C.definitions[list].find(([code,label])=>[code,label,code+" · "+label].some(x=>norm(x)===norm(value)));
    check(match,"Unknown "+(list==="statuses"?"stage":"outcome")+". Choose a value from Codes.");
    return match[1];
  }
  function typed(key,v){
    const s=clean(v);
    if(key==="stage"||key==="outcome")return decode(C.lookup(key),s);
    if(key==="archived"){
      check(["","yes","no","true","false","0","1"].includes(norm(s)),"Use Yes or No.");
      return ["true","1","yes"].includes(norm(s));
    }
    if(key==="login"){
      check(["","saved","not set up"].includes(norm(s)),"Use Saved or Not set up.");
      return norm(s)==="saved"?"Saved":"";
    }
    if(dateKeys.has(key)){
      if(/^\d{1,6}$/.test(s)&&+s>0&&+s!==60)return new Date(Date.UTC(1899,11,31)+(+s-(+s>60?1:0))*86400000).toISOString().slice(0,10);
      check(M.validDay(s),"Use a valid YYYY-MM-DD date.");
    }
    if(key==="url"||key==="resumeUrl"){const url=M.url(s);check(url.length<=3000,"The web address is too long.");return url}
    if(key==="email"&&s)check(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s),"Enter a valid email.");
    const max={area:400,title:700,location:400,salary:400,description:180000,fitNotes:8000,notes:30000,nextStep:30000,
      phone:80,email:320,requisition:150,resumeName:600,name:240}[key];
    check(!s.includes("\0")&&(!max||s.length<=max),"This value is invalid or too long.");
    return s;
  }
  function same(a,b){return raw(a).replace(/\r\n?/g,"\n")===raw(b).replace(/\r\n?/g,"\n")}
  function verifyRecord(group,r,data){
    if(group!=="Applications")check(r.name,"Enter a name.");
    if(group==="Companies"){
      check(!data.Companies.some(c=>c.id!==r.id&&norm(c.name)===norm(r.name)),"This company already exists. Use its Company ID.");
      return;
    }
    check(byId(data.Companies,r.companyId),"Choose an existing company or include it on Companies.");
    if(group==="Contacts"){
      check(r.title.length<=400,"Job title is too long.");
      const duplicate=data.Contacts.some(c=>c.id!==r.id&&c.companyId===r.companyId&&
        (r.email&&norm(c.email)===norm(r.email)||(!c.email||!r.email)&&norm(c.name)===norm(r.name)&&norm(c.title)===norm(r.title)));
      check(!duplicate,"A matching contact already exists at this company. Use its Contact ID.");
      return;
    }
    check(r.title,"Enter a position title.");
    check(r.found&&M.validDay(r.found),"Enter a valid Date found.");
    check(M.stages.includes(r.stage),"Choose a stage.");
    check((r.stage==="Closed")===Boolean(r.outcome),"Choose an outcome only for a closed position.");
    if(r.outcome)decode("outcomes",r.outcome);
    if(r.contactId)check(byId(data.Contacts,r.contactId)?.companyId===r.companyId,"Choose a contact at this company.");
    const duplicate=data.Applications.some(a=>{
      if(a.id===r.id||a.companyId!==r.companyId)return false;
      if(a.requisition&&r.requisition)return norm(a.requisition)===norm(r.requisition);
      if(a.url&&r.url)return M.linkIdentity(a.url)===M.linkIdentity(r.url);
      return norm(a.title)===norm(r.title);
    });
    check(!duplicate,"Matching position found. Check its ID, posting link or requisition number.");
  }
  function fieldLogIndex(logs){
    const index=new Map();
    for(const e of logs){
      const group=C.groupOf(e);
      const keys=Object.keys(e.changes||{});
      if(!keys.length)keys.push("");
      for(const key of keys){
        const change=e.changes?.[key]||{};
        index.set(C.logId(e,key),{e,group,key,field:C.field(group,key),id:e[refKeys[group]],change});
      }
    }
    return index;
  }
  // Reverse later edits for this field only. An older export can still contribute unrelated changes.
  function originalFields(logs,marker){
    const original=new Map();
    if(marker)for(const e of logs){
      if(e.seq<=marker.seq||e.meta?.historical||e.meta?.demoBaseline)continue;
      const group=C.groupOf(e),id=e[refKeys[group]];
      for(const [key,diff] of Object.entries(e.changes||{})){
        const ref=[group,id,key].join("/");
        if(!original.has(ref))original.set(ref,diff.from);
      }
    }
    return original;
  }
  function lastBatch(logs){
    for(let i=logs.length-1;i>=0;i--){
      const e=logs[i];
      if(e.meta?.demoBaseline)continue;
      if(e.eventCode==="EV35"&&e.meta?.batch)return e.meta.batch;
      if(C.groupOf(e)||e.eventCode==="EV38")return "";
    }
    return "";
  }
  function undo(data,logs,batch){
    check(batch&&lastBatch(logs)===batch,"This import is followed by other changes. Review the newer records first.");
    const entries=logs.filter(e=>e.meta?.batch===batch);
    const corrections=[];
    for(const e of entries.reverse()){
      const group=C.groupOf(e);
      if(!group)continue;
      const id=e[refKeys[group]],r=byId(data[group],id);
      check(r,"An imported record is missing.");
      if(e.eventCode==="EV01"){data[group]=data[group].filter(row=>row!==r);continue}
      for(const [key,d] of Object.entries(e.changes)){
        if(e.meta?.historical){
          corrections.push({...e,meta:{historical:true,corrects:C.logId(e,key)},changes:{[key]:{from:d.to,to:d.from}},summary:"Historical correction reversed"});
          continue;
        }
        check(same(r[key],d.to),"A newer value prevents this reversal.");
        r[key]=d.from;
      }
      if(e.meta?.priorUpdated!==undefined)r.updated=e.meta.priorUpdated;
    }
    return corrections;
  }
  function plan(w,book,today,batch){
    const before=J.collections(w),data=M.copy(before),logs=w.logs||[],issues=[],corrections=[],assigned=new Map();
    const marker=book.exportId&&logs.find(e=>e.meta?.workbook===book.exportId&&e.type==="Excel exported");
    const aliases=new Map(),seen=new Set(),touched=new Map();
    const lastIds=order.flatMap(group=>data[group].map(r=>Number(r.id)||0));
    let lastId=Math.max(Number(w.lastId)||0,...lastIds),skipped=0;
    const original=originalFields(logs,marker);
    let where="";
    function issue(message){if(issues.length<100)issues.push({where,message})}
    if(!book.undo&&logs.some(e=>e.meta?.batch===batch))return {already:true,issues:[],events:[],skipped:0};
    check(M.validDay(today)&&today,"Choose a valid import date.");
    if(book.exportId){
      check(marker,"This workbook belongs to another workspace or the export is unavailable. Download a fresh copy.");
      check(book.format==="1","Download the current Excel format.");
    }
    function resolve(group,key,name,companyId){
      if(key){
        const id=aliases.get(group+"/"+key)||key;
        check(byId(data[group],id),"Unknown "+C.ids[group]+" "+key+". Include its row or use an existing ID.");
        return id;
      }
      if(!name)return "";
      const matches=data[group].filter(r=>norm(r.name)===norm(name)&&(!companyId||r.companyId===companyId));
      check(matches.length===1,"Choose a unique "+C.ids[group]+" for "+name+".");
      return matches[0].id;
    }
    function remember(group,id,key,next){
      const ref=[group,id,key].join("/");
      if(assigned.has(ref))check(same(assigned.get(ref),next),"Two sheets propose different values for this field.");
      assigned.set(ref,next);
    }
    function applyRow(group,row,n){
      const ident=C.ids[group],token=clean(row[ident]),key=group+"/"+token;
      where=group+" · row "+n;
      check(!token||!seen.has(key),"Duplicate "+ident+" in this file.");
      if(token)seen.add(key);
      const old=token&&byId(before[group],token);
      if(old)check(marker,"An existing ID can only be edited in a workbook exported from this account.");
      if(!old&&token&&marker)check(/^NEW-[A-Za-z0-9_-]+$/i.test(token),"Unknown "+ident+". Use a blank ID or a new key such as NEW-1.");
      const id=old?old.id:String(++lastId);
      const r=old?{...old}:Object.fromEntries(C.byGroup(group).map(f=>[f.key,C.value(f.key,"")]));
      r.id=id;
      if(!old&&group==="Applications")Object.assign(r,{stage:"Mapped",found:today,updated:today});
      const pick=(key,label,input)=>{
        where=group+" · row "+n+" · "+label;
        const ref=[group,id,key].join("/");
        const current=C.value(key,old?.[key]),start=original.has(ref)?original.get(ref):current;
        if(old&&same(input,start))return;
        const v=typed(key,input);
        if(old&&(same(start,v)||same(current,v)))return;
        check(!old||same(current,start),"This field changed online after export. Review a fresh workbook.");
        if(!old&&!v&&(key==="stage"||key==="found"))return;
        r[key]=v;
        remember(group,id,key,v);
      };
      for(const f of C.byGroup(group)){
        if(f.key==="companyId"||f.key==="contactId"||!has(row,f.label))continue;
        pick(f.key,f.label,row[f.label]);
      }
      for(const [target,label,field] of [["Companies","Company","companyId"],["Contacts","Contact","contactId"]]){
        if(group==="Companies"||group==="Contacts"&&field==="contactId")continue;
        where=group+" · row "+n+" · "+label;
        const idCol=C.ids[target],key=clean(row[idCol]),name=clean(row[label]);
        if(!has(row,idCol)&&!has(row,label))continue;
        if(old&&has(row,idCol)&&has(row,label)){
          const originalId=original.get([group,id,field].join("/"))??old[field];
          const originalName=original.get([target,originalId,"name"].join("/"))??byId(before[target],originalId)?.name??"";
          check(same(name,originalName)||same(name,byId(data[target],aliases.get(target+"/"+key)||key)?.name),
            "This name comes from "+target+". Change the linked ID or edit the name on "+target+".");
        }
        const value=resolve(target,key,has(row,idCol)&&old?"":name,field==="contactId"?r.companyId:"");
        if(!old&&key&&name)check(norm(byId(data[target],value).name)===norm(name),"The name and ID identify different records.");
        pick(field,idCol,value);
      }
      if(group==="Applications"){
        if(old&&has(row,"Updated")&&!same(typed("found",row.Updated),old.updated)&&!logs.some(e=>!e.meta?.demoBaseline&&e.applicationId===id&&marker&&e.seq>marker.seq))
          throw Error("Updated is set by the tracker.");
        if(old&&r.stage!=="Closed"&&old.stage==="Closed"&&r.outcome===old.outcome)r.outcome="";
      }
      where=group+" · row "+n;
      if(old&&C.byGroup(group).every(f=>same(r[f.key],old[f.key]))){skipped++;return}
      verifyRecord(group,r,data);
      if(group==="Applications")r.updated=today;
      if(old)Object.assign(byId(data[group],id),r);else data[group].push(r);
      if(token)aliases.set(key,id);
      touched.set(group+"/"+id,where);
    }
    function correctLog(row,n,index){
      where="Logs · row "+n;
      const logId=clean(row["Log ID"]),entry=index.get(logId);
      check(marker&&entry&&entry.e.seq<marker.seq,"Use a Log ID from this workspace’s exported Logs sheet.");
      check(!seen.has("log/"+logId),"Duplicate Log ID.");seen.add("log/"+logId);
      const {e,group,key,field,id,change}=entry;
      const expected={Field:key?globalThis.TrackerLogFields.label(group,key):"","Event ID":e.seq,"Application ID":e.applicationId,"Company ID":e.companyId,"Contact ID":e.contactId,
        "Field code":field?.code,"Event code":C.tag(e).eventCode,"Entity code":C.tag(e).entityCode,"Source code":C.tag(e).sourceCode,
        "Source":C.labels.get(C.tag(e).sourceCode),"Time (UTC)":e.occurredAt,"Event type":e.type,
        "Details":e.summary,"Recorded (UTC)":e.recordedAt,"Correction ID":e.meta?.corrects};
      for(const [label,value] of Object.entries(expected)){
        if(has(row,label))check(same(row[label],value),label+" is read-only.");
      }
      const printable=v=>v!=null&&typeof v==="object"?JSON.stringify(v):raw(v);
      const match=(v,ref)=>same(v,printable(ref))||(["stage","outcome"].includes(key)&&same(v,C.display(C.lookup(key),ref)));
      if(has(row,"From"))check(match(row.From,change.from),"From is read-only.");
      if(!has(row,"To")||match(row.To,change.to))return;
      check(field&&e.eventCode!=="EV04"&&e.eventCode!=="EV39","Only recorded business field changes can be corrected.");
      const record=byId(data[group],id);
      check(record,"This record no longer exists.");
      const v=typed(key,row.To);
      if(same(v,change.to))return;
      if(["title","name","stage","companyId","found"].includes(key)&&!(key==="title"&&group==="Contacts"))
        check(v,"This field is required.");
      if(key==="companyId")check(byId(data.Companies,v),"Use a valid company ID.");
      if(key==="contactId"&&v)check(byId(data.Contacts,v),"Use a valid contact ID.");
      const later=logs.filter(x=>!x.meta?.demoBaseline&&x.seq>e.seq&&C.groupOf(x)===group&&x[refKeys[group]]===id&&has(x.changes||{},key));
      check(!later.some(x=>x.meta?.corrects===logId),"This entry already has a correction. Edit its correction row.");
      check(!later.some(x=>x.seq>marker.seq),"This field changed after export. Review a fresh workbook.");
      const historical=e.meta?.historical||later.some(x=>!x.meta?.historical);
      if(historical&&key==="stage"&&v==="Closed"&&change.to!=="Closed")check(e.changes.outcome?.to,"This step has no closing outcome.");
      if(!historical){
        remember(group,id,key,v);
        record[key]=v;
        if(group==="Applications"){
          record.updated=today;
          if(key==="stage"&&v!=="Closed")record.outcome="";
        }
        touched.set(group+"/"+id,where);
      }
      corrections.push({group,id,key,ref:logId,e,from:change.to,to:v,historical:!!historical});
    }
    let extra=[];
    if(book.undo)extra=undo(data,logs,book.undo);
    else{
      for(const group of order){
        for(const [n,row] of book.rows[group]||[]){
          try{applyRow(group,row,n)}catch(e){issue(e.message)}
        }
      }
      const index=fieldLogIndex(logs);
      for(const [n,row] of book.rows.Logs||[]){
        try{correctLog(row,n,index)}catch(e){issue(e.message)}
      }
    }
    for(const group of order)for(const row of data[group]){
      const place=touched.get(group+"/"+row.id);
      if(place){
        where=place;try{verifyRecord(group,row,data)}catch(e){if(!issues.some(x=>x.where===where&&x.message===e.message))issue(e.message)}
      }
      if(group==="Applications"&&row.contactId&&byId(data.Contacts,row.contactId)?.companyId!==row.companyId){
        where="Applications · "+row.title;
        issue("The linked contact must belong to the same company.");
      }
    }
    check(data.Companies.length<=500&&data.Contacts.length<=2500&&data.Applications.length<=1500,"Tracker limit reached. Check the number of records in your file.");
    check(!data.Companies.some(c=>data.Contacts.filter(p=>p.companyId===c.id).length>500),"A single company can have up to 500 contacts.");
    const events=J.changes(before,data);
    for(const c of corrections){
      const {group,id,key,ref,e,from,to,historical}=c;
      const current=events.find(x=>C.groupOf(x)===group&&x[refKeys[group]]===id&&has(x.changes,key));
      if(!historical&&current){
        delete current.changes[key];
        if(!Object.keys(current.changes).length)events.splice(events.indexOf(current),1);
      }
      extra.push({eventCode:"EV03",type:"Log corrected",applicationId:e.applicationId,companyId:e.companyId,contactId:e.contactId,
        occurredAt:e.occurredAt,step:e.step,summary:C.field(group,key).label+" corrected",changes:{[key]:{from,to}},
        meta:{corrects:ref,historical}});
    }
    events.push(...extra);
    for(const e of events){
      const prior=e.applicationId&&byId(before.Applications,e.applicationId);
      e.sourceCode="SR02";e.meta={...e.meta,batch};
      if(prior)e.meta.priorUpdated=prior.updated;
    }
    if(events.length)events.push({type:book.undo?"Import reversed":"Import completed",sourceCode:"SR02",
      summary:book.undo?"Excel import reversed":"Excel import completed",meta:{batch,undo:book.undo||""},changes:{},step:false});
    return {data,lastId,issues,events:events.map(C.tag),skipped};
  }
  async function fingerprint(book){
    const bytes=new TextEncoder().encode(JSON.stringify(book));
    return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),x=>x.toString(16).padStart(2,"0")).join("");
  }
  return {plan,lastBatch,fingerprint,fieldLogIndex,typed};
})();
