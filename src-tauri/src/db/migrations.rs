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
    // 5: tags with a colour, and the tags of a chat. The plain tag names of `chat_tags` are copied
    // over (names that differ only in case become one tag).
    "CREATE TABLE tags (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        color TEXT NOT NULL,
        created_at INTEGER NOT NULL
    );
    CREATE UNIQUE INDEX tags_name ON tags(name COLLATE NOCASE);
    CREATE TABLE chat_tag_links (
        chat_id TEXT NOT NULL REFERENCES chats(id) ON DELETE CASCADE,
        tag_id TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
        PRIMARY KEY (chat_id, tag_id)
    );
    CREATE INDEX chat_tag_links_tag_id ON chat_tag_links(tag_id);
    INSERT INTO tags (id, name, color, created_at)
        SELECT lower(hex(randomblob(16))), MIN(tag), '#6b7280', CAST(strftime('%s', 'now') AS INTEGER)
        FROM chat_tags GROUP BY lower(tag);
    INSERT OR IGNORE INTO chat_tag_links (chat_id, tag_id)
        SELECT c.chat_id, t.id FROM chat_tags c JOIN tags t ON t.name = c.tag COLLATE NOCASE;",
    // 6: where the title of a chat came from: `default` (still the starting title), `auto` (made by
    // the AI) or `user` (typed by the user). A chat that still has the starting title is `default`.
    "ALTER TABLE chats ADD COLUMN title_source TEXT NOT NULL DEFAULT 'user'
        CHECK (title_source IN ('default', 'auto', 'user'));
    UPDATE chats SET title_source = 'default' WHERE title = 'New chat';",
    // 7: files attached to a chat (the files themselves live in the app data folder)
    "CREATE TABLE attachments (
        id TEXT PRIMARY KEY,
        chat_id TEXT NOT NULL REFERENCES chats(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        kind TEXT NOT NULL,
        size INTEGER NOT NULL,
        created_at INTEGER NOT NULL
    );
    CREATE INDEX attachments_chat ON attachments(chat_id);",
    // 8: the message a file was sent with (empty while the file still waits in the message box)
    "ALTER TABLE attachments ADD COLUMN message_id INTEGER REFERENCES messages(id) ON DELETE CASCADE;",
    // 9: the summary of the older messages of a chat and the id of the last message it covers (E25-C12)
    "ALTER TABLE chats ADD COLUMN summary TEXT;
    ALTER TABLE chats ADD COLUMN summary_upto INTEGER;",
    // 10: the layered summary of a chat (E26-C2): segments with a level and the range of messages
    // they cover. The single summary of version 9 becomes one level-0 segment; its columns stay
    // unused (an old migration is never edited).
    "CREATE TABLE chat_summaries (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        chat_id TEXT NOT NULL REFERENCES chats(id) ON DELETE CASCADE,
        level INTEGER NOT NULL DEFAULT 0,
        from_id INTEGER NOT NULL,
        upto INTEGER NOT NULL,
        text TEXT NOT NULL,
        merged_into INTEGER REFERENCES chat_summaries(id) ON DELETE SET NULL,
        created_at INTEGER NOT NULL
    );
    CREATE INDEX chat_summaries_chat ON chat_summaries(chat_id, upto);
    INSERT INTO chat_summaries (chat_id, level, from_id, upto, text, created_at)
        SELECT id, 0, 0, summary_upto, summary, updated_at FROM chats
        WHERE summary IS NOT NULL AND summary_upto IS NOT NULL;",
    // 11: the token use the provider reported for an answer (E27-C1), and a record of every
    // compaction of a chat: where it sits in the list, its size change and its own use (E27-C2)
    "ALTER TABLE messages ADD COLUMN input_tokens INTEGER;
    ALTER TABLE messages ADD COLUMN output_tokens INTEGER;
    CREATE TABLE chat_compactions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        chat_id TEXT NOT NULL REFERENCES chats(id) ON DELETE CASCADE,
        after_id INTEGER NOT NULL,
        before_tokens INTEGER NOT NULL,
        after_tokens INTEGER NOT NULL,
        text TEXT NOT NULL,
        input_tokens INTEGER,
        output_tokens INTEGER,
        created_at INTEGER NOT NULL
    );
    CREATE INDEX chat_compactions_chat ON chat_compactions(chat_id, after_id);",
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
