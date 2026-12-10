"use strict";

const posColumns=[
  ["company","Company",155,140],["position","Position",232,192],["area","Area",120,80],
  ["location","Location",132,90],["stage","Stage",150,145],["found","Date found",106,103],
  ["published","Published",104,80],["deadline","Deadline",104,80],["due","Follow-up",104,80]
];
const peopleColumns=[
  ["name","Name",148,90],["title","Job title",158,100],["phone","Phone",135,90],["email","Email",194,112]
];
const tableNames={positions:"Positions",network:"Positions",contacts:"Contacts"};
const tableLabels={positions:"All positions",network:"Company positions",contacts:"Company contacts"};
const openSettings=new Set();
let dragColumn=null;
const scrollPositions=new Map();

function columnDefs(key){
  if(key==="contacts") return peopleColumns;
  return key==="network"?posColumns.filter(col=>col[0]!=="company"):posColumns;
}
function defaultsFor(key){
  const base=M.defaultPrefs();
  if(key==="contacts") return {...base,columns:["title","phone","email"],sort:"name"};
  if(key==="network") return {...base,columns:["stage","found"]};
  return base;
}
function tablePrefs(key){
  const prefs={...defaultsFor(key),...(key==="positions"?db.prefs:db.tablePrefs?.[key])};
  if(key==="contacts"&&!prefs.sortBy&&prefs.sort==="title"){prefs.sortBy="title";prefs.sortDir="asc"}
  const main=key==="contacts"?"name":"position";
  const columns=new Set(prefs.columns);
  // Older workspaces could save filters and sorts on columns they had hidden.
  for(const [id] of columnDefs(key)){
    if(id!==main && (columnFiltered(prefs,id)||M.sortSpec(prefs).field===id))columns.add(id);
  }
  return {...prefs,columns:[...columns]};
}
function storePrefs(key,changes){
  const prefs={...tablePrefs(key),...changes};
  mutate(w=>{
    if(key==="positions") w.prefs=prefs;
    else { w.tablePrefs ||= {}; w.tablePrefs[key]=prefs; }
  },key);
}
function tableRows(key,prefs=tablePrefs(key)){
  return key==="contacts"?M.filteredContacts(db,prefs,selectedCompany):
    M.filteredPositions(db,prefs,key==="network"?selectedCompany:undefined);
}
function tableTotal(key){
  if(key==="positions") return db.positions.length;
  return (key==="contacts"?db.contacts:db.positions).filter(x=>x.companyId===selectedCompany).length;
}
function shownColumns(key){
  const prefs=tablePrefs(key),main=key==="contacts"?"name":"position";
  const visible=columnDefs(key).filter(([field])=>field===main||prefs.columns.includes(field));
  if(key==="contacts"||(!expandedPairs.has(key)&&!matchMedia("(max-width:650px)").matches))return visible;
  const priority=id=>id==="position"?0:id==="stage"?1:2;
  return visible.sort((a,b)=>priority(a[0])-priority(b[0]));
}
function currentRow(key){
  return key==="contacts"?selectedContact:key==="network"?networkPosition:selectedPosition;
}
function columnMinimum(key,field,min){
  if(!openSettings.has(key))return min;
  return Math.max(min,dateFields[field]?169:groupFields[field]?123:96);
}
function bodyMarkup(key,rows,columns){
  const contact=key==="contacts",selected=currentRow(key);
  if(!rows.length){
    const hasRecords=tableTotal(key)>0;
    const message=hasRecords?"No matches":contact?"No contacts yet":"No positions yet";
    const hint=hasRecords?"Adjust the filters above the columns.":contact?"Use Add to save a company contact.":"Use Add to save a position.";
    return `<tr><td colspan="${columns.length}" class="empty-cell"><strong>${message}</strong><span>${hint}</span></td></tr>`;
  }
  const apps=contact?null:new Map(db.applications.map(a=>[a.positionId,a]));
  const companies=contact?null:new Map(db.companies.map(c=>[c.id,c.name]));
  return rows.map(row=>{
    const app=apps?.get(row.id);
    function value(field){
      if(contact)return row[field];
      if(field==="company")return companies.get(row.companyId);
      if(field==="position")return row.title;
      if(field==="stage")return app?.stage||"Mapped";
      if(field==="due")return app?.followUp;
      return row[field];
    }
    function cell(field){
      const v=value(field);
      if(field==="stage")return stagePill(v);
      if(dateFields[field])return day(v);
      if(field==="position"||field==="name")return `<strong>${esc(v)}</strong>${row.archived?' <span class="archived-text">Archived</span>':""}`;
      return esc(v||"—");
    }
    return `<tr class="data-row" tabindex="0" aria-selected="${row.id===selected}" data-${contact?"contact":"pos"}="${esc(row.id)}">${columns.map(([field])=>`<td title="${esc(value(field))}">${cell(field)}</td>`).join("")}</tr>`;
  }).join("");
}
function tableMarkup(key,rows){
  const columns=shownColumns(key),prefs=tablePrefs(key),sort=M.sortSpec(prefs),open=openSettings.has(key);
  const headers=columns.map(([field,label,,min])=>{
    const sorted=sort.field===field,dir=sorted?(sort.direction==="asc"?"ascending":"descending"):"none";
    return `<th scope="col"${sorted?' aria-sort="'+dir+'"':""}><button type="button" class="sort-label" data-sort="${field}" data-grid="${key}" aria-label="Sort by ${esc(label)}"><span>${esc(label)}</span><span class="sort-mark" data-order="${dir}" aria-hidden="true"></span></button>
      <span class="col-grip" tabindex="0" role="separator" aria-orientation="vertical" aria-label="Resize ${esc(label)} column"
      aria-valuemin="${columnMinimum(key,field,min)}" aria-valuemax="1600" data-resize="${field}" data-grid="${key}" title="Drag to resize · Use left and right arrow keys"></span></th>`;
  }).join("");
  const filterRow=`<tr id="column-filters-${key}" class="column-filters"${open?"":" hidden"}>${open?columns.map(([field,label])=>`<td>${columnFilter(key,field,label,prefs)}</td>`).join(""):""}</tr>`;
  return `<table class="data-table" data-grid="${key}" aria-label="${tableLabels[key]}" role="grid"><colgroup>${columns.map(([field])=>`<col data-column="${field}">`).join("")}</colgroup><thead>${filterRow}<tr class="sort-heading">${headers}</tr></thead><tbody>${bodyMarkup(key,rows,columns)}</tbody></table>`;
}
function resultCount(key,n){
  const total=tableTotal(key);
  return n===total?String(n):n+" of "+total;
}
function renderTable(key,titleLevel=2,actions=""){
  const rows=tableRows(key),active=filterCount(key,tablePrefs(key));
  return `<section class="table-card" aria-label="${tableLabels[key]} table">
    <div class="table-bar"><div class="heading-set"><h${titleLevel}>${tableNames[key]}</h${titleLevel}><span id="count-${key}" class="count" aria-live="polite">${resultCount(key,rows.length)}</span></div>
      <div class="actions"><button type="button" class="btn small settings-button" data-action="table-settings" data-id="${key}" aria-expanded="${openSettings.has(key)}" aria-controls="settings-${key} column-filters-${key}"><span class="sliders" aria-hidden="true"><i></i><i></i></span>Filters &amp; display<span class="filter-n" ${active?"":"hidden"}>${active}</span></button>${actions}</div></div>
    <div id="settings-${key}" class="table-settings" ${openSettings.has(key)?"":"hidden"}>${openSettings.has(key)?settingsMarkup(key):""}</div>
    <div class="table-scroller" id="scroll-${key}" data-scroll="${key}" tabindex="0" aria-label="Scroll ${tableLabels[key].toLowerCase()}">${tableMarkup(key,rows)}</div></section>`;
}
function rememberScroll(){
  document.querySelectorAll(".table-scroller").forEach(el=>scrollPositions.set(el.dataset.scroll,[el.scrollLeft,el.scrollTop]));
}
function refreshTable(key,structure=false){
  const scroll=$("scroll-"+key);
  if(!scroll)return;
  const rows=tableRows(key),left=scroll.scrollLeft,top=scroll.scrollTop;
  const before=currentRow(key);reconcileSelection(key,rows);
  if(structure){
    scroll.innerHTML=tableMarkup(key,rows);
    sizeTable(key);
  }else{
    scroll.querySelector("tbody").innerHTML=bodyMarkup(key,rows,shownColumns(key));
    const sort=M.sortSpec(tablePrefs(key));
    scroll.querySelectorAll("[data-sort]").forEach(button=>{
      const th=button.closest("th"),active=button.dataset.sort===sort.field;
      const dir=active?(sort.direction==="asc"?"ascending":"descending"):"none";
      if(active)th.setAttribute("aria-sort",dir);else th.removeAttribute("aria-sort");
      button.querySelector(".sort-mark").dataset.order=dir;
    });
  }
  scroll.scrollLeft=left;scroll.scrollTop=top;
  $("count-"+key).textContent=resultCount(key,rows.length);
  const button=document.querySelector(`[data-action="table-settings"][data-id="${key}"]`);
  const badge=button.querySelector(".filter-n"),n=filterCount(key,tablePrefs(key));
  badge.hidden=!n;badge.textContent=n;
  if(before!==currentRow(key))paintPair(key);
}
function sizePairedTable(key){
  const scroll=$("scroll-"+key);if(!scroll)return;
  const expected=shownColumns(key).map(([id])=>id).join();
  const current=[...scroll.querySelectorAll("col")].map(col=>col.dataset.column).join();
  if(current===expected){sizeTable(key);return}
  refreshTable(key,true);scroll.scrollLeft=0;
}
function sizeTable(key){
  if(key==="database"){sizeDatabaseTable();return}
  const scroll=$("scroll-"+key),table=scroll?.querySelector("table");
  if(!table || !scroll.clientWidth) return;
  const defs=shownColumns(key).map(([field,label,width,min])=>[field,label,width,
    columnMinimum(key,field,min)]);
  const manual=tablePrefs(key).widths||{},widths=[];
  const fixed=defs.reduce((sum,[id,,,min])=>sum+(manual[id]?Math.max(min,Math.min(1600,manual[id])):0),0);
  const elastic=defs.filter(([id])=>!manual[id]),weight=elastic.reduce((sum,c)=>sum+c[2],0);
  const free=Math.max(0,scroll.clientWidth-fixed);
  for(const [id,,defaultWidth,min] of defs){
    widths.push(manual[id]?Math.max(min,Math.min(1600,manual[id])):Math.max(min,Math.floor(free*defaultWidth/(weight||1))));
  }
  const remaining=scroll.clientWidth-widths.reduce((a,b)=>a+b,0);
  if(remaining>0 && elastic.length) widths[defs.findIndex(c=>c[0]===elastic[elastic.length-1][0])]+=remaining;
  applyWidths(table,widths);
}
function applyWidths(table,widths){
  table.style.width=widths.reduce((a,b)=>a+b,0)+"px";
  const headers=table.querySelectorAll(".sort-heading th");
  table.querySelectorAll("col").forEach((col,i)=>{col.style.width=widths[i]+"px";headers[i]?.querySelector(".col-grip")?.setAttribute("aria-valuenow",widths[i])});
}
const tableObserver=new ResizeObserver(entries=>{
  for(const e of entries) if(!dragColumn) sizeTable(e.target.dataset.scroll);
});
function observeTables(){
  tableObserver.disconnect();
  document.querySelectorAll(".table-scroller").forEach(el=>{
    sizeTable(el.dataset.scroll);tableObserver.observe(el);
    const saved=scrollPositions.get(el.dataset.scroll);if(saved){el.scrollLeft=saved[0];el.scrollTop=saved[1]}
  });
}
function widthAt(grip){
  const table=grip.closest("table"),index=grip.closest("th").cellIndex;
  return {table,index,widths:[...table.querySelectorAll(".sort-heading th")].map(th=>Math.round(th.getBoundingClientRect().width))};
}
function limitedWidth(grip,value){return Math.max(Number(grip.getAttribute("aria-valuemin")),Math.min(1600,Math.round(value)))}
function saveWidth(grip,width){
  const key=grip.dataset.grid;
  if(key==="database"){resizeDatabaseColumn(Number(grip.dataset.resize),width);return}
  storePrefs(key,{widths:{...tablePrefs(key).widths,[grip.dataset.resize]:width}});sizeTable(key);
}
document.addEventListener("pointerdown",e=>{
  const grip=e.target.closest(".col-grip");
  if(!grip || e.button!==0 || dragColumn) return;
  e.preventDefault();grip.focus({preventScroll:true});grip.setPointerCapture(e.pointerId);
  dragColumn={grip,pointer:e.pointerId,start:e.clientX,...widthAt(grip)};document.body.classList.add("resizing");
});
document.addEventListener("pointermove",e=>{
  const d=dragColumn;if(!d || d.pointer!==e.pointerId)return;
  d.width=limitedWidth(d.grip,d.widths[d.index]+e.clientX-d.start);
  const next=d.widths.slice();next[d.index]=d.width;applyWidths(d.table,next);
});
function finishResize(e){
  const d=dragColumn;if(!d || e.pointerId!==d.pointer)return;
  dragColumn=null;document.body.classList.remove("resizing");
  if(e.type==="pointerup" && d.width) saveWidth(d.grip,d.width);
  else sizeTable(d.grip.dataset.grid);
}
document.addEventListener("pointerup",finishResize);
document.addEventListener("pointercancel",finishResize);
document.addEventListener("lostpointercapture",finishResize);
document.addEventListener("keydown",e=>{
  const grip=e.target.closest(".col-grip");if(!grip || !["ArrowLeft","ArrowRight"].includes(e.key))return;
  e.preventDefault();const {widths,index}=widthAt(grip);
  saveWidth(grip,limitedWidth(grip,widths[index]+(e.key==="ArrowRight"?12:-12)));
});

matchMedia("(max-width:650px)").addEventListener("change",()=>{
  document.querySelectorAll(".table-scroller").forEach(el=>refreshTable(el.dataset.scroll,true));
});
