import {installCodes} from "./codes.js";
// Each workspace belongs to one account. Child IDs are scoped to their owner.
export const schema = `
CREATE TABLE IF NOT EXISTS accounts (
 id TEXT PRIMARY KEY, username TEXT NOT NULL UNIQUE, salt TEXT NOT NULL, verifier TEXT NOT NULL,
 revision INTEGER NOT NULL DEFAULT 0, last_id INTEGER NOT NULL DEFAULT 0,
 write_marker TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS sessions (
 token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
 expires_at INTEGER NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires_at);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
CREATE TABLE IF NOT EXISTS auth_limits (
 bucket TEXT PRIMARY KEY, hits INTEGER NOT NULL, expires_at INTEGER NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS auth_expiry ON auth_limits(expires_at);
CREATE TABLE IF NOT EXISTS companies (
 user_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE, id INTEGER NOT NULL,
 name TEXT NOT NULL, careers_url TEXT NOT NULL, login_status TEXT NOT NULL, notes TEXT NOT NULL,
 last_checked TEXT NOT NULL, ordinal INTEGER NOT NULL, PRIMARY KEY(user_id,id)
) STRICT;
CREATE TABLE IF NOT EXISTS contacts (
 user_id TEXT NOT NULL, id INTEGER NOT NULL, company_id INTEGER NOT NULL, name TEXT NOT NULL,
 position TEXT NOT NULL, phone TEXT NOT NULL, email TEXT NOT NULL, ordinal INTEGER NOT NULL,
 PRIMARY KEY(user_id,id), UNIQUE(user_id,company_id,id),
 FOREIGN KEY(user_id,company_id) REFERENCES companies(user_id,id) DEFERRABLE INITIALLY DEFERRED
) STRICT;
CREATE TABLE IF NOT EXISTS positions (
 user_id TEXT NOT NULL, id INTEGER NOT NULL, company_id INTEGER NOT NULL,
 area TEXT NOT NULL, title TEXT NOT NULL, location TEXT NOT NULL, salary TEXT NOT NULL,
 found TEXT NOT NULL, posting_url TEXT NOT NULL, description TEXT NOT NULL,
 published TEXT NOT NULL, deadline TEXT NOT NULL, archived INTEGER NOT NULL CHECK(archived IN (0,1)),
 ordinal INTEGER NOT NULL, PRIMARY KEY(user_id,id), UNIQUE(user_id,company_id,id),
 FOREIGN KEY(user_id,company_id) REFERENCES companies(user_id,id) DEFERRABLE INITIALLY DEFERRED
) STRICT;
CREATE TABLE IF NOT EXISTS applications (
 user_id TEXT NOT NULL, position_id INTEGER NOT NULL, company_id INTEGER NOT NULL,
 company_label TEXT NOT NULL, status TEXT NOT NULL, status_date TEXT NOT NULL,
 resume_name TEXT NOT NULL, resume_url TEXT NOT NULL, next_step TEXT NOT NULL, follow_up TEXT NOT NULL,
 submitted TEXT NOT NULL, outcome TEXT NOT NULL, contact_id INTEGER, ordinal INTEGER NOT NULL,
 PRIMARY KEY(user_id,position_id),
 FOREIGN KEY(user_id,company_id,position_id) REFERENCES positions(user_id,company_id,id) DEFERRABLE INITIALLY DEFERRED,
 FOREIGN KEY(user_id,company_id,contact_id) REFERENCES contacts(user_id,company_id,id) DEFERRABLE INITIALLY DEFERRED
) STRICT;
CREATE INDEX IF NOT EXISTS applications_contact ON applications(user_id,company_id,contact_id);
CREATE TABLE IF NOT EXISTS activities (
 user_id TEXT NOT NULL, position_id INTEGER NOT NULL, seq INTEGER NOT NULL,
 event_date TEXT NOT NULL, details TEXT NOT NULL, PRIMARY KEY(user_id,position_id,seq),
 FOREIGN KEY(user_id,position_id) REFERENCES applications(user_id,position_id) DEFERRABLE INITIALLY DEFERRED
) STRICT;
CREATE TABLE IF NOT EXISTS tracker_schema (version INTEGER PRIMARY KEY) STRICT;
INSERT OR IGNORE INTO tracker_schema(version) VALUES (1);
`;

export const preferencesSchema = `
CREATE TABLE IF NOT EXISTS account_preferences (
 user_id TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
 theme TEXT NOT NULL DEFAULT 'dark' CHECK(theme IN ('dark','white'))
) STRICT;
CREATE TABLE IF NOT EXISTS account_table_preferences (
 user_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
 view TEXT NOT NULL CHECK(view IN ('positions','network','contacts')),
 settings TEXT NOT NULL CHECK(json_valid(settings) AND length(settings)<=32000),
 PRIMARY KEY(user_id,view)
) STRICT;
CREATE TABLE IF NOT EXISTS position_details (
 user_id TEXT NOT NULL, position_id INTEGER NOT NULL, requisition TEXT NOT NULL, fit_notes TEXT NOT NULL,
 PRIMARY KEY(user_id,position_id),
 FOREIGN KEY(user_id,position_id) REFERENCES positions(user_id,id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED
) STRICT;
INSERT OR IGNORE INTO tracker_schema(version) VALUES (3);
`;

