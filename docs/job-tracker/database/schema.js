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
const initialized=new WeakMap();
async function installed(db){
  try{return (await db.prepare('SELECT max(version) AS v FROM tracker_schema').first())?.v||0}
  catch(e){if(/no such table: (?:main\.)?tracker_schema/i.test(String(e)))return 0;throw e}
}
async function migrate(db){
  const version=await installed(db);
  if(version===3)return;
  if(![0,1,2].includes(version))throw Error('Unsupported tracker schema');
  const archive=version===2?[
    'ALTER TABLE chat_conversations RENAME TO archived_chat_conversations',
    'ALTER TABLE chat_messages RENAME TO archived_chat_messages'
  ]:[];
  const ddl=(version===0?schema:'')+preferencesSchema;
  const sql=[...archive,...ddl.split(';').map(q=>q.trim()).filter(Boolean)];
  try{await db.batch(sql.map(q=>db.prepare(q)))}
  catch(e){if(await installed(db)!==3)throw e}
}
export async function initialize(db){
  if(!initialized.has(db))initialized.set(db,migrate(db).catch(e=>{initialized.delete(db);throw e}));
  return initialized.get(db);
}
