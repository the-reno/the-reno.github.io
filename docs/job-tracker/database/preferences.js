import {logFromRow} from "./journal.js";
import {Problem} from './state.js';

const tableFields={
  positions:['company','position','area','location','stage','found','published','deadline','due'],
  network:['position','area','location','stage','found','published','deadline','due'],
  contacts:['name','title','phone','email']
};
function validTable(key,p){
  if(!Object.hasOwn(tableFields,key)||!p||typeof p!=='object'||Array.isArray(p))return false;
  const fields=tableFields[key],short=v=>typeof v==='string'&&v.length<=512;
  const list=v=>Array.isArray(v)&&v.length<=1500&&v.every(short);
  const dates=['from','to','deadlineFrom','deadlineTo','publishedFrom','publishedTo','dueFrom','dueTo'];
  const allowed=['columns','widths','query','text','archive','companies','stages','areas','sort','sortBy','sortDir',...dates];
  const object=v=>v&&typeof v==='object'&&!Array.isArray(v);
  return Object.keys(p).every(k=>allowed.includes(k)) && list(p.columns)&&p.columns.every(x=>fields.includes(x)) &&
    (!p.widths||object(p.widths)&&Object.entries(p.widths).every(([k,n])=>fields.includes(k)&&Number.isInteger(n)&&n>=32&&n<=1600)) &&
    (!p.text||object(p.text)&&Object.entries(p.text).every(([k,v])=>fields.includes(k)&&short(v))) &&
    ['stages','companies','areas'].every(k=>p[k]==null||list(p[k])) &&
    (!p.query||short(p.query)) && (!p.archive||['all','active','archived'].includes(p.archive)) &&
    (!p.sortBy||fields.includes(p.sortBy)) && (!p.sortDir||['asc','desc'].includes(p.sortDir)) &&
    (!p.sort||['newest','oldest','title','name','company','area','stage','deadline','email'].includes(p.sort)) &&
    dates.every(k=>!p[k]||typeof p[k]==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(p[k]));
}
export async function savePreference(db,session,body,now){
  if(!session||body.userId!==session.user_id)throw new Problem(401,'Please sign in again.');
  const uid=session.user_id,owns='EXISTS(SELECT 1 FROM sessions WHERE token_hash=? AND user_id=? AND expires_at>?)';
  let stmt;
  if(body.key==='theme'&&['dark','white'].includes(body.value)){
    stmt=db.prepare(`INSERT INTO account_preferences(user_id,theme) SELECT ?,? WHERE ${owns}
      ON CONFLICT(user_id) DO UPDATE SET theme=excluded.theme RETURNING theme`)
      .bind(uid,body.value,session.token_hash,uid,now);
  }else if(validTable(body.key,body.value)&&JSON.stringify(body.value).length<=32000){
    stmt=db.prepare(`INSERT INTO account_table_preferences(user_id,view,settings) SELECT ?,?,? WHERE ${owns}
      ON CONFLICT(user_id,view) DO UPDATE SET settings=excluded.settings RETURNING view`)
      .bind(uid,body.key,JSON.stringify(body.value),session.token_hash,uid,now);
  }else throw new Problem(422,'Choose a valid preference.');
  const theme=body.key==="theme",value=theme?body.value:JSON.stringify(body.value);
  const prior=theme?"coalesce((SELECT theme FROM account_preferences WHERE user_id=?),'dark')":
    "(SELECT settings FROM account_table_preferences WHERE user_id=? AND view=?)";
  const priorArgs=theme?[uid]:[uid,body.key];
  const at=new Date().toISOString(),label=theme?"Appearance changed":"Table preferences changed";
  const log=db.prepare(`INSERT INTO logs(user_id,seq,type,summary,step,occurred_at,recorded_at,changes,source_code,event_code,entity_code)
    SELECT ?,coalesce((SELECT max(seq) FROM logs WHERE user_id=?),0)+1,?,?,0,?,?,json_object(?,json_object('from',previous,'to',?)),'SR01',?,?
    FROM (SELECT ${prior} AS previous) WHERE previous IS NOT ? AND ${owns} RETURNING *`)
    .bind(uid,uid,label,theme?label:body.key+" table settings updated",at,at,body.key,value,theme?"EV33":"EV34",theme?"ET05":"ET04",...priorArgs,value,session.token_hash,uid,now);
  const [logs,saved]=await db.batch([log,stmt]);
  if(!saved.results.length)throw new Problem(401,'Please sign in again.');
  return {saved:true,logs:logs.results.map(logFromRow)};
}
