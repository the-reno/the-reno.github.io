"use strict";

const databaseBooks=new WeakMap();
const databaseSettings=new Map();
const databaseCollator=new Intl.Collator("en",{numeric:true,sensitivity:"base"});
const databasePageSize=75;
function linkedWorksheet(){
  const name=new URLSearchParams(location.search).get("sheet");
  return ["Applications","Companies","Contacts","Logs"].find(s=>s.toLowerCase()===name)||"Applications";
}
let databaseSheet=linkedWorksheet();

function resetDatabaseView(){
  databaseSheet=linkedWorksheet();databaseSettings.clear();detailLogMode.clear();
}
function databaseBook(){
  if(!databaseBooks.has(db))databaseBooks.set(db,TrackerSheets.fromWorkspace(db));
  return databaseBooks.get(db);
}
function currentSheet(){return databaseBook().find(sheet=>sheet.name===databaseSheet)}
function sheetSettings(name){
  if(!databaseSettings.has(name))databaseSettings.set(name,{filters:new Map(),widths:new Map(),sort:"",desc:false,open:false,page:0,mode:"all",from:"",to:""});
  return databaseSettings.get(name);
}
function cellText(value){return typeof value==="boolean"?(value?"Yes":"No"):String(value??"")}
function sheetOrder(sheet,state){
  const order=sheet.rows.map((_,i)=>i);
  const col=sheet.columns.findIndex(c=>c.label===state.sort);
  if(col<0)return order;
  return order.sort((i,j)=>{
    const a=cellText(sheet.rows[i][col]),b=cellText(sheet.rows[j][col]);
    if(!a||!b)return Number(!a)-Number(!b);
    const diff=state.sort==="Stage"?M.stages.indexOf(a)-M.stages.indexOf(b):databaseCollator.compare(a,b);
    return (state.desc?-diff:diff)||i-j;
  });
}
function databaseHeader(sheet,state){
  const filters=sheet.columns.map(({label},i)=>
    `<td><input type="search" data-db-filter="${i}" aria-label="Filter ${esc(label)}" placeholder="Filter…" value="${esc(state.filters.get(label)||"")}"></td>`).join("");
  const headings=sheet.columns.map(({label},i)=>`<th scope="col">
    <button type="button" class="sort-label" data-db-sort="${i}" aria-label="Sort by ${esc(label)}"><span>${esc(label)}</span><span class="sort-mark" aria-hidden="true"></span></button>
    <span class="col-grip" role="separator" tabindex="0" aria-orientation="vertical" aria-label="Resize ${esc(label)} column" aria-valuemin="80" aria-valuemax="1600" data-resize="${i}" data-grid="database"></span></th>`).join("");
  return `<colgroup>${"<col>".repeat(sheet.columns.length+1)}</colgroup><thead>
    <tr id="db-filters"${state.open?"":" hidden"}><td class="db-row-num"></td>${filters}</tr>
    <tr class="sort-heading"><th scope="col" class="db-row-num" aria-label="Row number">#</th>${headings}</tr></thead><tbody></tbody>`;
}
function renderDatabase(){
  const book=databaseBook(),sheet=currentSheet(),state=sheetSettings(sheet.name);
  const tabs=book.map(({name})=>`<button type="button" role="tab" id="db-tab-${name}" aria-controls="db-panel" aria-selected="${name===sheet.name}" tabindex="${name===sheet.name?0:-1}" data-db-sheet="${name}">${name}</button>`).join("");
  return `<div class="database">${toolbar("Database",null,importControls())}
    <p class="db-note">${sheet.name==="Logs"?"Starting values have no previous value. Select a linked value in To to update its record.":"Excel includes all records, plus Codes and Fields for reference."}</p>
    <section class="card db-book">
      <div class="db-sheet-bar"><div class="db-tabs" role="tablist" aria-label="Worksheets">${tabs}</div>
        <div class="actions db-tools">${sheet.name==="Logs"?`<label class="db-show">Show <select id="logs-show">${opts([["all","All events"],["steps","Application steps"],["fields","Field changes"],["initial","Starting values"],["system","System events"]],state.mode)}</select></label>${btn("Change field","log-field","small")}${btn("Add event","log-event","small")}`:""}<span id="db-count" aria-live="polite"></span><button type="button" class="link" id="db-reset"${state.open?"":" hidden"}>Reset</button>
          <button type="button" class="btn small" id="db-toggle" aria-controls="db-filters" aria-expanded="${state.open}"><span class="sliders" aria-hidden="true"><i></i><i></i></span><span id="db-filter-label">Filters</span></button></div></div>
      ${sheet.name==="Logs"?`<div id="log-date-range" class="log-tools" ${state.open?"":"hidden"}><label>From <input type="date" id="logs-from" value="${esc(state.from)}"></label><label>To <input type="date" id="logs-to" value="${esc(state.to)}"></label></div>`:""}
      <div id="db-panel" role="tabpanel" aria-labelledby="db-tab-${sheet.name}">
        <div id="db-scroll" class="db-scroll" tabindex="0" role="region" aria-label="Scroll ${sheet.name.toLowerCase()} worksheet">
          <table class="db-table" id="db-table" aria-label="${sheet.name} worksheet">${databaseHeader(sheet,state)}</table></div>
        <div class="db-pager" id="db-pager" hidden><span id="db-range"></span><div class="actions"><button type="button" class="btn small" data-db-page="-1">Previous</button><button type="button" class="btn small" data-db-page="1">Next</button></div></div>
        <div id="db-inspector" class="db-inspector" hidden><span id="db-address"></span><div id="db-value" tabindex="0" aria-labelledby="db-address"></div></div>
      </div>
    </section></div>`;
}
function sizeDatabaseTable(){
  const table=$("db-table");if(!table)return;
  const sheet=currentSheet(),state=sheetSettings(sheet.name);
  const widths=[52,...sheet.columns.map(c=>state.widths.get(c.label)??(c.width*7+22))];
  applyWidths(table,widths);
}
function resizeDatabaseColumn(index,width){
  const sheet=currentSheet();
  sheetSettings(sheet.name).widths.set(sheet.columns[index].label,width);sizeDatabaseTable();
}
function stepSheet(sheet,steps){
  const col=name=>sheet.columns.findIndex(c=>c.label===name);
  const event=col("Event ID"),field=col("Field code"),to=col("To"),details=col("Details");
  return {...sheet,rows:sheet.rows.map(row=>{
    const step=steps.get(row[event]);
    if(!step)return row;
    const key=TrackerCodes.fields.find(f=>f.code===row[field])?.key;
    const copy=row.slice();
    copy[details]=step.summary;
    if(key&&step.changes[key])copy[to]=step.changes[key].to;
    return copy;
  })};
}
const visibleSheets=new WeakMap();
function paintDatabaseRows(){
  const table=$("db-table");if(!table)return;
  const original=currentSheet(),state=sheetSettings(original.name);
  const steps=state.mode==="steps"?new Map(TrackerCodes.timeline(db.logs||[]).map(e=>[String(e.seq),e])):null;
  const sheet=steps?stepSheet(original,steps):original;
  visibleSheets.set(table,sheet);
  const filters=sheet.columns.map((c,i)=>[i,M.norm(state.filters.get(c.label))]).filter(([,term])=>term);
  const rows=[];
  const stepCol=sheet.columns.findIndex(c=>c.label==="Application step");
  const dateCol=sheet.columns.findIndex(c=>c.label==="Time (UTC)");
  const eventCol=sheet.columns.findIndex(c=>c.label==="Event ID"),codeCol=sheet.columns.findIndex(c=>c.label==="Event code");
  const fieldCol=sheet.columns.findIndex(c=>c.label==="Field code"),shown=new Set();
  const noteCol=sheet.columns.findIndex(c=>c.label==="Details");
  function eventNote(row,i){
    return sheet.columns[i].label==="Event type"&&row[codeCol]==="EV09"?row[noteCol]:"";
  }
  sheetOrder(sheet,state).forEach((idx,sortIndex)=>{
    if(sheet.name==="Logs"){
      const date=String(sheet.rows[idx][dateCol]||"").slice(0,10);
      const row=sheet.rows[idx],eventId=row[eventCol];
      if(steps&&(!row[stepCol]||!steps.has(eventId)))return;
      if(state.mode==="fields"&&!row[fieldCol])return;
      if(state.mode==="initial"&&row[codeCol]!=="EV01"&&row[codeCol]!=="EV04")return;
      if(state.mode==="system"&&!/^EV3[0-8]$/.test(row[codeCol]))return;
      if((state.from&&date<state.from)||(state.to&&date>state.to))return;
    }
    if(filters.every(([i,term])=>(sheet.columns[i].label.endsWith(" ID")?M.norm(cellText(sheet.rows[idx][i]))===term:M.norm(cellText(sheet.rows[idx][i])+" "+eventNote(sheet.rows[idx],i)).includes(term)))){
      const eventId=sheet.rows[idx][eventCol];
      if(steps&&shown.has(eventId))return;
      if(steps)shown.add(eventId);
      rows.push([idx,sortIndex+2]);
    }
  });
  state.page=Math.min(state.page,Math.max(0,Math.ceil(rows.length/databasePageSize)-1));
  const start=state.page*databasePageSize,visible=rows.slice(start,start+databasePageSize);
  const markup=visible.map(([idx,number],r)=>`<tr data-db-record="${idx}" data-db-row="${number}"><th scope="row" class="db-row-num">${number}</th>${sheet.rows[idx].map((value,i)=>{
    const label=sheet.columns[i].label;
    const text=cellText(value),brief=text.length>180?text.slice(0,179)+"…":text;
    const empty=sheet.name==="Logs"&&!text&&["Field","From","To"].includes(label);
    const note=eventNote(sheet.rows[idx],i);
    const binding=label==="To"&&sheet.targets?.[idx];
    const content=binding?`<button type="button" tabindex="-1" class="link db-change" data-db-edit="${idx}" aria-label="Change ${esc(TrackerLogFields.label(binding.group,binding.key))} from log ${esc(binding.seq)}">${esc(brief||"Set value")}</button>`:empty?'<span class="minor">—</span>':note?'<span title="'+esc(brief+' · '+note)+'">'+esc(note)+'</span>':esc(brief);
    return `<td tabindex="${r===0&&i===0?0:-1}" data-db-cell="${i}">${content}</td>`;
  }).join("")}</tr>`).join("");
  table.tBodies[0].innerHTML=markup||`<tr><td class="db-empty" colspan="${sheet.columns.length+1}">${sheet.rows.length?"No matching rows.":"No records yet."}</td></tr>`;
  const total=sheet.rows.length,range=rows.length===total?String(total):rows.length+" of "+total;
  $("db-count").textContent=range+(total===1?" row":" rows");
  $("db-filter-label").textContent=filters.length?"Filters ("+filters.length+")":"Filters";
  table.querySelectorAll("[data-db-sort]").forEach(button=>{
    const th=button.closest("th"),sorted=sheet.columns[Number(button.dataset.dbSort)].label===state.sort;
    const direction=sorted?(state.desc?"descending":"ascending"):"none";
    if(sorted)th.setAttribute("aria-sort",direction);else th.removeAttribute("aria-sort");
    button.querySelector(".sort-mark").dataset.order=direction;
  });
  $("db-inspector").hidden=true;$("db-value").textContent="";
  $("db-pager").hidden=rows.length<=databasePageSize;
  $("db-range").textContent=visible.length?`Rows ${start+1}–${start+visible.length} of ${rows.length}`:"";
  $("db-pager").querySelector('[data-db-page="-1"]').disabled=!state.page;
  $("db-pager").querySelector('[data-db-page="1"]').disabled=start+visible.length>=rows.length;
  $("db-scroll").scrollTop=0;
}
function inspectDatabaseCell(cell){
  const sheet=visibleSheets.get($("db-table"))||currentSheet(),row=cell.parentElement,index=Number(cell.dataset.dbCell);
  const old=$("db-table").querySelector('td[tabindex="0"]');
  if(old){old.tabIndex=-1;old.classList.remove("db-selected")}
  cell.tabIndex=0;cell.classList.add("db-selected");
  $("db-address").textContent=TrackerSheets.columnLetter(index)+row.dataset.dbRow+" · "+sheet.columns[index].label;
  $("db-value").textContent=cellText(sheet.rows[Number(row.dataset.dbRecord)][index])||"Empty cell";
  $("db-inspector").hidden=false;
}
function selectDatabaseSheet(name){
  if(!databaseBook().some(s=>s.name===name))return;
  databaseSheet=name;
  const url=new URL(location.href);url.searchParams.set("view","database");url.searchParams.set("sheet",name.toLowerCase());history.replaceState(null,"",url);
  render();
  const tab=$("db-tab-"+name);tab.focus({preventScroll:true});tab.scrollIntoView({block:"nearest",inline:"nearest"});
}
async function exportDatabase(){
  if(!ready||view!=="database")return;
  try{
    if(serverUser&&!(await flushSaves())){notify("Save your changes before exporting.");return}
    const sheets=databaseBook().map(sheet=>{
      const state=sheetSettings(sheet.name);
      const columns=sheet.columns.map(c=>state.widths.has(c.label)?{...c,width:Math.max(8,Math.round((state.widths.get(c.label)-22)/7))}:c);
      return {...sheet,columns,rows:sheetOrder(sheet,state).map(i=>sheet.rows[i])};
    });
    const workbook=crypto.randomUUID();
    if(serverUser){
      const owner=serverUser.id;
      const result=await api({action:"workspaceEvent",userId:owner,operationId:workbook,revision:serverRevision,event:{kind:"export"}});
      if(serverUser?.id!==owner)return;
      db.logs=db.logs.concat(result.logs);databaseBooks.delete(db);
    }else mutate(()=>{},null,{kind:"export",workbook});
    downloadWorkbook(sheets,sheets.findIndex(s=>s.name===databaseSheet),workbook,"job-tracker-"+(serverUser?"":"demo-")+M.localDay());
    refreshVisibleLogs();
  }catch(e){notify(e.message||"The Excel workbook could not be downloaded. Try again.")}
}

