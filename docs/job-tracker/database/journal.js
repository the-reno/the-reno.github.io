function logFromRow(r){
  return {seq:r.seq,applicationId:r.application_id,companyId:r.company_id,contactId:r.contact_id,
    type:r.type,summary:r.summary,step:!!r.step,occurredAt:r.occurred_at,recordedAt:r.recorded_at,changes:JSON.parse(r.changes)};
}
function appendLogs(db,uid,events,now,guard="1",args=[]){
  const next="(SELECT coalesce(max(seq),0) FROM logs WHERE user_id=?)";
  return db.prepare(`INSERT INTO logs(user_id,seq,application_id,company_id,contact_id,type,summary,step,occurred_at,recorded_at,changes,legacy_order)
    SELECT ?,${next}+1+cast(j.key as integer),coalesce(j.value->>'$.applicationId',''),coalesce(j.value->>'$.companyId',''),coalesce(j.value->>'$.contactId',''),
      j.value->>'$.type',j.value->>'$.summary',coalesce(j.value->>'$.step',0),coalesce(j.value->>'$.occurredAt',?),?,
      coalesce(j.value->'$.changes','{}'),j.value->>'$.legacyOrder'
    FROM json_each(?) j WHERE ${guard} ORDER BY cast(j.key as integer) RETURNING *`)
    .bind(uid,uid,now,now,JSON.stringify(events),...args);
}
function simpleEvent(type){return {type,summary:type,changes:{},step:false};}

export {logFromRow,appendLogs,simpleEvent};
