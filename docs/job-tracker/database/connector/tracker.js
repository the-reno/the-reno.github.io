import {check, fields, iso, value} from './common.js';

const stages = ['Found','Resume Tailored','Application Prepared','Ready to Submit','Submitted','Interview','Offer','Closed'];
const norm = s => s.trim().toLowerCase().replace(/\s+/g,' ');
function link(s) {
  if (!s) return '';
  let u;
  try { u = new URL(value(s,3000)) } catch {}
  check(u && ['https:','http:'].includes(u.protocol) && !u.username && !u.password,422,'Enter a valid web link.');
  return u.href;
}
function date(s) {
  check(typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s) && Number.isFinite(Date.parse(s)) &&
    new Date(s).toISOString().slice(0,10) === s,422,'Use a valid YYYY-MM-DD date.');
  return s;
}
// Never select passwords, session details, contact details, or unrelated account data.
const queries = {
  companies: `SELECT id,name,name AS company,careers_url AS careers_listing_url,login_status,notes,last_checked AS last_checked_at
    FROM companies WHERE user_id=? ORDER BY ordinal`,
  positions: `SELECT p.id,p.company_id,c.name AS company,p.title AS role,p.location,p.salary,p.found,p.posting_url,p.archived
    FROM positions p JOIN companies c ON c.user_id=p.user_id AND c.id=p.company_id WHERE p.user_id=?`,
  applications: `SELECT a.position_id AS id,a.position_id,a.company_label AS company,p.title AS role,p.location,p.salary,
    p.posting_url,a.resume_url,a.status,a.status_date,a.next_step,p.archived
    FROM applications a JOIN positions p ON p.user_id=a.user_id AND p.id=a.position_id
    WHERE a.user_id=? ORDER BY a.ordinal DESC`
};
export async function listTracker(db, uid, name, params) {
  let sql = queries[name];
  const args = [uid];
  if (name === 'positions') {
    if (params.has('company')) {
      sql += ' AND c.name=? COLLATE NOCASE';
      args.push(value(params.get('company'),240,true));
    }
    sql += ' ORDER BY p.ordinal DESC';
  }
  const [acct, rows] = await db.batch([
    db.prepare('SELECT revision FROM accounts WHERE id=?').bind(uid),
    db.prepare(sql).bind(...args)
  ]);
  check(acct.results.length,401,'Account unavailable.');
  return {[name]:rows.results,revision:acct.results[0].revision};
}

