/* Shared records and filters for the tracker. */
(function (root) {
  "use strict";
  const stages = root.TrackerCodes.definitions.statuses.map(([,label])=>label);
  const badge = ["mapped","found","resume","prepared","ready","submitted","interview","offer","closed"];
  const defaultPrefs = () => ({stages:null,companies:null,areas:null,query:"",from:"",to:"",
    columns:["company","stage","found"],sort:"newest",deadlineFrom:"",deadlineTo:"",archive:"all",widths:{},text:{},publishedFrom:"",publishedTo:"",dueFrom:"",dueTo:""});
  const copy = x => JSON.parse(JSON.stringify(x));
  const clean = s => String(s ?? "").trim();
  const norm = s => clean(s).normalize("NFKD").replace(/[\u0300-\u036f]/g,"").replace(/\s+/g," ").toLowerCase();
  const id = prefix => prefix+"-"+(root.crypto?.randomUUID?.() || Date.now().toString(36)+Math.random().toString(36).slice(2));
  function localDay(value=new Date()) {
    return [value.getFullYear(),String(value.getMonth()+1).padStart(2,"0"),String(value.getDate()).padStart(2,"0")].join("-");
  }
  function validDay(value) {
    if (!value) return true;
    if (!/^\d{4}-\d\d-\d\d$/.test(value)) return false;
    const stamp=Date.parse(value);
    return Number.isFinite(stamp) && new Date(stamp).toISOString().slice(0,10)===value;
  }
  function url(value) {
    const text=clean(value);
    if (!text) return "";
    let parsed;
    try { parsed=new URL(text.includes("://")?text:"https://"+text) } catch {}
    if (!parsed || !["http:","https:"].includes(parsed.protocol) || parsed.username || parsed.password || !parsed.hostname.includes("."))
      throw Error("Enter a valid web address.");
    return parsed.href;
  }
  function linkIdentity(value) {
    if(!value) return "";
    const parsed=new URL(value);
    if (/^#(?:apply|overview|description|details)$/i.test(parsed.hash)) parsed.hash="";
    for(const name of [...parsed.searchParams.keys()]) if(/^utm_|^(ref|source)$/i.test(name)) parsed.searchParams.delete(name);
    parsed.searchParams.sort();
    return parsed.href.replace(/\/$/,"");
  }
  function emptyWorkspace() {
    return {version:1,companies:[],contacts:[],positions:[],applications:[],prefs:defaultPrefs(),theme:"dark"};
  }
  function sampleWorkspace(kind="alex") {
    const w=emptyWorkspace();
    if(!["alex","jordan","guest"].includes(kind)) return w;
    w.companies=[
      ["north","Northbridge Bank","Corporate banking and capital markets. Follow the New York markets and treasury teams."],
      ["atlas","Atlas North","Investment management and portfolio analytics across public markets."],
      ["cedar","Cedar & Finch","Financial advisory with teams in corporate treasury and risk."],
      ["harbor","Harborline Capital","Capital markets, credit, and corporate finance."],
      ["alder","Alder Group","A diversified group with a central treasury team."]
    ].map(([key,name,notes])=>({id:key,name,notes,url:""}));
    w.contacts=[
      ["maya","north","Maya Ortiz","Talent Acquisition","maya@northbridge.example","+1 212 555 0104"],
      ["sam","north","Sam Ellis","Director, Corporate Sales","sam@northbridge.example",""],
      ["ben","atlas","Ben Park","Treasury Manager","ben@atlas.example","+1 201 555 0112"],
      ["aria","cedar","Aria Bell","Recruiter","aria@cedar.example",""],
      ["eli","harbor","Eli Grant","Portfolio Manager","eli@harborline.example",""],
      ["lea","alder","Lea Kim","Head of Treasury","lea@alder.example",""]
    ].map(([key,companyId,name,title,email,phone])=>({id:key,companyId,name,title,email,phone}));
    const rows=[
      ["p1","north","Corporate FX Sales, VP","Global Markets","New York, NY","2026-12-08","Interview","maya","Prepare two client hedging examples for the hiring manager.","2026-12-11","Advise corporate clients on FX exposure and hedging strategies. Work with trading and relationship managers to price solutions and develop the client portfolio."],
      ["p2","atlas","Treasury Analyst","Treasury","Jersey City, NJ","2026-12-07","Mapped","","","","Monitor daily liquidity, prepare cash forecasts, and support the treasury team’s funding decisions."],
      ["p3","cedar","Rates Sales Associate","Global Markets","New York, NY","2026-12-06","Submitted","aria","Follow up with the recruiter.","2026-12-14","Support interest rate hedging for corporate clients. Prepare market updates and coordinate execution with the trading desk."],
      ["p4","harbor","Liquidity Risk Manager","Risk","Newark, NJ","2026-12-05","Resume Tailored","eli","Review the liquidity stress-testing examples.","2026-12-12","Lead liquidity risk monitoring, challenge funding assumptions, and communicate stress-test results."],
      ["p5","alder","Treasury Manager","Treasury","Morristown, NJ","2026-12-04","Found","lea","Compare the role with the treasury leadership brief.","","Manage cash forecasting, banking relationships, and financial risk for the corporate treasury team."],
      ["p6","north","Credit Portfolio Analyst","Risk","New York, NY","2026-12-03","Mapped","","","","Monitor corporate exposures, assess portfolio concentration, and prepare credit reviews."],
      ["p7","atlas","Portfolio Strategist","Investments","New York, NY","2026-12-02","Interview","ben","Prepare for the portfolio case discussion.","2026-12-15","Translate macro views into portfolio proposals and explain allocation decisions to clients."],
      ["p8","cedar","Senior FP&A Analyst","Finance","Hoboken, NJ","2026-12-01","Application Prepared","aria","Review the completed application.","","Develop the operating forecast and support business planning with financial analysis."],
      ["p9","harbor","Capital Markets Associate","Global Markets","New York, NY","2026-11-30","Submitted","eli","Check the application portal.","2026-12-16","Support debt origination, capital structure analysis, and transaction execution."],
      ["p10","alder","FX Risk Analyst","Treasury","Morristown, NJ","2026-11-28","Mapped","","","","Measure currency exposures and help execute the corporate hedging program."],
      ["p11","north","Funding Associate","Treasury","New York, NY","2026-11-24","Offer","sam","Review the written offer.","2026-12-11","Analyze funding alternatives and work with the asset-liability management team."],
      ["p12","atlas","Investment Analyst","Investments","Jersey City, NJ","2026-11-20","Closed","ben","","","Research portfolio holdings and prepare investment committee materials."]
    ];
    for(const [pid,cid,title,area,location,found,stage,contactId,nextStep,followUp,description] of rows) {
      const firm=w.companies.find(c=>c.id===cid);
      w.positions.push({id:pid,companyId:cid,title,area,location,found,salary:"",url:"",deadline:"",description});
      if(stage==="Mapped"){
        w.applications.push({id:"app-"+pid,positionId:pid,stage,updated:found,history:[]});
        continue;
      }
      const updated=pid==="p1"?"2026-12-10":found;
      const history=[{at:found,text:"Position saved at "+firm.name+"."},{at:found,text:"Application started."}];
      if(stage!=="Found")history.push({at:updated,text:"Stage set to "+stage+"."});
      w.applications.push({id:"app-"+pid,positionId:pid,stage,updated,contactId,nextStep,followUp,history,outcome:stage==="Closed"?"Not selected":""});
    }
    if(kind==="jordan"){
      const allowed=new Set(["cedar","alder"]);
      w.companies=w.companies.filter(c=>allowed.has(c.id));
      w.contacts=w.contacts.filter(c=>allowed.has(c.companyId));
      w.positions=w.positions.filter(p=>allowed.has(p.companyId));
      w.applications=w.applications.filter(a=>w.positions.some(p=>p.id===a.positionId));
    }
    w.logs=root.TrackerJournal.sampleLogs(w);
    return w;
  }
  const company=(w,id)=>w.companies.find(c=>c.id===id);
  const application=(w,id)=>w.applications.find(a=>a.positionId===id);
  const position=(w,id)=>w.positions.find(p=>p.id===id);
  const stageOf=(w,id)=>application(w,id)?.stage||"Mapped";
  const areaOf=p=>p.area||"Unspecified";
  function recordId(w,prefix){return Number.isSafeInteger(w.lastId)?String(++w.lastId):id(prefix)}
  function saveCompany(w,data,editing=null) {
    const name=clean(data.name);
    if(!name)throw Error("Enter a company name.");
    const same=w.companies.find(c=>norm(c.name)===norm(name));
    if(same && (!editing||same.id!==editing)){
      if(editing)throw Error("Another company already uses this name.");
      return {record:same,existing:true};
    }
    const record=editing?company(w,editing):{id:recordId(w,"c")};
    if(!record)throw Error("Choose an existing company.");
    Object.assign(record,{name,url:url(data.url),notes:clean(data.notes),login:clean(data.login),lastChecked:clean(data.lastChecked)});
    if(!editing)w.companies.push(record);
    return {record,existing:false};
  }
  function saveContact(w,data,editing=null) {
    const name=clean(data.name),email=clean(data.email);
    if(!name||!company(w,data.companyId))throw Error("Choose a company and enter the contact’s name.");
    if(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw Error("Check the email address.");
    const match=w.contacts.find(c=>c.id!==editing&&c.companyId===data.companyId&&
      (email&&norm(c.email)===norm(email)||!email&&!c.email&&norm(c.name)===norm(name)&&norm(c.title)===norm(data.title)));
    if(match){if(editing)throw Error("This contact already exists at this company.");return {record:match,existing:true}}
    const item=editing?w.contacts.find(c=>c.id===editing):{id:recordId(w,"person")};
    if(!item)throw Error("Choose an existing contact.");
    if(editing&&item.companyId!==data.companyId&&w.applications.some(a=>a.contactId===editing))
      throw Error("This contact is linked to a position at the current company. Update the position’s contact before moving them.");
    Object.assign(item,{name,email,companyId:data.companyId,title:clean(data.title),phone:clean(data.phone)});
    if(!editing)w.contacts.push(item);
    return {record:item,existing:false};
  }
  function savePosition(w, data, editing=null) {
    const name=clean(data.company), title=clean(data.title);
    if(!name || !title) throw Error("Enter the company and position title.");
    const found=data.found || localDay(), deadline=clean(data.deadline), published=clean(data.published);
    if(![found,deadline,published].every(validDay)) throw Error("Choose valid posting dates.");
    const address=url(data.url), requisition=clean(data.requisition), firm=w.companies.find(c=>norm(c.name)===norm(name));
    const candidates=w.positions.filter(p=>p.id!==editing && p.companyId===firm?.id);
    const sameId=candidates.filter(p=>
      (requisition && p.requisition && norm(requisition)===norm(p.requisition)) ||
      (address && p.url && !(requisition && p.requisition && norm(p.requisition)!==norm(requisition)) && linkIdentity(address)===linkIdentity(p.url)));
    const matches=sameId.length?sameId:candidates.filter(p=>norm(p.title)===norm(title) &&
      !(p.requisition && requisition && norm(p.requisition)!==norm(requisition)) && !(p.url && address));
    if(matches.length>1) throw Error("Several openings match. Choose the existing position or enter its official link or requisition number.");
    const fields={title,found,deadline,published,url:address,requisition,description:clean(data.description),
      area:clean(data.area),location:clean(data.location),salary:clean(data.salary),fitNotes:clean(data.fitNotes)};
    if(matches.length){
      if(editing) throw Error("These details match another position at this company.");
      const record=matches[0];
      for(const [key,value] of Object.entries(fields)) if(!record[key] && value) record[key]=value;
      return {record,existing:true};
    }
    const owner=firm || saveCompany(w,{name}).record;
    const record=editing?position(w,editing):{id:recordId(w,"p"),archived:false};
    if(!record) throw Error("Choose an existing position.");
    if(record.companyId && record.companyId!==owner.id){
      const linked=application(w,record.id);
      if(linked) linked.contactId="";
    }
    Object.assign(record,fields,{companyId:owner.id});
    if(!editing) w.positions.push(record);
    return {record,existing:false};
  }
  function startApplication(w, positionId, stage="Found", outcome="") {
    if(!position(w,positionId)) throw Error("Choose an existing position.");
    const known=application(w,positionId);
    if(known) return {record:known,existing:true};
    if(!stages.includes(stage)) throw Error("Choose an application stage.");
    if(stage==="Closed" && !clean(outcome)) throw Error("Choose a closing outcome.");
    const today=localDay();
    const record={id:id("a"),positionId,stage,updated:today,contactId:"",nextStep:"",followUp:"",
      outcome:stage==="Closed"?clean(outcome):"",submitted:stage==="Submitted"?today:"",
      history:[{at:today,text:"Application started at "+stage+(stage==="Closed"?" · "+outcome:"")+"."}]};
    w.applications.push(record);
    return {record,existing:false};
  }
  function updateApplication(w,positionId,data) {
    const a=application(w,positionId),p=position(w,positionId);
    if(!a || !p) throw Error("Start the application first.");
    const values={...a,...data};
    if(!stages.includes(values.stage)) throw Error("Choose an application stage.");
    const contactId=values.contactId||"",followUp=clean(values.followUp),nextStep=clean(values.nextStep);
    if(contactId && !w.contacts.some(c=>c.id===contactId && c.companyId===p.companyId)) throw Error("Choose a contact at this company.");
    if(!validDay(followUp)) throw Error("Choose a valid follow-up date.");
    const changed=a.stage!==values.stage,today=localDay(),outcome=values.stage==="Closed"?clean(values.outcome):"";
    if(changed && values.stage==="Closed" && !outcome) throw Error("Choose a closing outcome.");
    const resumeUrl=url(values.resumeUrl),submitted=clean(values.submitted) || (changed && values.stage==="Submitted"?today:"");
    if(!validDay(submitted)) throw Error("Choose a valid submission date.");
    const fields={stage:values.stage,contactId,followUp,nextStep,outcome,resumeUrl,submitted};
    if(Object.entries(fields).every(([key,v])=>(a[key]||"")===v)) return a;
    Object.assign(a,fields,{updated:today});
    a.history.push({at:today,text:changed?"Stage set to "+values.stage+(outcome?" · "+outcome:"")+".":"Application details updated."});
    return a;
  }
  const collator=new Intl.Collator("en",{sensitivity:"base",numeric:true});
  function sortSpec(prefs){
    if(prefs.sortBy)return {field:prefs.sortBy,direction:prefs.sortDir==="desc"?"desc":"asc"};
    const old=prefs.sort||"newest";
    const fields={newest:"found",oldest:"found",title:"position"};
    return {field:fields[old]||old,direction:old==="newest"?"desc":"asc"};
  }
  function sortedRows(rows,prefs,value,label){
    const {field,direction}=sortSpec(prefs),sign=direction==="asc"?1:-1;
    return rows.sort((a,b)=>{
      const av=value(a,field),bv=value(b,field);
      // Undated records and missing contact details belong at the end in either direction.
      if(Boolean(av)!==Boolean(bv))return av?-1:1;
      const order=field==="stage"?stages.indexOf(av)-stages.indexOf(bv):collator.compare(av||"",bv||"");
      return sign*order||collator.compare(label(a),label(b))||collator.compare(a.id,b.id);
    });
  }
  function containsWords(value,query){
    const text=norm(value);
    return norm(query).split(" ").filter(Boolean).every(term=>text.includes(term));
  }
  function inRange(value,from,to){
    if(!from&&!to)return true;
    return !!value&&(!from||value>=from)&&(!to||value<=to);
  }
  function filteredContacts(w,prefs,companyId){
    function value(p,field){return field==="phone"?(p.phone||"").replace(/\D/g,""):p[field]||""}
    const rows=w.contacts.filter(p=>p.companyId===companyId &&
      containsWords([p.name,p.title,p.phone,p.email].join(" "),prefs.query) &&
      ["name","title","phone","email"].every(f=>{
        const query=prefs.text?.[f]||"";
        return f==="phone"&&/\d/.test(query)?value(p,f).includes(query.replace(/\D/g,"")):containsWords(p[f],query);
      }));
    return sortedRows(rows,prefs,value,p=>p.name);
  }
  function filteredPositions(w,prefs=w.prefs,companyId){
    const companies=new Map(w.companies.map(c=>[c.id,c.name]));
    const apps=new Map(w.applications.map(a=>[a.positionId,a]));
    function value(p,field){
      if(field==="position")return p.title;
      if(field==="company")return companies.get(p.companyId);
      if(field==="stage")return apps.get(p.id)?.stage||"Mapped";
      if(field==="due")return apps.get(p.id)?.followUp;
      return p[field];
    }
    const matches=(group,key)=>!Array.isArray(group)||group.includes(key);
    const rows=w.positions.filter(p=>{
      if(companyId&&p.companyId!==companyId)return false;
      if(!matches(prefs.stages,value(p,"stage"))||!matches(prefs.companies,p.companyId)||!matches(prefs.areas,areaOf(p)))return false;
      if(!inRange(p.found,prefs.from,prefs.to)||!inRange(p.deadline,prefs.deadlineFrom,prefs.deadlineTo)||
        !inRange(p.published,prefs.publishedFrom,prefs.publishedTo)||!inRange(value(p,"due"),prefs.dueFrom,prefs.dueTo))return false;
      if(prefs.archive==="active"&&p.archived||prefs.archive==="archived"&&!p.archived)return false;
      if(!containsWords(p.title,prefs.text?.position)||!containsWords(p.location,prefs.text?.location))return false;
      return !prefs.query||containsWords([value(p,"company"),p.title,p.area,p.location,p.description,p.requisition,p.fitNotes,value(p,"stage"),apps.get(p.id)?.nextStep].join(" "),prefs.query);
    });
    return sortedRows(rows,prefs,value,p=>p.title);
  }
  function parsePosting(raw){
    const lines=raw.split(/\r?\n/).map(clean).filter(Boolean),result={};
    const fields={"position":"title","job title":"title","role":"title","title":"title","company":"company","employer":"company",
      "location":"location","area":"area","department":"area","salary":"salary","deadline":"deadline","published":"published","date posted":"published","requisition":"requisition","job id":"requisition","req id":"requisition","posting link":"url","url":"url"};
    for(const line of lines){
      const m=line.match(/^([^:]{2,18}):\s*(.+)$/);
      if(m && fields[norm(m[1])])result[fields[norm(m[1])]]=m[2].trim();
    }
    const first=lines[0]||"";
    if(!result.title&&first.length>2&&first.length<95&&!first.includes(":")&&!/[.!?]$/.test(first)){
      const at=first.match(/^(.+?)\s+at\s+(.+)$/i);result.title=at?at[1]:first;
      if(at&&!result.company)result.company=at[2];
    }
    for(const key of ["published","deadline"]) if(result[key]&&!validDay(result[key])) delete result[key];
    return result;
  }
  const model={stages,badge,defaultPrefs,copy,clean,norm,id,localDay,validDay,url,linkIdentity,emptyWorkspace,sampleWorkspace,company,application,position,stageOf,areaOf,
    saveCompany,saveContact,savePosition,startApplication,updateApplication,sortSpec,filteredContacts,filteredPositions,parsePosting};
  root.TrackerModel=model;
  if(typeof module!=="undefined"&&module.exports)module.exports=model;
})(globalThis);
