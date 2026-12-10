// Translate the existing tracker format at the API boundary. Only these fields reach D1.
export class Problem extends Error {
  constructor(status,message){super(message);this.status=status}
}
const check=(ok,message='Check the tracker data and try again.')=>{if(!ok)throw new Problem(422,message)};
const id=v=>{check(Number.isSafeInteger(v)&&v>0&&v<2**42);return v};
function str(v,max=400,required=false){
  if(v==null)v='';
  check(typeof v==='string'&&!v.includes('\0')&&v.length<=max&&(!required||v.trim()),
    'A field is missing or too long. Check the position, company and contact details.');
  return v;
}
function date(v){
  const d=str(v,10);
  check(!d||(/^\d{4}-\d{2}-\d{2}$/.test(d)&&!isNaN(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d),'Enter a valid date.');
  return d;
}
function url(v){
  if(!v)return '';
  v=str(v,3000);
  let u;try{u=new URL(v)}catch{}
  check(u&&['https:','http:'].includes(u.protocol)&&!u.username&&!u.password,'Check the links. Only web addresses are supported.');
  return v;
}
function list(v,max){
  check(Array.isArray(v)&&v.length<=max,'This tracker is too large to save in a single update.');
  return v;
}
const statuses=['Found','Resume Tailored','Application Prepared','Ready to Submit','Submitted','Interview','Offer','Closed'];
function normalize(s) {
  check(s && s.records && typeof s.records==='object');
  const rows={companies:[],contacts:[],positions:[],applications:[],activities:[],position_details:[]};
  const co=new Set(),people=new Map(),jobs=new Map(),applied=new Map();
  let last=0;
  for(const x of list(s.companies,500)){
    check(x&&!co.has(id(x.id)));co.add(x.id);last=Math.max(last,x.id);
    rows.companies.push([x.id,str(x.name,240,true),url(x.url),str(x.login,40),str(x.notes,30000),str(x.last_checked,60),rows.companies.length]);
    for(const p of list(x.contacts,500)){
      check(p&&!people.has(id(p.id)));people.set(p.id,x.id);last=Math.max(last,p.id);
      rows.contacts.push([p.id,x.id,str(p.name,240,true),str(p.position),str(p.phone,80),str(p.email,320),rows.contacts.length]);
    }
  }
  for(const a of list(s.applications,1500)){
    check(Array.isArray(a)&&!applied.has(id(a[14]))&&statuses.includes(a[7]));
    applied.set(a[14],a);
  }
  for(const p of list(s.positions,1500)){
    check(Array.isArray(p)&&p.length===9&&co.has(id(p[0]))&&!jobs.has(id(p[8])));
    const key=p[8],r=s.records[key],a=applied.get(key);
    check(r&&r.id===key);last=Math.max(last,key);jobs.set(key,p);
    if(s.detailsVersion===1&&(r.requisition||r.fitNotes))rows.position_details.push([key,str(r.requisition,150),str(r.fitNotes,8000)]);
    rows.positions.push([key,p[0],str(p[1]),str(p[2],700,true),str(p[3]),str(p[4]),date(p[5]),url(p[7]),
      str(r.description,180000),date(a?a[5]:r.published),date(a?a[6]:r.deadline),r.archived?1:0,s.positions.length-rows.positions.length]);
  }
  for(const [key,a] of applied){
    const p=jobs.get(key),r=s.records[key];
    check(p&&r&&(!r.contact||people.get(id(r.contact))===p[0]),'Select a contact at this company.');
    rows.applications.push([key,p[0],str(a[0],240,true),a[7],date(a[8]),str(a[11],600),url(a[12]),str(a[13],30000),
        date(r.due),date(r.submitted),str(r.outcome,120),r.contact||null,applied.size-rows.applications.length]);
    const logs=list(r.history,1500);
    logs.forEach((h,i)=>{check(Array.isArray(h));rows.activities.push([key,logs.length-i,date(h[0]),str(h[1],32000,true)])});
  }
  check(rows.contacts.length<=2500&&rows.activities.length<=12000);
  return {rows,last:Math.max(last,s.lastId?id(s.lastId):0)};
}
function inflate(account, companies, contacts, positions, applications, activities, details){
  const state={companies:[],positions:[],applications:[],records:{},lastId:account.last_id};
  const co=new Map(),pos=new Map();
  for(const c of companies){
    const x={id:c.id,name:c.name,url:c.careers_url,login:c.login_status,notes:c.notes,last_checked:c.last_checked,contacts:[],count:0};
    co.set(c.id,x);state.companies.push(x);
  }
  for(const p of contacts)co.get(p.company_id).contacts.push({id:p.id,name:p.name,position:p.position,phone:p.phone,email:p.email});
  for(const p of positions){
    const x=[p.company_id,p.area,p.title,p.location,p.salary,p.found,null,p.posting_url,p.id];
    pos.set(p.id,x);state.positions.push(x);if(!p.archived)co.get(p.company_id).count++;
    state.records[p.id]={id:p.id,description:p.description,contact:'',published:p.published,deadline:p.deadline,due:'',submitted:'',outcome:'',archived:!!p.archived,history:[]};
  }
  for(const a of applications){
    const key=a.position_id,p=pos.get(key),r=state.records[key];
    p[6]=a.status;
    Object.assign(r,{contact:a.contact_id||'',due:a.follow_up,submitted:a.submitted,outcome:a.outcome});
    state.applications.push([a.company_label,p[1],p[2],p[3],p[5],r.published,r.deadline,a.status,a.status_date,p[4],p[7],a.resume_name,a.resume_url,a.next_step,key]);
  }
  for(const h of activities)state.records[h.position_id].history.push([h.event_date,h.details]);
  for(const p of details){const r=state.records[p.position_id];if(p.requisition)r.requisition=p.requisition;if(p.fit_notes)r.fitNotes=p.fit_notes}
  return state;
}

// SQL identifiers below are fixed. Values come only from bound parameters.
const layout=[
 ['companies','id name careers_url login_status notes last_checked ordinal','ordinal',1],
 ['contacts','id company_id name position phone email ordinal','ordinal',1],
 ['positions','id company_id area title location salary found posting_url description published deadline archived ordinal','ordinal DESC',1],
 ['applications','position_id company_id company_label status status_date resume_name resume_url next_step follow_up submitted outcome contact_id ordinal','ordinal DESC',1],
 ['activities','position_id seq event_date details','position_id,seq DESC',2],
 ['position_details','position_id requisition fit_notes','position_id',1]
];
export async function loadAccount(db,session){
  const uid=session.user_id;
  const [head,appearance,tables,...sets]=await db.batch([
    db.prepare('SELECT username,revision,last_id FROM accounts WHERE id=?').bind(uid),
    db.prepare('SELECT theme FROM account_preferences WHERE user_id=?').bind(uid),
    db.prepare('SELECT view,settings FROM account_table_preferences WHERE user_id=?').bind(uid),
    ...layout.map(([table,,order])=>db.prepare(`SELECT * FROM ${table} WHERE user_id=? ORDER BY ${order}`).bind(uid))
  ]);
  const a=head.results[0];
  if(!a)throw new Problem(401,'Sign in again.');
  return {user:{id:uid,username:a.username},revision:a.revision,preferences:{theme:appearance.results[0]?.theme||"dark",tables:Object.fromEntries(tables.results.map(r=>[r.view,JSON.parse(r.settings)]))},state:inflate(a,...sets.map(s=>s.results))};
}
function statements(db,uid,marker,table,names,keys,rows){
  const cols=names.split(' '), pk=cols.slice(0,keys),others=cols.slice(keys);
  const values=cols.map((_,i)=>`json_extract(j.value,'$[${i}]')`);
  const update=others.map(k=>k+'=excluded.'+k).join(',');
  const changed=others.map(k=>table+'.'+k+' IS NOT excluded.'+k).join(' OR ');
  const owns='EXISTS(SELECT 1 FROM accounts WHERE id=? AND write_marker=?)';
  const ins=`INSERT INTO ${table} (user_id,${cols.join(',')})
    SELECT ?,${values.join(',')} FROM json_each(?) AS j WHERE ${owns}
    ON CONFLICT(user_id,${pk.join(',')}) DO UPDATE SET ${update} WHERE ${changed}`;
  const del=`DELETE FROM ${table} WHERE user_id=? AND ${owns} AND (${pk.join(',')}) NOT IN
    (SELECT ${values.slice(0,keys).join(',')} FROM json_each(?) AS j)`;
  return [db.prepare(ins).bind(uid,JSON.stringify(rows),uid,marker),
    db.prepare(del).bind(uid,uid,marker,JSON.stringify(rows.map(row=>row.slice(0,keys))))];
}
export async function saveAccount(db,session,body,now){
  if(body.userId!==session.user_id)throw new Problem(401,'The account changed. Reload to sign in again.');
  check(Number.isSafeInteger(body.revision)&&body.revision>=0);
  const uid=session.user_id,{rows,last}=normalize(body.state),marker=crypto.randomUUID();
  // The conditional UPDATE grants the rest of this atomic batch permission to write.
  // A competing tab with an older revision cannot change any row.
  const lock=db.prepare(`UPDATE accounts SET revision=revision+1, write_marker=?, last_id=?, updated_at=?
    WHERE id=? AND revision=? AND EXISTS
    (SELECT 1 FROM sessions WHERE token_hash=? AND user_id=? AND expires_at>?) RETURNING revision`)
    .bind(marker,last,now,uid,body.revision,session.token_hash,uid,now);
  const pairs=layout.filter(([table])=>table!=="position_details"||body.state.detailsVersion===1).map(([name,cols,,keys])=>statements(db,uid,marker,name,cols,keys,rows[name]));
  const [write]=await db.batch([lock,...pairs.map(p=>p[0]),...pairs.reverse().map(p=>p[1])]);
  if(!write.results.length)throw new Problem(409,'A newer copy was saved elsewhere. Download your unsaved changes before reloading.');
  return {revision:write.results[0].revision};
}