// A position has at most one application. Its position_id is also the stable application ID.
// Only the touched rows change. All writes share the website's optimistic revision lock.
export async function writeTracker(db, uid, id, data) {
  fields(data,['company','role','position_id','posting_url','resume_url','status','status_date','next_step','revision','location','salary','description']);
  const isPatch = id !== null;
  check(Object.keys(data).some(k=>k!=='revision'),422,'Provide application details.');
  if (data.position_id !== undefined) {
    check(Number.isSafeInteger(data.position_id) && data.position_id > 0 && (!isPatch || data.position_id === id),
      422,'The position ID must refer to this application.');
  }
  const now = iso(), today = now.slice(0,10), marker = crypto.randomUUID();
  const [heads, companies, positions, apps] = await db.batch([
    db.prepare('SELECT revision,last_id FROM accounts WHERE id=?').bind(uid),
    db.prepare('SELECT id,name FROM companies WHERE user_id=?').bind(uid),
    db.prepare('SELECT id,title,company_id,posting_url,archived FROM positions WHERE user_id=?').bind(uid),
    db.prepare('SELECT position_id,status,status_date,contact_id,submitted FROM applications WHERE user_id=?').bind(uid)
  ]);
  const account = heads.results[0];
  check(account,401,'Account unavailable.');
  const changed = 'The tracker changed. Read it again before retrying.';
  check(data.revision === undefined || data.revision === account.revision,409,changed);
  const p = positions.results.find(row => row.id === (id ?? data.position_id));
  const a = apps.results.find(row => row.position_id === p?.id);
  if (isPatch || data.position_id !== undefined) check(p && (!isPatch || a),404,'Application or position not found.');
  if (!isPatch) check(!a && positions.results.length < 1500 && apps.results.length < 1500,409,'Application already exists or tracker is full.');
  const existing = companies.results.find(c => c.id === p?.company_id);
  const company = value(data.company ?? existing?.name,240,true);
  const role = value(data.role ?? p?.title,700,true);
  const co = companies.results.find(c => norm(c.name) === norm(company));
  if (!isPatch && p) check(co?.id === existing.id && norm(role) === norm(p.title),409,'The position belongs to a different company or role.');
  check(co || companies.results.length < 500,409,'Company limit reached.');
  check(!a?.contact_id || co?.id === p?.company_id,409,'Remove the linked contact on the website before changing company.');
  const url = data.posting_url === undefined ? p?.posting_url || '' : link(data.posting_url);
  if (!isPatch || data.company || data.role || data.posting_url) {
    const dupe = positions.results.find(row => row.id !== p?.id &&
      ((url && row.posting_url === url) || (co?.id === row.company_id && norm(row.title) === norm(role) && (!url || !row.posting_url))));
    check(!dupe,409,'Position already exists. Check positions and applications before retrying.');
  }
  const stage = value(data.status ?? a?.status ?? 'Found',40,true);
  check(stages.includes(stage),422,'Use a tracker status such as Found or Submitted.');
  const when = date(data.status_date ?? (stage === a?.status && a.status_date || today));
  const sub = !a?.submitted && ['Submitted','Interview','Offer'].includes(stage) ? when : a?.submitted || '';
  const cid = co?.id ?? Math.max(0,...companies.results.map(c=>c.id))+1;
  const pid = p?.id ?? account.last_id+1;
  const title = co?.name || company;
  const owned = 'EXISTS(SELECT 1 FROM accounts WHERE id=? AND write_marker=?)';
  const steps = [db.prepare(`UPDATE accounts SET revision=revision+1,write_marker=?,last_id=max(last_id,?),updated_at=?
    WHERE id=? AND revision=? RETURNING revision`).bind(marker,pid,Math.floor(Date.now()/1000),uid,account.revision)];
  const add = (sql,...args) => steps.push(db.prepare(sql+' AND '+owned).bind(...args,uid,marker));
  if (!co) add(`INSERT INTO companies(user_id,id,name,careers_url,login_status,notes,last_checked,ordinal)
    SELECT ?,?,?,'','Not set up','','',COALESCE((SELECT max(ordinal)+1 FROM companies WHERE user_id=?),0) WHERE 1`,uid,cid,company,uid);
  const opt = (k,n) => data[k] === undefined ? null : value(data[k],n);
  const loc = opt('location',400), salary = opt('salary',400), desc = opt('description',180000);
  const resume = data.resume_url === undefined ? null : link(data.resume_url);
  const next = opt('next_step',30000);
  if (!p) add(`INSERT INTO positions(user_id,id,company_id,area,title,location,salary,found,posting_url,description,published,deadline,archived,ordinal)
    SELECT ?,?,?,'',?,?,?,?,?,?,'','',0,COALESCE((SELECT max(ordinal)+1 FROM positions WHERE user_id=?),1) WHERE 1`,
    uid,pid,cid,role,loc || '',salary || '',today,url,desc || '',uid);
  else add(`UPDATE positions SET company_id=?,title=?,posting_url=?,location=COALESCE(?,location),salary=COALESCE(?,salary),
    description=COALESCE(?,description) WHERE user_id=? AND id=?`,cid,role,url,loc,salary,desc,uid,pid);
  if (!a) add(`INSERT INTO applications(user_id,position_id,company_id,company_label,status,status_date,resume_name,resume_url,
    next_step,follow_up,submitted,outcome,contact_id,ordinal)
    SELECT ?,?,?,?,?,?,'',?,?,'',?,'',NULL,COALESCE((SELECT max(ordinal)+1 FROM applications WHERE user_id=?),1) WHERE 1`,
    uid,pid,cid,title,stage,when,resume || '',next || '',sub,uid);
  else add(`UPDATE applications SET company_id=?,company_label=?,status=?,status_date=?,resume_url=COALESCE(?,resume_url),
    next_step=COALESCE(?,next_step),submitted=? WHERE user_id=? AND position_id=?`,cid,title,stage,when,resume,next,sub,uid,pid);
  add(`INSERT INTO activities(user_id,position_id,seq,event_date,details)
    SELECT ?,?,COALESCE((SELECT max(seq)+1 FROM activities WHERE user_id=? AND position_id=?),1),?,? WHERE 1`,
    uid,pid,uid,pid,today,'Connector · '+(a?'Updated':'Added')+' application · '+stage);
  const [result] = await db.batch(steps);
  check(result.results.length,409,changed);
  return {id:pid,position_id:pid,updated:isPatch,revision:result.results[0].revision};
}
