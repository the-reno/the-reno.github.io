import {check, fields, iso, value} from './common.js';

const columns = 'id,tag,body,status,created_at,picked_up_at,reply,replied_at';
const uuid = s => typeof s==='string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(s);
const found = row => { check(row,404,'Message not found.'); return row };

export async function queue(db, uid, data) {
  fields(data,['body','tag','request_id']);
  const body = value(data.body,16000,true), tag = value(data.tag ?? 'chat',60);
  const id = data.request_id ?? crypto.randomUUID();
  check(uuid(id),422,'Invalid request ID.');
  const [,{results}] = await db.batch([
    db.prepare(`INSERT INTO inbox_messages(user_id,request_id,tag,body,created_at)
      VALUES(?,?,?,?,?) ON CONFLICT(user_id,request_id) DO NOTHING`).bind(uid,id,tag,body,iso()),
    db.prepare(`SELECT `+columns+` FROM inbox_messages WHERE user_id=? AND request_id=?`).bind(uid,id)
  ]);
  const message = results[0];
  check(message?.body===body && message.tag===tag,409,'That request was already sent.');
  return {id:message.id,status:message.status,message};
}
export async function listMessages(db, uid, params, ai) {
  const input = params.get('status'), state = input==='new'?'queued':input==='in-progress'?'picked_up':input;
  check(!state || ['queued','picked_up','replied'].includes(state),422,'Invalid message status.');
  const args=[uid];
  let sql = 'SELECT '+columns+' FROM inbox_messages WHERE user_id=?';
  if (state) { sql+=' AND status=?'; args.push(state) }
  const asc = ai && (state==='queued'||state==='picked_up');
  const cursor = params.get(asc?'after':'before');
  if (cursor!==null) {
    check(/^[1-9]\d*$/.test(cursor) && Number.isSafeInteger(+cursor),422,'Invalid cursor.');
    sql += asc ? ' AND id>?' : ' AND id<?'; args.push(+cursor);
  }
  const list = db.prepare(sql+' ORDER BY id '+(asc?'ASC':'DESC')+' LIMIT 41').bind(...args);
  const [page,stamp] = ai ? [await list.all()] : await db.batch([list,
    db.prepare(`SELECT max(id) AS latest,max(coalesce(replied_at,picked_up_at,created_at)) AS changed
      FROM inbox_messages WHERE user_id=?`).bind(uid)]);
  const rows = page.results.slice(0,40);
  return {messages:asc?rows:rows.reverse(),more:page.results.length>40,cursor:stamp?.results[0]};
}
export async function pickUp(db, uid, id) {
  const [,row] = await db.batch([
    db.prepare(`UPDATE inbox_messages SET status='picked_up',picked_up_at=? WHERE user_id=? AND id=? AND status='queued'`).bind(iso(),uid,id),
    db.prepare('SELECT '+columns+' FROM inbox_messages WHERE user_id=? AND id=?').bind(uid,id)
  ]);
  return {message:found(row.results[0])};
}
export async function reply(db, uid, id, data) {
  fields(data,['reply','status']);
  const text = value(data.reply,16000,true);
  const status = data.status ?? 'replied';
  check(['replied','in-progress'].includes(status),422,'Use replied or in-progress.');
  const next = status==='replied'?'replied':'picked_up';
  const [,row] = await db.batch([
    db.prepare(`UPDATE inbox_messages SET status=?,reply=?,replied_at=? WHERE user_id=? AND id=? AND status='picked_up'`)
      .bind(next,text,iso(),uid,id),
    db.prepare('SELECT status,reply FROM inbox_messages WHERE user_id=? AND id=?').bind(uid,id)
  ]);
  const m=found(row.results[0]);
  check(m.status!=='queued',409,'Read this message before replying.');
  check(m.status===next && m.reply===text,409,'A final reply already exists.');
  return {id,status:next};
}
// A concurrent new message or reply requires another confirmation before clearing.
export async function clear(db, uid, data) {
  fields(data,['latest','changed']);
  check(Number.isSafeInteger(data.latest) && typeof data.changed==='string');
  const result = await db.prepare(`DELETE FROM inbox_messages WHERE user_id=?
    AND (SELECT max(id) FROM inbox_messages WHERE user_id=?)=?
    AND (SELECT max(coalesce(replied_at,picked_up_at,created_at)) FROM inbox_messages WHERE user_id=?)=?
    RETURNING id`).bind(uid,uid,data.latest,uid,data.changed).all();
  check(result.results.length,409,'Chat changed. Refresh and review the latest messages first.');
  return {cleared:true};
}
