"use strict";
globalThis.TrackerJournal=(()=>{
  const manualTypes=["Email sent","Email received","Call","Referral","Recruiter conversation","Meeting","Interview scheduled","Interview rescheduled","Interview completed","Interview canceled","Assessment","Offer discussion","Follow-up","Note","Other event"];
  const fields={
    Applications:["title","companyId","stage","area","location","salary","found","published","deadline","url","requisition","description","fitNotes","archived","contactId","nextStep","followUp","submitted","outcome","resumeName","resumeUrl"],
    Companies:["name","url","login","notes","lastChecked"],
    Contacts:["name","companyId","title","email","phone"]
  };
  const labels={companyId:"Company",contactId:"Contact",stage:"Status",lastChecked:"Last checked",login:"Portal login status",found:"Date found",fitNotes:"Fit notes",nextStep:"Next step",followUp:"Follow-up",resumeName:"Résumé file",resumeUrl:"Résumé link",url:"Link",submitted:"Date submitted"};
  const label=k=>labels[k]||k[0].toUpperCase()+k.slice(1);
  const singular={Applications:"Application",Companies:"Company",Contacts:"Contact"};
  function collections(w){
    const app=new Map(w.applications.map(a=>[a.positionId,a]));
    return {Companies:w.companies,Contacts:w.contacts,Applications:w.positions.map(p=>{
      const a=app.get(p.id);
      return {...p,...(a||{}),id:p.id,stage:a?.stage||"Mapped",updated:a?.updated||p.found||""};
    })};
  }
  function event(type,summary,group,record,step=false,changes={}){
    return {type,summary,step,changes,applicationId:group==="Applications"?String(record.id):"",
      companyId:String(group==="Companies"?record.id:record.companyId||""),contactId:String(group==="Contacts"?record.id:record.contactId||"")};
  }
  function initialOrRemovedFields(group,record,removed=false){
    const diff={};
    for(const key of fields[group]){
      const value=record[key];
      if(value!=null&&value!==""||key==="archived")diff[key]=removed?{from:value??false,to:""}:{from:"",to:value??false};
    }
    return diff;
  }
  function changes(before,after,action={}){
    const events=[];
    for(const group of ["Companies","Contacts","Applications"]){
      const previous=new Map(before[group].map(r=>[String(r.id),r]));
      for(const r of after[group]){
        const id=String(r.id),old=previous.get(id);
        previous.delete(id);
        const name=r.title&&group==="Applications"?r.title:r.name;
        if(!old){
          const summary=singular[group]+" added: "+name+(group==="Applications"?" ("+r.stage+")":"");
          events.push(event(singular[group]+" added",summary,group,r,group==="Applications",initialOrRemovedFields(group,r)));
          continue;
        }
        const diff={};
        for(const key of fields[group]){
          const from=old[key]??"",to=r[key]??"";
          if(from!==to)diff[key]={from,to};
        }
        const keys=Object.keys(diff);
        const checking=group==="Companies"&&action.kind==="check"&&String(action.id)===id;
        if(!keys.length&&!checking)continue;
        let type=singular[group]+" edited",summary=keys.map(label).join(", ")+" updated",step=false;
        if(diff.stage){type="Status changed";summary=diff.stage.from+" → "+diff.stage.to;step=true;}
        else if(diff.archived){type=r.archived?"Application archived":"Application restored";summary=type;}
        else if(checking){type="Careers page checked";summary=type;}
        else if(diff.nextStep&&action.kind==="complete"&&String(action.id)===id){type="Next step completed";summary="Completed: "+diff.nextStep.from;step=true;}
        else if(diff.nextStep||diff.followUp){type=diff.nextStep?"Next step updated":"Follow-up updated";step=true;}
        else if(diff.submitted||diff.outcome){type=diff.outcome?"Outcome updated":"Submission date updated";step=true;}
        else if(diff.contactId||diff.companyId){type="Link changed";}
        events.push(event(type,summary,group,r,step,diff));
      }
      for(const r of previous.values())events.push(event(singular[group]+" removed",singular[group]+" removed: "+(r.name||r.title),group,r,false,initialOrRemovedFields(group,r,true)));
    }
    if(action.kind==="manual"){
      const group=action.group||"Applications";
      const r=group==="Workspace"?{}:after[group]?.find(p=>String(p.id)===String(action.id));
      if(!r||!manualTypes.includes(action.type))throw Error("Choose a record and event type.");
      events.push({...event(action.type,action.note||action.type,group,r,group==="Applications"),occurredAt:action.occurredAt});
    }else if(action.kind==="import"||action.kind==="export"||action.kind==="backup"){
      const type={import:"Browser records imported",export:"Excel exported",backup:"Workspace downloaded"}[action.kind];
      events.push({type,summary:type,step:false,changes:{},meta:action.workbook?{workbook:action.workbook}:{}});
    }
    return events;
  }
  function legacyType(text){
    return /stage|application started|submitted|interview|offer|completed|withdrawn|selected|found|mapped/i.test(text);
  }
  function legacy(w){
    let seq=0;
    const events=[];
    for(const a of w.applications){
      const p=w.positions.find(p=>p.id===a.positionId);
      for(const h of a.history||[])events.push({seq:++seq,type:"Earlier history",summary:h.text,occurredAt:h.at,recordedAt:"",step:legacyType(h.text),applicationId:a.positionId,companyId:p?.companyId||"",contactId:"",changes:{}});
    }
    return events;
  }
  function addLocal(w,events,now=new Date().toISOString()){
    let seq=(w.logs||[]).reduce((n,e)=>Math.max(n,e.seq||0),0);
    w.logs=(w.logs||[]).concat(events.map(e=>({...globalThis.TrackerCodes.tag(e),seq:++seq,occurredAt:e.occurredAt||now,recordedAt:now})));
  }
  // Only the built-in fixture has a known progression. Never infer someone’s past stages from notes.
  function sampleLogs(w){
    const data=collections(w),events=[];
    const firstDay=data.Applications.map(a=>a.found).sort()[0]||"";
    for(const group of ["Companies","Contacts"]){
      for(const r of data[group]){
        const name=singular[group]+" added";
        events.push({...event(name,name+": "+r.name,group,r,false,initialOrRemovedFields(group,r)),occurredAt:firstDay});
      }
    }
    const one=r=>({Companies:[],Contacts:[],Applications:r?[r]:[]});
    for(const r of data.Applications){
      let previous;
      const stages=r.stage==="Mapped"?["Mapped"]:r.stage==="Found"?["Mapped","Found"]:["Mapped","Found",r.stage];
      for(const stage of stages){
        const current=stage===r.stage?r:{...r,stage,contactId:"",nextStep:"",followUp:"",outcome:"",submitted:""};
        const [change]=changes(one(previous),one(current));
        events.push({...change,occurredAt:stage===r.stage?r.updated:r.found});
        previous=current;
      }
    }
    // A stable sort keeps dependencies and same-day actions in their original order.
    return events.sort((a,b)=>a.occurredAt.localeCompare(b.occurredAt)).map((e,i)=>({
      ...globalThis.TrackerCodes.tag(e),seq:i+1,recordedAt:""
    }));
  }
  function prepareDemo(w,now){
    const C=globalThis.TrackerCodes;
    const active=new Set(w.applications.map(a=>a.positionId));
    for(const p of w.positions)if(!active.has(p.id))
      w.applications.push({id:"app-"+p.id,positionId:p.id,stage:"Mapped",updated:p.found||"",history:[]});
    if(!Array.isArray(w.logs))w.logs=legacy(w);
    const covered=new Set();
    for(const e of w.logs){
      const code=C.eventCode(e);
      if(code!=="EV01"&&code!=="EV04"&&code!=="EV39")continue;
      const key=C.groupOf(e)+"/"+(e.applicationId||e.contactId||e.companyId);
      if(code==="EV39")covered.delete(key);
      else if(e.applicationId?e.changes?.title&&e.changes.companyId&&e.changes.stage:
        e.changes?.name&&(!e.contactId||e.changes.companyId))covered.add(key);
    }
    const data=collections(w),missing=[];
    for(const group of ["Companies","Contacts","Applications"]){
      for(const r of data[group]){
        if(covered.has(group+"/"+r.id))continue;
        const name=group==="Applications"?r.title:r.name;
        const entry=event("Starting snapshot","Starting snapshot · "+name,group,r,false,initialOrRemovedFields(group,r));
        missing.push({...entry,eventCode:"EV04",sourceCode:"SR04",meta:{demoBaseline:true}});
      }
    }
    if(missing.length)addLocal(w,missing,now);
    return missing.length;
  }
  return {manualTypes,fields,label,collections,changes,legacy,legacyType,addLocal,sampleLogs,prepareDemo};
})();
