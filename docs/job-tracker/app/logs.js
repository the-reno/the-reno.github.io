"use strict";
const detailLogMode=new Map();
function positionLogs(id){
  const all=detailLogMode.get(id)==="all";
  const matching=(db.logs||[]).filter(e=>String(e.applicationId)===String(id));
  const entries=all?matching.sort((a,b)=>b.seq-a.seq):TrackerCodes.timeline(matching);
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
  if(view==="database"&&databaseSheet==="Logs"&&$("db-table")){
    const sheet=currentSheet(),table=$("db-table");
    if(table.tHead.rows[1].cells.length!==sheet.columns.length+1){table.innerHTML=databaseHeader(sheet,sheetSettings("Logs"));sizeDatabaseTable()}
    paintDatabaseRows();return;
  }
  for(const old of document.querySelectorAll('[data-record] [data-section="history"]')){
    const id=old.closest("[data-record]").dataset.record,b=document.createElement("template");
    b.innerHTML=positionLogs(id);old.innerHTML=b.content.firstElementChild.innerHTML;
  }
}
function openLogFieldForm(selected){
  const F=TrackerLogFields;
  const list=[
    ...db.positions.map(p=>["Applications",p.id,p.title+" · "+(M.company(db,p.companyId)?.name||"")]),
    ...db.companies.map(c=>["Companies",c.id,c.name]),...db.contacts.map(c=>["Contacts",c.id,c.name+" · "+(M.company(db,c.companyId)?.name||"")]),
    ["Profile","","My profile"]
  ];
  let [group,id]=selected?[selected.group,selected.id]:list[0],key=selected?.key,expected;
  const recordList=()=>{
    const groups=["Applications","Companies","Contacts","Profile"];
    return groups.map(g=>{
      const records=list.filter(([type])=>type===g);
      return records.length?`<optgroup label="${esc(g)}">${opts(records.map(([,i,name])=>[g+":"+i,name]),group+":"+id)}</optgroup>`:"";
    }).join("");
  };
  function fieldControls(){
    const r=F.record(db,group,id);
    if(!r)throw Error("This record is no longer available.");
    const keys=F.keys(group).filter(k=>F.editable(group,k,r));
    if(!keys.includes(key))key=group==="Applications"?"stage":keys[0];
    expected=F.value(r,key);
    const choices=F.options(db,r,key),type=F.inputType(key);
    const from=choices?.find(([v])=>String(v)===String(expected))?.[1]??String(expected);
    const attrs=selected?"data-autofocus":"";
    const limit={description:60000,fitNotes:8000,notes:4000,nextStep:4000,url:2200,resumeUrl:2200,phone:70,email:250,
      name:150,title:group==="Applications"?240:180,area:150,location:200,salary:180,requisition:150,resumeName:250}[key];
    const rules=[attrs,limit?`maxlength="${limit}"`:"",["title","name","found"].includes(key)&&!(group==="Contacts"&&key==="title")?"required":""].filter(Boolean).join(" ");
    const input=choices?selectField("to","To",choices,String(expected),attrs):
      type==="textarea"?textarea("to","To",expected,3,rules):field("to","To",expected,type,rules);
    const closing=key==="stage"?`<div id="log-closing"${expected==="Closed"?"":" hidden"}>${selectField("closing","Closing outcome",[["","Choose an outcome"],...F.outcomes.map(s=>[s,s])],r.outcome||"",expected==="Closed"?"required":"")}</div>`:"";
    return selectField("key","Field",keys.map(k=>[k,F.label(group,k)]),key)+
      `<div class="field"><span>From <span class="minor">(current value)</span></span><output class="log-current">${esc(from||"Empty")}</output></div>`+input+closing;
  }
  const content=`<label class="field">Record<select name="record">${recordList()}</select></label><div class="log-field-controls" id="log-field-controls">${fieldControls()}</div>`;
  openPanelForm("Change field",content,cancelButton+submitButton("Save change"),{
    change(el){
      if(el.name==="record"||el.name==="key"){
        if(el.name==="record"){const n=el.value.indexOf(":");group=el.value.slice(0,n);id=el.value.slice(n+1);key=""}
        else key=el.value;
        $("log-field-controls").innerHTML=fieldControls();
        if(el.name==="key")$("panel-form").elements.namedItem("key").focus({preventScroll:true});
      }else if(el.name==="to"&&key==="stage"){
        const closed=el.value==="Closed";$("log-closing").hidden=!closed;$("panel-form").elements.namedItem("closing").required=closed;
      }
    },
    submit(form){
      const data=formData(form);
      mutate(w=>F.apply(w,group,id,key,expected,data.to,data.closing),group==="Profile"?"theme":null);
      closePanelForm(false);if(group==="Profile")applyTheme();render();
    }
  });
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
