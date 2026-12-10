"use strict";
const detailLogMode=new Map();
function positionLogs(id){
  const all=detailLogMode.get(id)==="all";
  const entries=(db.logs||[]).filter(e=>String(e.applicationId)===String(id)&&(all||e.step)).sort((a,b)=>b.seq-a.seq);
  const rows=entries.slice(0,40).map(e=>{
    const when=!e.occurredAt?"Date unknown":e.occurredAt.length===10?day(e.occurredAt,true):new Date(e.occurredAt).toLocaleString();
    return `<li><span class="minor">${esc(when)}</span><br>${esc(e.summary)}</li>`;
  }).join("");
  return `<details class="record-block" data-section="history"><summary>Logs <span class="minor">(${entries.length})</span></summary>
    <div class="hline log-tools"><label class="field">Show<select data-log-mode="${esc(id)}">${opts([["steps","Application steps"],["all","All events"]],all?"all":"steps")}</select></label>${btn("Add event","log-event","small",id)}</div>
    ${rows?`<ol class="history">${rows}</ol>`:'<p class="quiet">No matching events.</p>'}
    ${entries.length>40?linkBtn("View all in Database","application-logs",id):""}</details>`;
}
function refreshVisibleLogs(){
  if(view==="database"&&databaseSheet==="Logs"&&$("db-table")){paintDatabaseRows();return;}
  for(const old of document.querySelectorAll('[data-record] [data-section="history"]')){
    const id=old.closest("[data-record]").dataset.record,b=document.createElement("template");
    b.innerHTML=positionLogs(id);old.innerHTML=b.content.firstElementChild.innerHTML;
  }
}
function openLogForm(id=""){
  const choices=[["Workspace","Workspace"],...db.positions.map(p=>["Applications:"+p.id,p.title+" · "+M.company(db,p.companyId).name]),
    ...db.companies.map(c=>["Companies:"+c.id,"Company · "+c.name]),...db.contacts.map(c=>["Contacts:"+c.id,"Contact · "+c.name])];
  const now=new Date(),local=new Date(now.getTime()-now.getTimezoneOffset()*60000).toISOString().slice(0,16);
  const controls=(id?"":selectField("target","Related record",choices,"Workspace"))+
    selectField("eventType","Event type",TrackerJournal.manualTypes.map(t=>[t,t]),"Call")+
    field("when","When it happened",local,"datetime-local","required")+textarea("note","Details","",3,'maxlength="4000"');
  openPanelForm("Add event",controls,cancelButton+submitButton("Save event"),{submit(form){
    const data=formData(form),[group,record]=(id?"Applications:"+id:data.target).split(":");
    if(data.eventType==="Other event"&&!data.note)throw Error("Describe the event.");
    const time=new Date(data.when);if(!Number.isFinite(time.getTime()))throw Error("Choose a valid date and time.");
    mutate(()=>{},null,{kind:"manual",group,id:record||"",type:data.eventType,note:data.note,occurredAt:time.toISOString()});
    closePanelForm(false);render();notify("Event recorded.");
  }});
}
document.addEventListener("change",event=>{
  if(!event.target.hasAttribute("data-log-mode"))return;
  detailLogMode.set(event.target.dataset.logMode,event.target.value);refreshVisibleLogs();
});
