"use strict";

const groupFields={company:"companies",area:"areas",stage:"stages"};
const dateFields={found:["from","to"],published:["publishedFrom","publishedTo"],deadline:["deadlineFrom","deadlineTo"],due:["dueFrom","dueTo"]};
function columnFiltered(prefs,field){
  if(groupFields[field])return Array.isArray(prefs[groupFields[field]]);
  if(dateFields[field])return dateFields[field].some(k=>!!prefs[k]);
  return !!prefs.text?.[field];
}
function filterCount(key,prefs){
  return columnDefs(key).filter(([field])=>columnFiltered(prefs,field)).length+Number(!!prefs.query)+Number(prefs.archive!=="all");
}
function groupChoices(key,field){
  if(field==="stage")return M.stages.map(s=>[s,s]);
  if(field==="company")return companyOptions();
  const positions=key==="network"?db.positions.filter(p=>p.companyId===selectedCompany):db.positions;
  return [...new Set(positions.map(M.areaOf))].sort((a,b)=>a.localeCompare(b)).map(s=>[s,s]);
}
function groupCount(chosen,total){return chosen+" / "+total}
function updateGroupCount(group){
  const inputs=group.querySelectorAll("[data-group]");
  group.querySelector("[data-chosen]").textContent=groupCount(group.querySelectorAll(":checked").length,inputs.length);
}
function columnFilter(key,field,label,prefs){
  if(groupFields[field]){
    const values=groupChoices(key,field),selected=prefs[groupFields[field]];
    return `<fieldset class="column-group"><legend>${esc(label)} <span class="selected-count" data-chosen title="Selected values">${groupCount(selected?values.filter(([v])=>selected.includes(v)).length:values.length,values.length)}</span></legend>
      <div class="group-actions"><button type="button" class="link" data-group-all="${field}" aria-label="Select all ${esc(label)} values">All</button>
      <button type="button" class="link" data-group-none="${field}" aria-label="Clear ${esc(label)} selections">Clear</button></div>
      <div class="group-values">${values.map(([value,name])=>`<label class="check" title="${esc(name)}"><input type="checkbox" data-group="${field}" value="${esc(value)}"${!selected||selected.includes(value)?" checked":""}><span>${esc(name)}</span></label>`).join("")||'<span class="minor">No values</span>'}</div></fieldset>`;
  }
  if(dateFields[field]){
    const [from,to]=dateFields[field];
    return `<fieldset class="column-dates"><legend>${esc(label)}</legend>${[[from,"From"],[to,"To"]].map(([k,dir])=>`<label><span>${dir}</span><input type="date" aria-label="${esc(label)} ${dir.toLowerCase()}" data-range="${k}" value="${esc(prefs[k])}"></label>`).join("")}</fieldset>`;
  }
  return `<label class="column-text"><span>${esc(label)}</span><input type="search" data-text-filter="${field}" aria-label="Filter ${esc(label)}" placeholder="Filter…" value="${esc(prefs.text?.[field])}"></label>`;
}
function settingsMarkup(key){
  const prefs=tablePrefs(key),contact=key==="contacts",always=contact?"name":"position";
  const columns=columnDefs(key).map(([field,label])=>`<label class="check"><input type="checkbox" data-visible-col="${field}"${field===always?" checked disabled":prefs.columns.includes(field)?" checked":""}>${esc(label)}</label>`).join("");
  return `<div class="display-controls"><div class="display-line"><fieldset class="column-choices"><legend>Display columns</legend><div>${columns}</div></fieldset>
    <button type="button" class="btn small reset-table" data-reset-table title="Restore this table’s filters, columns, widths and sort">Reset</button></div>
    <div class="table-options"><label>Keyword<input type="search" data-pref="query" value="${esc(prefs.query)}" placeholder="Search ${contact?"contacts":"positions"}"></label>
    ${contact?"":`<label>Records<select data-pref="archive">${opts([["all","All records"],["active","Unarchived"],["archived","Archived"]],prefs.archive)}</select></label>`}</div></div>`;
}
function syncSettings(key){
  const box=$("settings-"+key),open=openSettings.has(key);
  box.hidden=!open;box.innerHTML=open?settingsMarkup(key):"";
  const toggle=document.querySelector(`[data-action="table-settings"][data-id="${key}"]`);
  toggle.setAttribute("aria-expanded",String(open));
}
function toggleSettings(key){
  if(openSettings.has(key))openSettings.delete(key);else openSettings.add(key);
  syncSettings(key);refreshTable(key,true);
  if(openSettings.has(key))$("scroll-"+key).scrollTop=0;
}
function setColumnVisible(key,field,visible){
  const prefs=tablePrefs(key),columns=new Set(prefs.columns),changes={};
  if(visible)columns.add(field);
  else{
    columns.delete(field);
    if(groupFields[field])changes[groupFields[field]]=null;
    else if(dateFields[field])for(const k of dateFields[field])changes[k]="";
    else changes.text={...prefs.text,[field]:""};
    if(M.sortSpec(prefs).field===field){changes.sortBy=key==="contacts"?"name":"position";changes.sortDir="asc"}
  }
  storePrefs(key,{...changes,columns:[...columns]});
  refreshTable(key,true);
}
function keyOf(el){return el.closest(".table-card")?.querySelector(".table-scroller")?.dataset.scroll}
document.addEventListener("click",event=>{
  const button=event.target.closest("button");
  if(!button)return;
  const key=keyOf(button);
  if(!key)return;
  if(button.dataset.sort){
    const field=button.dataset.sort,sort=M.sortSpec(tablePrefs(key));
    storePrefs(key,{sortBy:field,sortDir:sort.field===field&&sort.direction==="asc"?"desc":"asc"});
    refreshTable(key);$("scroll-"+key).scrollTop=0;return;
  }
  if(button.hasAttribute("data-reset-table")){
    const prefs=defaultsFor(key);
    storePrefs(key,{...prefs,sortBy:"",sortDir:""});
    syncSettings(key);refreshTable(key,true);
    const scroll=$("scroll-"+key);scroll.scrollLeft=0;scroll.scrollTop=0;
    $("settings-"+key).querySelector("[data-reset-table]").focus({preventScroll:true});return;
  }
  const group=button.dataset.groupAll||button.dataset.groupNone;
  if(group){
    const all=!!button.dataset.groupAll;
    storePrefs(key,{[groupFields[group]]:all?null:[]});
    const groupBox=button.closest("fieldset");
    groupBox.querySelectorAll("[data-group]").forEach(i=>{i.checked=all});updateGroupCount(groupBox);
    refreshTable(key);
  }
});
document.addEventListener("change",event=>{
  const el=event.target,key=keyOf(el);if(!key)return;
  if(el.dataset.visibleCol){setColumnVisible(key,el.dataset.visibleCol,el.checked);return}
  if(el.dataset.group){
    const inputs=[...el.closest("fieldset").querySelectorAll("[data-group]")],chosen=inputs.filter(i=>i.checked);
    storePrefs(key,{[groupFields[el.dataset.group]]:chosen.length===inputs.length?null:chosen.map(i=>i.value)});
    updateGroupCount(el.closest("fieldset"));
  }else if(el.dataset.range)storePrefs(key,{[el.dataset.range]:el.value});
  else if(el.dataset.pref==="archive")storePrefs(key,{archive:el.value});
  else return;
  refreshTable(key);
});
document.addEventListener("input",event=>{
  const el=event.target,key=keyOf(el);
  if(!key)return;
  if(el.dataset.textFilter)storePrefs(key,{text:{...tablePrefs(key).text,[el.dataset.textFilter]:el.value}});
  else if(el.dataset.pref==="query")storePrefs(key,{query:el.value});
  else return;
  refreshTable(key);
});
document.addEventListener("keydown",event=>{
  if(event.key!=="Escape"||!event.target.closest(".table-settings,.column-filters"))return;
  const key=keyOf(event.target);if(!key)return;
  toggleSettings(key);
  document.querySelector(`[data-action="table-settings"][data-id="${key}"]`)?.focus({preventScroll:true});
});
