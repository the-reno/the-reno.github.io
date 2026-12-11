import "../app/codes.js";
const C=globalThis.TrackerCodes;
const extra={
  statuses:"is_closed INTEGER,requires_outcome INTEGER",
  outcomes:"status_code TEXT REFERENCES statuses(code)",
  entity_types:"requires_record_id INTEGER",
  event_types:"category TEXT,allows_fields INTEGER,user_entry INTEGER",
  field_dictionary:"entity_code TEXT REFERENCES entity_types(code),field_key TEXT,data_type TEXT,lookup TEXT,required INTEGER,importable INTEGER,UNIQUE(entity_code,field_key)"
};
function referenceStatements(db){
  const statements=[];
  for(const name of [...Object.keys(C.definitions),"field_dictionary"]){
    statements.push(db.prepare(`CREATE TABLE ${name} (
      code TEXT PRIMARY KEY,label TEXT NOT NULL,description TEXT NOT NULL,sort_order INTEGER NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1 CHECK(is_active IN (0,1))${extra[name]?","+extra[name]:""}
    ) STRICT`));
    const data=name==="field_dictionary"?C.fields.map((f,i)=>{
      const type=C.lookup(f.key)?"reference":f.rule.startsWith("Date")?"date":f.key==="archived"?"boolean":"text";
      return [f.code,f.label,f.rule,i+1,1,C.entity(f.group),f.key,type,C.lookup(f.key),Number(f.rule.includes("required")&&f.key!=="outcome"||f.key==="stage"),1];
    }):C.rows.filter(r=>r.list===name).map(r=>{
      const fields=[r.code,r.label,r.label,r.order,1],n=Number(r.code.slice(2));
      if(name==="statuses")fields.push(+(n===6),+(n===6));
      if(name==="outcomes")fields.push("ST06");
      if(name==="entity_types")fields.push(+(n<=3));
      if(name==="event_types"){
        const manual=n>=10&&n<=24;
        fields.push(manual?"activity":n>=30&&n!==39?"system":"record",+(n<=8||n===39),+manual);
      }
      return fields;
    });
    const columns=data[0].map((_,i)=>`value->>'$[${i}]'`);
    statements.push(db.prepare(`INSERT INTO ${name} SELECT ${columns.join(",")} FROM json_each(?)`).bind(JSON.stringify(data)));
  }
  return statements;
}

