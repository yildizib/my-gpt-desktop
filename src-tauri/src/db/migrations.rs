use rusqlite::Connection;

/// Forward-only migrations. The position in this list is the schema version.
/// Add a new entry at the end for every schema change; never edit an old one.
const MIGRATIONS: &[&str] = &[
    // 1: projects, chats, messages and tags
    "CREATE TABLE projects (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        instructions TEXT NOT NULL DEFAULT '',
        default_model TEXT NOT NULL DEFAULT '',
        created_at INTEGER NOT NULL
    );
    CREATE TABLE chats (
        id TEXT PRIMARY KEY,
        project_id TEXT REFERENCES projects(id) ON DELETE SET NULL,
        title TEXT NOT NULL,
        model TEXT NOT NULL DEFAULT '',
        pinned INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
    );
    CREATE INDEX chats_project_id ON chats(project_id);
    CREATE TABLE messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        chat_id TEXT NOT NULL REFERENCES chats(id) ON DELETE CASCADE,
        role TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
        text TEXT NOT NULL,
        created_at INTEGER NOT NULL
    );
    CREATE INDEX messages_chat_id ON messages(chat_id, id);
    CREATE TABLE chat_tags (
        chat_id TEXT NOT NULL REFERENCES chats(id) ON DELETE CASCADE,
        tag TEXT NOT NULL,
        PRIMARY KEY (chat_id, tag)
    );",
    // 2: the per-chat mask vault (ADR 0002); deleted together with its chat
    "CREATE TABLE vault_entries (
        chat_id TEXT NOT NULL REFERENCES chats(id) ON DELETE CASCADE,
        token TEXT NOT NULL,
        value TEXT NOT NULL,
        PRIMARY KEY (chat_id, token),
        UNIQUE (chat_id, value)
    );",
    // 3: what was sent to the model for a user message (already masked), deleted with the message
    "CREATE TABLE outbound_snapshots (
        message_id INTEGER PRIMARY KEY REFERENCES messages(id) ON DELETE CASCADE,
        payload TEXT NOT NULL
    );",
    // 4: folders (nested up to 3 levels, in a project or standalone) and the folder of a chat. A
    // folder with chats or folders in it cannot be deleted (RESTRICT); deleting a project keeps its
    // folders as standalone folders.
    "CREATE TABLE folders (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        parent_id TEXT REFERENCES folders(id) ON DELETE RESTRICT,
        project_id TEXT REFERENCES projects(id) ON DELETE SET NULL,
        created_at INTEGER NOT NULL
    );
    CREATE INDEX folders_parent_id ON folders(parent_id);
    CREATE INDEX folders_project_id ON folders(project_id);
    ALTER TABLE chats ADD COLUMN folder_id TEXT REFERENCES folders(id) ON DELETE RESTRICT;
    CREATE INDEX chats_folder_id ON chats(folder_id);",
];

/// Brings the database to the latest schema. Safe to run more than once.
pub fn migrate(connection: &mut Connection) -> rusqlite::Result<()> {
    migrate_to(connection, MIGRATIONS.len())
}

/// Brings the database to a given schema version (never back). The whole list is used by `migrate`;
/// a test uses an older version to check that data survives the next migrations.
pub(super) fn migrate_to(connection: &mut Connection, version: usize) -> rusqlite::Result<()> {
    let current: i64 = connection.query_row("PRAGMA user_version", [], |row| row.get(0))?;
    for (index, sql) in MIGRATIONS
        .iter()
        .enumerate()
        .take(version)
        .skip(current as usize)
    {
        let transaction = connection.transaction()?;
        transaction.execute_batch(sql)?;
        transaction.pragma_update(None, "user_version", (index + 1) as i64)?;
        transaction.commit()?;
    }
    Ok(())
}
