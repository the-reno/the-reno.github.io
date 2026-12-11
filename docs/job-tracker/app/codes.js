"use strict";
globalThis.TrackerCodes=(()=>{
  const groups=["Applications","Companies","Contacts"];
  const ids={Applications:"Application ID",Companies:"Company ID",Contacts:"Contact ID"};
  const definitions={
    statuses:[
      ["ST01","Mapped"],
      ["ST02","Found"],
      ["ST07","Resume Tailored"],
      ["ST08","Application Prepared"],
      ["ST09","Ready to Submit"],
      ["ST03","Submitted"],
      ["ST04","Interview"],
      ["ST05","Offer"],
      ["ST06","Closed"]
    ],
    outcomes:[
      ["OC01","Offer accepted"],
      ["OC02","Offer declined"],
      ["OC03","Not selected"],
      ["OC04","Withdrawn"],
      ["OC05","Position filled"],
      ["OC06","Did not apply"],
      ["OC07","Other"]
    ],
    entity_types:[
      ["ET01","Application"],
      ["ET02","Company"],
      ["ET03","Contact"],
      ["ET04","Workspace"],
      ["ET05","Account"]
    ],
    sources:[
      ["SR01","Website form or inline edit"],
      ["SR02","Excel upload"],
      ["SR03","System action"],
      ["SR04","Migration of existing records"],
      ["SR05","Browser demo import"]
    ],
    event_types:[
      ["EV01","Create record"],
      ["EV02","Change fields"],
      ["EV03","Correct a log"],
      ["EV04","Starting snapshot"],
      ["EV05","Archive application"],
      ["EV06","Restore application"],
      ["EV07","Complete next step"],
      ["EV08","Check careers page"],
      ["EV09","Earlier history"],
      ["EV10","Email sent"],
      ["EV18","Interview completed"],
      ["EV11","Email received"],
      ["EV19","Interview canceled"],
      ["EV12","Call"],
      ["EV20","Assessment"],
      ["EV13","Referral"],
      ["EV21","Offer discussion"],
      ["EV14","Recruiter conversation"],
      ["EV22","Follow-up"],
      ["EV15","Meeting"],
      ["EV23","Note"],
      ["EV16","Interview scheduled"],
      ["EV24","Other event"],
      ["EV17","Interview rescheduled"],
      ["EV30","Account created"],
      ["EV34","Table settings changed"],
      ["EV31","Signed in"],
      ["EV35","Import completed"],
      ["EV32","Signed out"],
      ["EV36","Excel exported"],
      ["EV33","Appearance changed"],
      ["EV37","Workspace downloaded"],
      ["EV38","Import reversed"],
      ["EV39","Record removed"]
    ]
  };
  const fields=[
    ["FL01","Applications","title","Position","Text, required"],
    ["FL02","Applications","companyId","Company ID","Company reference, required"],
    ["FL03","Applications","stage","Stage","Status code, default ST01"],
    ["FL04","Applications","area","Area","Text"],
    ["FL05","Applications","location","Location","Text"],
    ["FL06","Applications","salary","Salary","Text with range or currency"],
    ["FL07","Applications","found","Date found","Date, required"],
    ["FL08","Applications","published","Published","Date"],
    ["FL09","Applications","deadline","Deadline","Date"],
    ["FL10","Applications","url","Posting link","Web address"],
    ["FL11","Applications","requisition","Requisition number","Text, keep leading zeros"],
    ["FL12","Applications","description","Job description","Long text"],
    ["FL13","Applications","fitNotes","Fit notes","Long text"],
    ["FL14","Applications","archived","Archived","Yes or No, default No"],
    ["FL15","Applications","contactId","Contact ID","Contact at the selected company"],
    ["FL16","Applications","nextStep","Next step","Text"],
    ["FL17","Applications","followUp","Follow-up","Date"],
    ["FL18","Applications","submitted","Submitted","Date of submission"],
    ["FL19","Applications","outcome","Outcome","Outcome code, required when Closed"],
    ["FL20","Applications","resumeName","Résumé file","File name"],
    ["FL21","Applications","resumeUrl","Résumé link","Web address"],
    ["FL30","Companies","name","Company","Text, required"],
    ["FL31","Companies","url","Careers link","Web address"],
    ["FL32","Companies","login","Portal login status","Saved or Not set up"],
    ["FL33","Companies","notes","Notes","Long text"],
    ["FL34","Companies","lastChecked","Last checked","Date"],
    ["FL40","Contacts","name","Name","Text, required"],
    ["FL41","Contacts","companyId","Company ID","Company reference, required"],
    ["FL42","Contacts","title","Job title","Text"],
    ["FL43","Contacts","email","Email","Valid email address"],
    ["FL44","Contacts","phone","Phone","Text, keep dialing prefix"]
  ].map(([code,group,key,label,rule])=>({code,group,key,label,rule}));
  const field=(group,key)=>fields.find(f=>f.group===group&&f.key===key);
  const entity=group=>definitions.entity_types[groups.indexOf(group)]?.[0];
  const byGroup=group=>fields.filter(f=>f.group===group);
  const rows=Object.entries(definitions).flatMap(([list,entries])=>entries.map(([code,label],i)=>({list,code,label,order:(i+1)*10})));
  const labels=new Map(rows.map(r=>[r.code,r.label]));
  const codeFor=(list,value)=>definitions[list]?.find(([code,label])=>value===label||value===code)?.[0];
  const display=(list,value)=>{
    const code=codeFor(list,value);
    return code?code+" · "+labels.get(code):value;
  };
  function lookup(key){return {stage:"statuses",outcome:"outcomes",companyId:"Companies",contactId:"Contacts"}[key]||""}
  function groupOf(e){
    if(e.applicationId)return "Applications";
    if(e.contactId)return "Contacts";
    if(e.companyId)return "Companies";
    return "";
  }
  function eventCode(e){
    const type=e.type.replace(/^Imported · /,"");
    if(e.eventCode)return e.eventCode;
    if(/ added$/.test(type))return "EV01";
    if(/ removed$/.test(type))return "EV39";
    return codeFor("event_types",type)||({
      "Earlier history":"EV09","Application archived":"EV05","Application restored":"EV06","Next step completed":"EV07",
      "Careers page checked":"EV08","Table preferences changed":"EV34","Browser records imported":"EV35"
    })[type]||"EV02";
  }
  function tag(e){
    const code=eventCode(e);
    const account=["EV30","EV31","EV32","EV33"].includes(code);
    const system=Number(code.slice(2))>=30&&code!=="EV39";
    return {...e,eventCode:code,entityCode:entity(groupOf(e))||(account?"ET05":"ET04"),
      sourceCode:e.sourceCode||(/^Imported · |^Browser records imported/.test(e.type)?"SR05":code==="EV09"||code==="EV04"?"SR04":system?"SR03":"SR01")};
  }
  function logId(e,key){
    if(Object.keys(e.changes||{}).length<=1)return String(e.seq);
    const f=field(groupOf(e),key);
    return e.seq+"."+(f?.code||key);
  }
  function value(key,v){
    return key==="archived"?Boolean(v):v??"";
  }
  function timeline(events){
    const changes=new Map(),rows=[];
    for(const event of events.slice().sort((a,b)=>b.seq-a.seq)){
      const e=tag(event),diff={};
      for(const [key,d] of Object.entries(e.changes||{})){
        const id=logId(e,key);
        diff[key]=changes.has(id)?{...d,to:changes.get(id).to}:d;
      }
      if(e.meta?.corrects){
        const corrected=Object.values(diff)[0];
        if(corrected)changes.set(e.meta.corrects,corrected);
        continue;
      }
      if(!e.step)continue;
      const stage=diff.stage,outcome=diff.outcome;
      let summary=e.summary;
      if(stage)summary=(stage.from?stage.from+" → ":"")+stage.to+(outcome?.to?" · "+outcome.to:"");
      else if(outcome)summary="Outcome · "+outcome.to;
      rows.push({...e,changes:diff,summary});
    }
    return rows.sort((a,b)=>String(b.occurredAt||"").localeCompare(a.occurredAt||"")||b.seq-a.seq);
  }
  return {timeline,groups,ids,definitions,fields,field,entity,byGroup,rows,labels,codeFor,display,lookup,groupOf,eventCode,tag,logId,value};
})();
