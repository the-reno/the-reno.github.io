// Read-only archive. No legacy messages are sent to the Connector.
import {Problem} from './state.js';
const PAGE=40;
export async function history(db,session,body,now){
  if(!session||body.userId!==session.user_id)throw new Problem(401,'Reload and sign in again.');
  const before=body.before??Number.MAX_SAFE_INTEGER;
  if(!Number.isSafeInteger(before)||before<1)throw new Problem(422,'Invalid message cursor.');
  const uid=session.user_id;
  const [head,page]=await db.batch([
    db.prepare(`SELECT c.id,c.last_seq FROM chat_conversations c JOIN sessions s ON s.user_id=c.user_id
      WHERE c.user_id=? AND s.token_hash=? AND s.expires_at>?`).bind(uid,session.token_hash,now),
    db.prepare(`SELECT seq,role,content,created_at FROM chat_messages WHERE user_id=? AND seq<? ORDER BY seq DESC LIMIT ?`)
      .bind(uid,before,PAGE+1)
  ]);
  const row=head.results[0];
  if(!row)return {messages:[],more:false};
  if(body.thread&&body.thread!==row.id)throw new Problem(409,'Reload the previous conversation.');
  return {thread:row.id,more:page.results.length>PAGE,messages:page.results.slice(0,PAGE).reverse()};
}