const unifiedSchema = `
CREATE TABLE applications_v4 (
 user_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE, id INTEGER NOT NULL, company_id INTEGER NOT NULL,
 title TEXT NOT NULL, area TEXT NOT NULL, location TEXT NOT NULL, salary TEXT NOT NULL, found TEXT NOT NULL,
 published TEXT NOT NULL, deadline TEXT NOT NULL, posting_url TEXT NOT NULL, requisition TEXT NOT NULL, description TEXT NOT NULL,
 fit_notes TEXT NOT NULL, archived INTEGER NOT NULL CHECK(archived IN(0,1)), status TEXT NOT NULL, status_date TEXT NOT NULL,
 contact_id INTEGER, next_step TEXT NOT NULL, follow_up TEXT NOT NULL, submitted TEXT NOT NULL, outcome TEXT NOT NULL,
 resume_name TEXT NOT NULL, resume_url TEXT NOT NULL, ordinal INTEGER NOT NULL, app_ordinal INTEGER NOT NULL,
 PRIMARY KEY(user_id,id),
 FOREIGN KEY(user_id,company_id) REFERENCES companies(user_id,id) DEFERRABLE INITIALLY DEFERRED,
 FOREIGN KEY(user_id,company_id,contact_id) REFERENCES contacts(user_id,company_id,id) DEFERRABLE INITIALLY DEFERRED
) STRICT;
CREATE TABLE logs (
 user_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE, seq INTEGER NOT NULL,
 application_id TEXT NOT NULL DEFAULT '',company_id TEXT NOT NULL DEFAULT '',contact_id TEXT NOT NULL DEFAULT '',
 type TEXT NOT NULL, summary TEXT NOT NULL, step INTEGER NOT NULL CHECK(step IN (0,1)),
 occurred_at TEXT NOT NULL,recorded_at TEXT NOT NULL,changes TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(changes)),
 legacy_order INTEGER, PRIMARY KEY(user_id,seq)
) STRICT;
CREATE INDEX logs_application ON logs(user_id,application_id,seq);
CREATE TABLE tracker_operations (
 user_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE, id TEXT NOT NULL,revision INTEGER NOT NULL,
 first_seq INTEGER NOT NULL,last_seq INTEGER NOT NULL, PRIMARY KEY(user_id,id)
) STRICT;
INSERT INTO applications_v4
 SELECT p.user_id,p.id,p.company_id,p.title,p.area,p.location,p.salary,p.found,p.published,p.deadline,p.posting_url,
 coalesce(d.requisition,''),p.description,coalesce(d.fit_notes,''),p.archived,coalesce(a.status,'Mapped'),coalesce(a.status_date,p.found),
 a.contact_id,coalesce(a.next_step,''),coalesce(a.follow_up,''),coalesce(a.submitted,''),coalesce(a.outcome,''),coalesce(a.resume_name,''),
 coalesce(a.resume_url,''),p.ordinal,coalesce(a.ordinal,p.ordinal)
 FROM positions p LEFT JOIN applications a ON a.user_id=p.user_id AND a.position_id=p.id
 LEFT JOIN position_details d ON d.user_id=p.user_id AND d.position_id=p.id;
INSERT INTO logs(user_id,seq,application_id,company_id,type,summary,step,occurred_at,recorded_at,legacy_order)
 SELECT h.user_id,row_number() OVER(PARTITION BY h.user_id ORDER BY h.event_date,h.position_id,h.seq),
 cast(h.position_id AS TEXT),cast(p.company_id AS TEXT),'Earlier history',h.details,
 CASE WHEN lower(h.details) LIKE '%stage%' OR lower(h.details) LIKE '%application started%' OR lower(h.details) LIKE '%submitted%' OR lower(h.details) LIKE '%interview%' OR lower(h.details) LIKE '%offer%' OR lower(h.details) LIKE '%completed%' OR lower(h.details) LIKE '%found%' THEN 1 ELSE 0 END,
 h.event_date,'',h.seq FROM activities h JOIN positions p ON p.user_id=h.user_id AND p.id=h.position_id;
DROP TABLE activities;
DROP TABLE position_details;
DROP TABLE applications;
DROP TABLE positions;
ALTER TABLE applications_v4 RENAME TO applications;
CREATE INDEX applications_status ON applications(user_id,status,id);
CREATE INDEX applications_company ON applications(user_id,company_id,id);
INSERT INTO tracker_schema(version) VALUES(4);
`;

const initialized=new WeakMap();
async function installed(db){
  try{return (await db.prepare('SELECT max(version) AS v FROM tracker_schema').first())?.v||0}
  catch(e){if(/no such table: (?:main\.)?tracker_schema/i.test(String(e)))return 0;throw e}
}
async function migrate(db){
  const version=await installed(db);
  if(version===5)return;
  if(version===4){
    try{await db.batch(installCodes(db))}
    catch(e){if(await installed(db)!==5)throw e}
    return;
  }
  if(![0,1,2,3].includes(version))throw Error('Unsupported tracker schema');
  const archive=version===2?[
    'ALTER TABLE chat_conversations RENAME TO archived_chat_conversations',
    'ALTER TABLE chat_messages RENAME TO archived_chat_messages'
  ]:[];
  // All posting fields and historical rows are copied before the old layout is retired.
  const ddl=(version===0?schema:'')+(version<3?preferencesSchema:'')+unifiedSchema;
  const sql=[...archive,...ddl.split(';').map(q=>q.trim()).filter(Boolean)];
  try{await db.batch(sql.map(q=>db.prepare(q)))}
  catch(e){if((await installed(db))<4)throw e}
  await migrate(db);
}
export async function initialize(db){
  if(!initialized.has(db))initialized.set(db,migrate(db).catch(e=>{initialized.delete(db);throw e}));
  return initialized.get(db);
}
