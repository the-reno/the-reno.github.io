"use strict";
globalThis.TrackerLogFields=(()=>{
  const M=TrackerModel;
  const outcomes=globalThis.TrackerCodes.definitions.outcomes.map(([,label])=>label);
  const dates=new Set(["found","published","deadline","submitted","followUp","lastChecked"]);
  const longText=new Set(["description","fitNotes","notes","nextStep"]);
  const applicationDetails=new Set(["stage","contactId","nextStep","followUp","submitted","outcome","resumeUrl","resumeName"]);
  const names={companyId:"Company",contactId:"Contact",stage:"Status",found:"Date found",published:"Date published",deadline:"Deadline",requisition:"Requisition number",description:"Job description",resumeName:"Résumé file",archived:"Archived",theme:"Appearance"};
  function label(group,key){
    if(key==="title")return group==="Contacts"?"Job title":"Position title";
    if(key==="name")return group==="Companies"?"Company name":"Contact name";
    if(key==="url")return group==="Companies"?"Careers link":"Posting link";
    return Object.hasOwn(names,key)?names[key]:TrackerJournal.label(key);
  }
  function subject(event){
    if(event.applicationId)return {group:"Applications",id:String(event.applicationId)};
    if(event.contactId)return {group:"Contacts",id:String(event.contactId)};
    if(event.companyId)return {group:"Companies",id:String(event.companyId)};
    if(event.type==="Appearance changed")return {group:"Profile",id:""};
    return null;
  }
  function record(w,group,id){
    if(group==="Profile")return {theme:w.theme||"dark"};
    if(group==="Companies")return M.company(w,id);
    if(group==="Contacts")return w.contacts.find(c=>c.id===id);
    if(group==="Applications"){
      const p=M.position(w,id);
      if(p)return {...p,...M.application(w,id),id,stage:M.stageOf(w,p.id)};
    }
  }
  function keys(group){return group==="Profile"?["theme"]:TrackerJournal.fields[group]||[]}
  function editable(group,key,r){
    return Boolean(r&&keys(group).includes(key)&&(key!=="outcome"||r.stage==="Closed"));
  }
  function value(r,key){return key==="archived"?Boolean(r[key]):r[key]??""}
  function options(w,r,key){
    if(key==="companyId")return w.companies.map(c=>[c.id,c.name]);
    if(key==="contactId")return [["","No contact"],...w.contacts.filter(c=>c.companyId===r.companyId).map(c=>[c.id,c.name])];
    if(key==="stage")return M.stages.map(x=>[x,x]);
    if(key==="outcome")return outcomes.map(x=>[x,x]);
    if(key==="archived")return [["false","No"],["true","Yes"]];
    if(key==="login")return [["","Not set up"],["Saved","Saved"]];
    if(key==="theme")return [["dark","Dark"],["white","White"]];
    return null;
  }
  function inputType(key){
    if(dates.has(key))return "date";
    if(longText.has(key))return "textarea";
    return key==="email"?"email":key==="phone"?"tel":"text";
  }
  function apply(w,group,id,key,expected,input,outcome=""){
    const r=record(w,group,id);
    if(!editable(group,key,r))throw Error("Choose an available field on an existing record.");
    if(value(r,key)!==expected)throw Error("This field changed while you were editing. Reopen it to see its current value.");
    const choices=options(w,r,key),text=String(input??"").trim();
    if(choices&&!choices.some(([v])=>String(v)===text))throw Error("Choose an available value.");
    if(dates.has(key)&&(!M.validDay(text)||(key==="found"&&!text)))throw Error("Choose a valid date.");
    const next=key==="archived"?text==="true":text;
    if(next===expected){
      if(key==="stage"&&next==="Closed"&&outcome&&outcome!==r.outcome){
        if(!outcomes.includes(outcome))throw Error("Choose a closing outcome.");
        M.updateApplication(w,id,{outcome});
      }
      return;
    }
    if(group==="Profile"){w.theme=next;return}
    if(group==="Companies"){M.saveCompany(w,{...r,[key]:next},id);return}
    if(group==="Contacts"){M.saveContact(w,{...r,[key]:next},id);return}
    if(key==="archived"){M.position(w,id).archived=next;return}
    if(applicationDetails.has(key)){
      if(key==="stage"&&next==="Closed"&&!outcomes.includes(outcome))throw Error("Choose a closing outcome.");
      const app=M.application(w,id)||M.startApplication(w,id,"Mapped").record;
      if(key==="resumeName"){app.resumeName=next;app.updated=M.localDay();return}
      const data={[key]:next};
      if(key==="stage"&&next==="Closed")data.outcome=outcome;
      M.updateApplication(w,id,data);return;
    }
    const companyId=key==="companyId"?next:r.companyId;
    const firm=M.company(w,companyId);
    if(!firm)throw Error("Choose an existing company.");
    M.savePosition(w,{...r,[key]:next,company:firm.name},id);
  }
  return {subject,record,label,keys,editable,value,options,inputType,apply,outcomes};
})();