// Seed a single dated baseline for each existing record, retaining the original event numbers.
function baseline(db,table,group,company,contact,values){
  const app=group==="Applications"?"r.id":"''",entity=C.entity(group);
  const pairs=C.byGroup(group).map(({key})=>`'${key}',json_object('from','','to',${values[key]||"r."+key})`);
  return db.prepare(`INSERT INTO logs(user_id,seq,application_id,company_id,contact_id,type,summary,step,occurred_at,recorded_at,changes,entity_code,source_code,event_code)
    SELECT r.user_id,coalesce(t.last,0)+row_number() OVER(PARTITION BY r.user_id ORDER BY r.id),
    ${app},${company},${contact},'Starting snapshot','Starting snapshot',0,strftime('%Y-%m-%dT%H:%M:%fZ','now'),
    strftime('%Y-%m-%dT%H:%M:%fZ','now'),json_object(${pairs.join(",")}),'${entity}','SR04','EV04'
    FROM ${table} r LEFT JOIN (SELECT user_id,max(seq) AS last FROM logs GROUP BY user_id) t ON t.user_id=r.user_id`);
}
function installCodes(db){
  const ddl=[
    "ALTER TABLE applications ADD COLUMN status_code TEXT REFERENCES statuses(code)",
    "ALTER TABLE applications ADD COLUMN outcome_code TEXT REFERENCES outcomes(code)",
    "UPDATE applications SET status_code=(SELECT code FROM statuses WHERE label=status),outcome_code=(SELECT code FROM outcomes WHERE label=outcome)",
    "ALTER TABLE logs ADD COLUMN source_code TEXT REFERENCES sources(code)",
    "ALTER TABLE logs ADD COLUMN event_code TEXT REFERENCES event_types(code)",
    "ALTER TABLE logs ADD COLUMN entity_code TEXT REFERENCES entity_types(code)",
    "ALTER TABLE logs ADD COLUMN metadata TEXT DEFAULT '{}' CHECK(json_valid(metadata))",
    `UPDATE logs SET source_code=CASE WHEN legacy_order IS NOT NULL THEN 'SR04' WHEN type LIKE 'Imported · %' THEN 'SR05'
        WHEN type IN ('Signed in','Signed out','Account created','Excel exported','Workspace downloaded') THEN 'SR03' ELSE 'SR01' END,
      entity_code=CASE WHEN application_id<>'' THEN 'ET01' WHEN contact_id<>'' THEN 'ET03' WHEN company_id<>'' THEN 'ET02'
        WHEN type IN ('Signed in','Signed out','Account created','Appearance changed') THEN 'ET05' ELSE 'ET04' END,
      event_code=coalesce((SELECT code FROM event_types WHERE label=logs.type),CASE
        WHEN type LIKE '% added' THEN 'EV01' WHEN type LIKE '% removed' THEN 'EV39'
        WHEN type='Application archived' THEN 'EV05' WHEN type='Application restored' THEN 'EV06'
        WHEN type='Careers page checked' THEN 'EV08' WHEN type='Next step completed' THEN 'EV07'
        WHEN type='Table preferences changed' THEN 'EV34' WHEN type='Browser records imported' THEN 'EV35' ELSE 'EV02' END)`,
    "CREATE INDEX logs_by_source ON logs(user_id,source_code,seq)",
    `CREATE VIEW log_rows AS SELECT l.user_id,l.seq AS event_id,
      CASE WHEN (SELECT count(*) FROM json_each(l.changes))>1 THEN l.seq||'.'||coalesce(f.code,x.key) ELSE cast(l.seq AS TEXT) END AS log_id,
      l.entity_code,l.application_id,l.company_id,l.contact_id,l.event_code,l.source_code,f.code AS field_code,x.key AS field_key,
      coalesce((SELECT code FROM statuses WHERE f.field_key='stage' AND label=x.value->>'$.from'),
        (SELECT code FROM outcomes WHERE f.field_key='outcome' AND label=x.value->>'$.from'),x.value->>'$.from') AS from_value,
      coalesce((SELECT code FROM statuses WHERE f.field_key='stage' AND label=x.value->>'$.to'),
        (SELECT code FROM outcomes WHERE f.field_key='outcome' AND label=x.value->>'$.to'),x.value->>'$.to') AS to_value,
      l.occurred_at,l.recorded_at,l.summary,l.metadata->>'$.corrects' AS corrects_log_id
      FROM logs l LEFT JOIN json_each(l.changes) x ON 1
      LEFT JOIN field_dictionary f ON f.entity_code=l.entity_code AND f.field_key=x.key`
  ];
  return [...referenceStatements(db),...ddl.map(sql=>db.prepare(sql)),
    baseline(db,"companies","Companies","r.id","''",{url:"r.careers_url",login:"r.login_status",lastChecked:"r.last_checked"}),
    baseline(db,"contacts","Contacts","r.company_id","r.id",{companyId:"cast(r.company_id AS TEXT)",title:"r.position"}),
    baseline(db,"applications","Applications","r.company_id","coalesce(r.contact_id,'')",{
      companyId:"cast(r.company_id AS TEXT)",stage:"r.status",url:"r.posting_url",fitNotes:"r.fit_notes",
      archived:"json(CASE WHEN r.archived THEN 'true' ELSE 'false' END)",contactId:"coalesce(cast(r.contact_id AS TEXT),'')",
      nextStep:"r.next_step",followUp:"r.follow_up",resumeName:"r.resume_name",resumeUrl:"r.resume_url"
    }),db.prepare("INSERT INTO tracker_schema(version) VALUES(5)")];
}

export {installCodes};
