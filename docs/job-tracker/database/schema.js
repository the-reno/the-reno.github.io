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

// Additive migration. A chat has its own cursor, independent of application saves.
export const chatSchema = `
CREATE TABLE IF NOT EXISTS chat_conversations (
 user_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
 id TEXT NOT NULL, created_at INTEGER NOT NULL,
 last_seq INTEGER NOT NULL DEFAULT 0 CHECK(last_seq>=0 AND last_seq%2=0),
 pending_token TEXT, pending_until INTEGER NOT NULL DEFAULT 0,
 PRIMARY KEY(user_id,id), UNIQUE(user_id)
) STRICT;
CREATE TABLE IF NOT EXISTS chat_messages (
 user_id TEXT NOT NULL, conversation_id TEXT NOT NULL, seq INTEGER NOT NULL CHECK(seq>0),
 turn_id TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('user','assistant')),
 content TEXT NOT NULL CHECK(length(content) BETWEEN 1 AND 16000), created_at INTEGER NOT NULL,
 PRIMARY KEY(user_id,conversation_id,seq), UNIQUE(user_id,conversation_id,turn_id,role),
 FOREIGN KEY(user_id,conversation_id) REFERENCES chat_conversations(user_id,id) ON DELETE CASCADE
) STRICT;
INSERT OR IGNORE INTO tracker_schema(version) VALUES (2);
`;

const initialized = new WeakMap();
export async function initialize(db) {
  if (!initialized.has(db)) {
    const create = async () => {
      let version=0;
      try {
        version=(await db.prepare('SELECT max(version) AS v FROM tracker_schema').first())?.v;
        if (version===2) return;
        if (version!==1) throw new Error('Unsupported tracker schema');
      } catch (e) {
        if (!/no such table: (?:main\.)?tracker_schema/i.test(String(e))) throw e;
      }
      const sql=version===1?chatSchema:schema+chatSchema;
      await db.batch(sql.split(';').map(q=>q.trim()).filter(Boolean).map(q=>db.prepare(q)));
    };
    initialized.set(db,create().catch(e=>{initialized.delete(db);throw e}));
  }
  return initialized.get(db);
}