document.addEventListener("click",event=>{
  if(view!=="database"||!event.target.closest(".database"))return;
  const target=event.target.closest("button,td[data-db-cell]");
  if(!target)return;
  if(target.dataset.dbSheet){selectDatabaseSheet(target.dataset.dbSheet);return}
  const sheet=currentSheet(),state=sheetSettings(sheet.name);
  if(target.hasAttribute("data-db-edit")){const binding=sheet.targets[Number(target.dataset.dbEdit)];if(binding)openLogFieldForm(binding);return}
  if(target.id==="db-toggle"){
    state.open=!state.open;$("db-filters").hidden=!state.open;if($("log-date-range"))$("log-date-range").hidden=!state.open;$("db-reset").hidden=!state.open;target.setAttribute("aria-expanded",String(state.open));return;
  }
  if(target.id==="db-reset"){
    databaseSettings.delete(sheet.name);sheetSettings(sheet.name).open=true;
    render();$("db-reset").focus({preventScroll:true});return;
  }
  if(target.hasAttribute("data-db-sort")){
    const label=sheet.columns[Number(target.dataset.dbSort)].label;
    state.desc=state.sort===label&&!state.desc;state.sort=label;state.page=0;paintDatabaseRows();return;
  }
  if(target.dataset.dbPage){state.page=Math.max(0,state.page+Number(target.dataset.dbPage));paintDatabaseRows();return}
  if(target.hasAttribute("data-db-cell"))inspectDatabaseCell(target);
});
document.addEventListener("input",event=>{
  if(view!=="database"||!event.target.hasAttribute("data-db-filter"))return;
  const sheet=currentSheet(),state=sheetSettings(sheet.name),col=sheet.columns[Number(event.target.dataset.dbFilter)];
  if(event.target.value)state.filters.set(col.label,event.target.value);else state.filters.delete(col.label);
  state.page=0;paintDatabaseRows();
});
document.addEventListener("keydown",event=>{
  if(view!=="database"||!event.target.closest(".database"))return;
  const tab=event.target.closest("[data-db-sheet]");
  if(tab&&["ArrowLeft","ArrowRight","Home","End"].includes(event.key)){
    event.preventDefault();const sheets=databaseBook(),i=sheets.findIndex(s=>s.name===databaseSheet);
    const next=event.key==="Home"?0:event.key==="End"?sheets.length-1:(i+(event.key==="ArrowLeft"?-1:1)+sheets.length)%sheets.length;
    selectDatabaseSheet(sheets[next].name);return;
  }
  const cell=event.target.closest("td[data-db-cell]");
  if(!cell)return;
  if(event.key==="Enter"||event.key===" "){
    event.preventDefault();const edit=cell.querySelector("[data-db-edit]");if(edit)edit.click();else inspectDatabaseCell(cell);return;
  }
  const row=cell.parentElement;
  let next;
  switch(event.key){
    case "ArrowLeft":next=cell.previousElementSibling;break;
    case "ArrowRight":next=cell.nextElementSibling;break;
    case "ArrowUp":next=row.previousElementSibling?.cells[cell.cellIndex];break;
    case "ArrowDown":next=row.nextElementSibling?.cells[cell.cellIndex];break;
    default:return;
  }
  event.preventDefault();
  if(next?.hasAttribute("data-db-cell")){inspectDatabaseCell(next);next.focus()}
});

document.addEventListener("change",e=>{
  if(view!=="database"||databaseSheet!=="Logs")return;
  const key={"logs-show":"mode","logs-from":"from","logs-to":"to"}[e.target.id];
  if(key){const state=sheetSettings("Logs");state[key]=e.target.value;state.page=0;paintDatabaseRows();}
});
