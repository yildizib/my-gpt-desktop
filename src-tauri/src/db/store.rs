use std::path::Path;
use std::time::{SystemTime, UNIX_EPOCH};

use rusqlite::{Connection, OptionalExtension, Row, params};
use serde::Serialize;
use uuid::Uuid;

use super::migrations::migrate;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Project {
    pub id: String,
    pub name: String,
    pub instructions: String,
    pub default_model: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Chat {
    pub id: String,
    pub project_id: Option<String>,
    pub folder_id: Option<String>,
    pub title: String,
    /// `default`, `auto` or `user`: who made the title.
    pub title_source: String,
    pub model: String,
    pub pinned: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Message {
    pub id: i64,
    pub chat_id: String,
    pub role: String,
    pub text: String,
}

/// A page of a chat's messages and whether older ones exist.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MessagePage {
    pub messages: Vec<Message>,
    pub has_older: bool,
}

fn message_from_row(row: &Row<'_>) -> rusqlite::Result<Message> {
    Ok(Message {
        id: row.get(0)?,
        chat_id: row.get(1)?,
        role: row.get(2)?,
        text: row.get(3)?,
    })
}

/// The title of a chat that has not been named yet.
pub const DEFAULT_TITLE: &str = "New chat";
/// The longest title the AI may give a chat.
const MAX_AUTO_TITLE_CHARS: usize = 60;
/// Shown when a project that still has folders or chats is deleted.
const PROJECT_NOT_EMPTY: &str = "The project still has folders or chats in it. Move them first.";

pub struct Store {
    pub(super) connection: Connection,
}

pub(super) fn now_seconds() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|elapsed| elapsed.as_secs() as i64)
        .unwrap_or(0)
}

pub(super) fn new_id() -> String {
    Uuid::new_v4().to_string()
}

fn chat_from_row(row: &Row<'_>) -> rusqlite::Result<Chat> {
    Ok(Chat {
        id: row.get("id")?,
        project_id: row.get("project_id")?,
        folder_id: row.get("folder_id")?,
        title: row.get("title")?,
        title_source: row.get("title_source")?,
        model: row.get("model")?,
        pinned: row.get::<_, i64>("pinned")? != 0,
    })
}

impl Store {
    /// Opens (and creates) the database file and brings it to the latest schema.
    pub fn open(path: &Path) -> rusqlite::Result<Self> {
        Self::from_connection(Connection::open(path)?)
    }

    pub fn open_in_memory() -> rusqlite::Result<Self> {
        Self::from_connection(Connection::open_in_memory()?)
    }

    pub(super) fn from_connection(mut connection: Connection) -> rusqlite::Result<Self> {
        connection.pragma_update(None, "foreign_keys", 1_i64)?;
        migrate(&mut connection)?;
        Ok(Self { connection })
    }

    pub fn create_project(
        &self,
        name: &str,
        instructions: &str,
        default_model: &str,
    ) -> rusqlite::Result<Project> {
        let project = Project {
            id: new_id(),
            name: name.to_owned(),
            instructions: instructions.to_owned(),
            default_model: default_model.to_owned(),
        };
        self.connection.execute(
            "INSERT INTO projects (id, name, instructions, default_model, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5)",
            params![
                project.id,
                project.name,
                project.instructions,
                project.default_model,
                now_seconds()
            ],
        )?;
        Ok(project)
    }

    pub fn update_project(
        &self,
        id: &str,
        name: &str,
        instructions: &str,
        default_model: &str,
    ) -> rusqlite::Result<()> {
        self.connection.execute(
            "UPDATE projects SET name = ?1, instructions = ?2, default_model = ?3 WHERE id = ?4",
            params![name, instructions, default_model, id],
        )?;
        Ok(())
    }

    pub fn list_projects(&self) -> rusqlite::Result<Vec<Project>> {
        let mut statement = self.connection.prepare(
            "SELECT id, name, instructions, default_model FROM projects ORDER BY name COLLATE NOCASE",
        )?;
        statement
            .query_map([], |row| {
                Ok(Project {
                    id: row.get(0)?,
                    name: row.get(1)?,
                    instructions: row.get(2)?,
                    default_model: row.get(3)?,
                })
            })?
            .collect::<rusqlite::Result<Vec<Project>>>()
    }

    pub fn get_project(&self, id: &str) -> rusqlite::Result<Option<Project>> {
        self.connection
            .query_row(
                "SELECT id, name, instructions, default_model FROM projects WHERE id = ?1",
                [id],
                |row| {
                    Ok(Project {
                        id: row.get(0)?,
                        name: row.get(1)?,
                        instructions: row.get(2)?,
                        default_model: row.get(3)?,
                    })
                },
            )
            .optional()
    }

    /// Deletes an empty project; one that still has folders or chats is refused (ADR 0007).
    pub fn delete_project(&self, id: &str) -> rusqlite::Result<()> {
        let has_content: bool = self.connection.query_row(
            "SELECT EXISTS(SELECT 1 FROM folders WHERE project_id = ?1)
                 OR EXISTS(SELECT 1 FROM chats WHERE project_id = ?1)",
            [id],
            |row| row.get(0),
        )?;
        if has_content {
            return Err(rusqlite::Error::InvalidParameterName(
                PROJECT_NOT_EMPTY.to_owned(),
            ));
        }
        self.connection
            .execute("DELETE FROM projects WHERE id = ?1", [id])?;
        Ok(())
    }

    pub fn create_chat(
        &self,
        title: &str,
        project_id: Option<&str>,
        model: &str,
    ) -> rusqlite::Result<Chat> {
        let chat = Chat {
            id: new_id(),
            project_id: project_id.map(str::to_owned),
            folder_id: None,
            title: title.to_owned(),
            title_source: if title == DEFAULT_TITLE {
                "default"
            } else {
                "user"
            }
            .to_owned(),
            model: model.to_owned(),
            pinned: false,
        };
        let now = now_seconds();
        self.connection.execute(
            "INSERT INTO chats (id, project_id, title, title_source, model, pinned, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, 0, ?6, ?6)",
            params![chat.id, chat.project_id, chat.title, chat.title_source, chat.model, now],
        )?;
        Ok(chat)
    }

    pub fn get_chat(&self, id: &str) -> rusqlite::Result<Option<Chat>> {
        self.connection
            .query_row(
                "SELECT id, project_id, folder_id, title, title_source, model, pinned FROM chats WHERE id = ?1",
                [id],
                chat_from_row,
            )
            .optional()
    }

    /// All chats, most recently updated first.
    pub fn list_chats(&self) -> rusqlite::Result<Vec<Chat>> {
        let mut statement = self.connection.prepare(
            "SELECT id, project_id, folder_id, title, title_source, model, pinned FROM chats ORDER BY updated_at DESC, rowid DESC",
        )?;
        statement
            .query_map([], chat_from_row)?
            .collect::<rusqlite::Result<Vec<Chat>>>()
    }

    /// Ids of chats whose title or any message text contains the query (case-insensitive for ASCII).
    pub fn search_chat_ids(&self, query: &str) -> rusqlite::Result<Vec<String>> {
        let escaped = query
            .replace('\\', "\\\\")
            .replace('%', "\\%")
            .replace('_', "\\_");
        let pattern = format!("%{escaped}%");
        let mut statement = self.connection.prepare(
            "SELECT DISTINCT c.id FROM chats c
               LEFT JOIN messages m ON m.chat_id = c.id
               LEFT JOIN folders f ON f.id = c.folder_id
               LEFT JOIN chat_tag_links l ON l.chat_id = c.id
               LEFT JOIN tags t ON t.id = l.tag_id
             WHERE c.title LIKE ?1 ESCAPE '\\' OR m.text LIKE ?1 ESCAPE '\\'
                OR f.name LIKE ?1 ESCAPE '\\' OR t.name LIKE ?1 ESCAPE '\\'",
        )?;
        statement
            .query_map([pattern], |row| row.get(0))?
            .collect::<rusqlite::Result<Vec<String>>>()
    }

    pub fn move_chat(&self, id: &str, project_id: Option<&str>) -> rusqlite::Result<()> {
        self.connection.execute(
            "UPDATE chats SET project_id = ?2, folder_id = NULL, updated_at = ?3 WHERE id = ?1",
            params![id, project_id, now_seconds()],
        )?;
        Ok(())
    }

    /// Renames a chat. The title is trimmed and must not be empty; the order of the list is kept.
    pub fn rename_chat(&self, id: &str, title: &str) -> rusqlite::Result<()> {
        let title = title.trim();
        if title.is_empty() {
            return Err(rusqlite::Error::InvalidParameterName(
                "a chat title cannot be empty".to_owned(),
            ));
        }
        self.connection.execute(
            "UPDATE chats SET title = ?1, title_source = 'user' WHERE id = ?2",
            params![title, id],
        )?;
        Ok(())
    }

    /// Gives a chat the title the AI made, only while the title is still the starting one. A title
    /// the user typed, or an earlier AI title, is never replaced. Returns whether it was applied.
    pub fn set_auto_title(&self, id: &str, title: &str) -> rusqlite::Result<bool> {
        let title: String = title.trim().chars().take(MAX_AUTO_TITLE_CHARS).collect();
        let title = title.trim();
        if title.is_empty() {
            return Ok(false);
        }
        let changed = self.connection.execute(
            "UPDATE chats SET title = ?1, title_source = 'auto' WHERE id = ?2 AND title_source = 'default'",
            params![title, id],
        )?;
        Ok(changed > 0)
    }

    /// Saves the summary of the older messages and the id of the last message it covers, replacing
    /// an earlier one. The messages themselves are never touched (E25-C13).
    pub fn set_summary(&self, chat_id: &str, text: &str, upto: i64) -> rusqlite::Result<()> {
        self.connection.execute(
            "UPDATE chats SET summary = ?1, summary_upto = ?2 WHERE id = ?3",
            params![text, upto, chat_id],
        )?;
        Ok(())
    }

    /// The saved summary of a chat and the id of the last message it covers, if there is one.
    pub fn get_summary(&self, chat_id: &str) -> rusqlite::Result<Option<(String, i64)>> {
        let row: Option<(Option<String>, Option<i64>)> = self
            .connection
            .query_row(
                "SELECT summary, summary_upto FROM chats WHERE id = ?1",
                params![chat_id],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .optional()?;
        Ok(match row {
            Some((Some(text), Some(upto))) => Some((text, upto)),
            _ => None,
        })
    }

    /// Saves the exact request sent for a user message, replacing an earlier one.
    pub fn save_outbound_snapshot(&self, message_id: i64, payload: &str) -> rusqlite::Result<()> {
        self.connection.execute(
            "INSERT OR REPLACE INTO outbound_snapshots (message_id, payload) VALUES (?1, ?2)",
            params![message_id, payload],
        )?;
        Ok(())
    }

    pub fn outbound_snapshot(&self, message_id: i64) -> rusqlite::Result<Option<String>> {
        self.connection
            .query_row(
                "SELECT payload FROM outbound_snapshots WHERE message_id = ?1",
                [message_id],
                |row| row.get(0),
            )
            .optional()
    }

    /// The mask vault of a chat as (token, value) pairs.
    pub fn vault_entries(&self, chat_id: &str) -> rusqlite::Result<Vec<(String, String)>> {
        let mut statement = self
            .connection
            .prepare("SELECT token, value FROM vault_entries WHERE chat_id = ?1 ORDER BY rowid")?;
        statement
            .query_map([chat_id], |row| Ok((row.get(0)?, row.get(1)?)))?
            .collect()
    }

    /// Remembers a placeholder for a value. Saving the same pair again changes nothing.
    pub fn save_vault_entry(
        &self,
        chat_id: &str,
        token: &str,
        value: &str,
    ) -> rusqlite::Result<()> {
        self.connection.execute(
            "INSERT OR IGNORE INTO vault_entries (chat_id, token, value) VALUES (?1, ?2, ?3)",
            params![chat_id, token, value],
        )?;
        Ok(())
    }

    pub fn set_model(&self, id: &str, model: &str) -> rusqlite::Result<()> {
        self.connection.execute(
            "UPDATE chats SET model = ?1 WHERE id = ?2",
            params![model, id],
        )?;
        Ok(())
    }

    pub fn set_pinned(&self, id: &str, pinned: bool) -> rusqlite::Result<()> {
        self.connection.execute(
            "UPDATE chats SET pinned = ?2 WHERE id = ?1",
            params![id, pinned as i64],
        )?;
        Ok(())
    }

    /// Replaces all tags of a chat.
    pub fn set_tags(&mut self, id: &str, tags: &[&str]) -> rusqlite::Result<()> {
        let transaction = self.connection.transaction()?;
        transaction.execute("DELETE FROM chat_tags WHERE chat_id = ?1", [id])?;
        for tag in tags {
            transaction.execute(
                "INSERT OR IGNORE INTO chat_tags (chat_id, tag) VALUES (?1, ?2)",
                params![id, tag],
            )?;
        }
        transaction.commit()
    }

    pub fn get_tags(&self, id: &str) -> rusqlite::Result<Vec<String>> {
        let mut statement = self
            .connection
            .prepare("SELECT tag FROM chat_tags WHERE chat_id = ?1 ORDER BY tag")?;
        statement
            .query_map([id], |row| row.get(0))?
            .collect::<rusqlite::Result<Vec<String>>>()
    }

    /// Deleting a chat deletes its messages and tags.
    pub fn delete_chat(&self, id: &str) -> rusqlite::Result<()> {
        self.connection
            .execute("DELETE FROM chats WHERE id = ?1", [id])?;
        Ok(())
    }

    pub fn add_message(&self, chat_id: &str, role: &str, text: &str) -> rusqlite::Result<Message> {
        let now = now_seconds();
        self.connection.execute(
            "INSERT INTO messages (chat_id, role, text, created_at) VALUES (?1, ?2, ?3, ?4)",
            params![chat_id, role, text, now],
        )?;
        self.connection.execute(
            "UPDATE chats SET updated_at = ?2 WHERE id = ?1",
            params![chat_id, now],
        )?;
        Ok(Message {
            id: self.connection.last_insert_rowid(),
            chat_id: chat_id.to_owned(),
            role: role.to_owned(),
            text: text.to_owned(),
        })
    }

    /// Messages of a chat in the order they were added.
    pub fn list_messages(&self, chat_id: &str) -> rusqlite::Result<Vec<Message>> {
        let mut statement = self.connection.prepare(
            "SELECT id, chat_id, role, text FROM messages WHERE chat_id = ?1 ORDER BY id",
        )?;
        statement
            .query_map([chat_id], message_from_row)?
            .collect::<rusqlite::Result<Vec<Message>>>()
    }

    /// At most `limit` messages before `before_id` (the newest ones when it is `None`), in the
    /// order they were added, and whether older ones exist (E26-C1).
    pub fn list_messages_page(
        &self,
        chat_id: &str,
        before_id: Option<i64>,
        limit: i64,
    ) -> rusqlite::Result<MessagePage> {
        let mut statement = self.connection.prepare(
            "SELECT id, chat_id, role, text FROM messages
             WHERE chat_id = ?1 AND id < ?2 ORDER BY id DESC LIMIT ?3",
        )?;
        // one more than asked tells whether older messages exist
        let mut messages = statement
            .query_map(
                params![chat_id, before_id.unwrap_or(i64::MAX), limit.max(0) + 1],
                message_from_row,
            )?
            .collect::<rusqlite::Result<Vec<Message>>>()?;
        let has_older = messages.len() as i64 > limit.max(0);
        messages.truncate(limit.max(0) as usize);
        messages.reverse();
        Ok(MessagePage {
            messages,
            has_older,
        })
    }

    /// The messages after `after_id`, in the order they were added (E26-C1).
    pub fn list_messages_after(
        &self,
        chat_id: &str,
        after_id: i64,
    ) -> rusqlite::Result<Vec<Message>> {
        let mut statement = self.connection.prepare(
            "SELECT id, chat_id, role, text FROM messages WHERE chat_id = ?1 AND id > ?2 ORDER BY id",
        )?;
        statement
            .query_map(params![chat_id, after_id], message_from_row)?
            .collect::<rusqlite::Result<Vec<Message>>>()
    }

    pub fn count_messages(&self, chat_id: &str) -> rusqlite::Result<i64> {
        self.connection.query_row(
            "SELECT COUNT(*) FROM messages WHERE chat_id = ?1",
            [chat_id],
            |row| row.get(0),
        )
    }
}

#[cfg(test)]
#[allow(non_snake_case)]
mod tests {
    use super::*;

    // The criterion ID in a test name links it to its acceptance criterion (E02-C1 ...).

    #[test]
    fn E02_C1_chat_with_and_without_a_project_is_read_back_unchanged() {
        let store = Store::open_in_memory().unwrap();
        let project = store
            .create_project("Infra", "Be careful.", "GPT-5")
            .unwrap();
        let standalone = store.create_chat("Quick question", None, "GPT-5").unwrap();
        let inside = store
            .create_chat("Server audit", Some(&project.id), "GPT-5")
            .unwrap();

        assert_eq!(store.get_chat(&standalone.id).unwrap(), Some(standalone));
        assert_eq!(store.get_chat(&inside.id).unwrap(), Some(inside));
        assert_eq!(store.get_project(&project.id).unwrap(), Some(project));
    }

    #[test]
    fn E02_C2_messages_are_returned_in_the_order_they_were_added() {
        let store = Store::open_in_memory().unwrap();
        let chat = store.create_chat("Order", None, "GPT-5").unwrap();
        for text in ["one", "two", "three"] {
            store.add_message(&chat.id, "user", text).unwrap();
        }

        let texts: Vec<String> = store
            .list_messages(&chat.id)
            .unwrap()
            .into_iter()
            .map(|message| message.text)
            .collect();
        assert_eq!(texts, ["one", "two", "three"]);
    }

    #[test]
    fn E26_C1_a_chat_is_read_a_page_at_a_time_and_after_an_id() {
        let store = Store::open_in_memory().unwrap();
        let chat = store.create_chat("Paged", None, "").unwrap();
        let other = store.create_chat("Other", None, "").unwrap();
        let ids: Vec<i64> = (0..7)
            .map(|index| {
                store.add_message(&other.id, "user", "elsewhere").unwrap();
                store
                    .add_message(&chat.id, "user", &format!("m{index}"))
                    .unwrap()
                    .id
            })
            .collect();
        let texts = |messages: &[Message]| -> Vec<String> {
            messages
                .iter()
                .map(|message| message.text.clone())
                .collect()
        };

        let newest = store.list_messages_page(&chat.id, None, 3).unwrap();
        assert_eq!(texts(&newest.messages), ["m4", "m5", "m6"]);
        assert!(newest.has_older);
        let older = store
            .list_messages_page(&chat.id, Some(newest.messages[0].id), 3)
            .unwrap();
        assert_eq!(texts(&older.messages), ["m1", "m2", "m3"]);
        assert!(older.has_older);
        let oldest = store
            .list_messages_page(&chat.id, Some(older.messages[0].id), 3)
            .unwrap();
        assert_eq!(texts(&oldest.messages), ["m0"]);
        assert!(!oldest.has_older);
        // exactly a page left: no older ones
        let exact = store.list_messages_page(&chat.id, Some(ids[3]), 3).unwrap();
        assert_eq!(texts(&exact.messages), ["m0", "m1", "m2"]);
        assert!(!exact.has_older);

        let after = store.list_messages_after(&chat.id, ids[4]).unwrap();
        assert_eq!(texts(&after), ["m5", "m6"]);
        assert_eq!(store.list_messages_after(&chat.id, 0).unwrap().len(), 7);
        assert!(
            store
                .list_messages_after(&chat.id, ids[6])
                .unwrap()
                .is_empty()
        );
    }

    /// E25-C2: how long the core takes to read a big chat. Run by hand, it prints the time:
    /// `cargo test E25_C2 -- --ignored --nocapture`.
    #[test]
    #[ignore = "a measurement, not a check"]
    fn E25_C2_reading_a_big_chat_is_timed() {
        let store = Store::open_in_memory().unwrap();
        let chat = store.create_chat("Big", None, "GPT-5").unwrap();
        for index in 0..2000 {
            let text = if index % 50 == 49 {
                "x".repeat(50_000)
            } else {
                format!("Message {index}")
            };
            store.add_message(&chat.id, "user", &text).unwrap();
        }
        let started = std::time::Instant::now();
        let messages = store.list_messages(&chat.id).unwrap();
        println!(
            "E25 list_messages: {} messages in {:?}",
            messages.len(),
            started.elapsed()
        );
    }

    #[test]
    fn E18_C1_a_project_with_chats_is_not_deleted_and_keeps_them() {
        let store = Store::open_in_memory().unwrap();
        let project = store.create_project("Writing", "", "").unwrap();
        let chat = store.create_chat("Outline", Some(&project.id), "").unwrap();

        let error = store.delete_project(&project.id).unwrap_err();

        assert!(error.to_string().contains("Move them first"), "{error}");
        assert!(store.get_project(&project.id).unwrap().is_some());
        let kept = store
            .get_chat(&chat.id)
            .unwrap()
            .expect("chat still exists");
        assert_eq!(kept.project_id.as_deref(), Some(project.id.as_str()));
    }

    #[test]
    fn E18_C1_an_empty_project_is_deleted() {
        let store = Store::open_in_memory().unwrap();
        let project = store.create_project("Empty", "", "").unwrap();

        store.delete_project(&project.id).unwrap();

        assert_eq!(store.get_project(&project.id).unwrap(), None);
    }

    #[test]
    fn E02_C4_deleting_a_chat_deletes_its_messages() {
        let store = Store::open_in_memory().unwrap();
        let chat = store.create_chat("Temp", None, "").unwrap();
        store.add_message(&chat.id, "user", "hello").unwrap();
        store.add_message(&chat.id, "assistant", "hi").unwrap();

        store.delete_chat(&chat.id).unwrap();

        assert_eq!(store.get_chat(&chat.id).unwrap(), None);
        assert_eq!(store.count_messages(&chat.id).unwrap(), 0);
    }

    #[test]
    fn E02_C5_pin_and_tag_changes_are_saved_and_read_back() {
        let mut store = Store::open_in_memory().unwrap();
        let chat = store.create_chat("Pinned", None, "").unwrap();

        store.set_pinned(&chat.id, true).unwrap();
        store
            .set_tags(&chat.id, &["work", "ideas", "work"])
            .unwrap();

        assert!(store.get_chat(&chat.id).unwrap().unwrap().pinned);
        assert_eq!(store.get_tags(&chat.id).unwrap(), ["ideas", "work"]);

        store.set_pinned(&chat.id, false).unwrap();
        store.set_tags(&chat.id, &[]).unwrap();
        assert!(!store.get_chat(&chat.id).unwrap().unwrap().pinned);
        assert!(store.get_tags(&chat.id).unwrap().is_empty());
    }

    #[test]
    fn E02_C6_migrations_run_on_an_empty_database_and_are_safe_to_run_twice() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join("chats.db");

        let first = Store::open(&path).unwrap();
        let chat = first.create_chat("Survives reopen", None, "").unwrap();
        drop(first);

        let second = Store::open(&path).unwrap();
        assert_eq!(second.get_chat(&chat.id).unwrap(), Some(chat));
    }

    #[test]
    fn E02_C10_search_finds_chats_by_title_or_message_text() {
        let store = Store::open_in_memory().unwrap();
        let by_title = store.create_chat("Release notes", None, "").unwrap();
        let by_message = store.create_chat("Untitled", None, "").unwrap();
        let other = store.create_chat("Trip ideas", None, "").unwrap();
        store
            .add_message(&by_message.id, "user", "Check the nginx logs")
            .unwrap();
        store
            .add_message(&other.id, "user", "100% sure_thing")
            .unwrap();

        let found_by_title = store.search_chat_ids("release").unwrap();
        assert_eq!(found_by_title, std::slice::from_ref(&by_title.id));
        let found_by_message = store.search_chat_ids("NGINX").unwrap();
        assert_eq!(found_by_message, std::slice::from_ref(&by_message.id));
        assert!(store.search_chat_ids("no such text").unwrap().is_empty());
        // % and _ are literal characters, not wildcards
        assert_eq!(
            store.search_chat_ids("100%").unwrap(),
            std::slice::from_ref(&other.id)
        );
        assert!(store.search_chat_ids("5_s").unwrap().is_empty());
    }

    #[test]
    fn E02_C29_project_settings_are_saved_and_read_back_unchanged() {
        let store = Store::open_in_memory().unwrap();
        let project = store.create_project("Infra", "", "gpt-5").unwrap();
        let instructions = "Answer briefly.\nUse \"quotes\" and ünïcode 日本語.";

        store
            .update_project(&project.id, "Infra ops", instructions, "gpt-4.1")
            .unwrap();

        let saved = store.get_project(&project.id).unwrap().unwrap();
        assert_eq!(saved.name, "Infra ops");
        assert_eq!(saved.instructions, instructions);
        assert_eq!(saved.default_model, "gpt-4.1");
    }

    #[test]
    fn E02_C26_the_model_chosen_for_a_chat_is_saved_on_the_chat() {
        let store = Store::open_in_memory().unwrap();
        let chat = store.create_chat("Chat", None, "gpt-5").unwrap();

        store.set_model(&chat.id, "gpt-4.1").unwrap();

        assert_eq!(store.get_chat(&chat.id).unwrap().unwrap().model, "gpt-4.1");
    }

    #[test]
    fn a_chat_can_move_into_and_out_of_a_project() {
        let store = Store::open_in_memory().unwrap();
        let project = store.create_project("Research", "", "").unwrap();
        let chat = store.create_chat("Notes", None, "").unwrap();

        store.move_chat(&chat.id, Some(&project.id)).unwrap();
        assert_eq!(
            store.get_chat(&chat.id).unwrap().unwrap().project_id,
            Some(project.id)
        );

        store.move_chat(&chat.id, None).unwrap();
        assert_eq!(store.get_chat(&chat.id).unwrap().unwrap().project_id, None);
    }

    #[test]
    #[allow(non_snake_case)]
    fn E02_C33_a_chat_can_be_renamed_and_an_empty_title_is_refused() {
        let store = Store::open_in_memory().unwrap();
        let chat = store.create_chat("Old", None, "").unwrap();

        store.rename_chat(&chat.id, "  New name ").unwrap();
        assert_eq!(store.get_chat(&chat.id).unwrap().unwrap().title, "New name");

        assert!(store.rename_chat(&chat.id, "   ").is_err());
        assert_eq!(store.get_chat(&chat.id).unwrap().unwrap().title, "New name");
    }

    #[test]
    #[allow(non_snake_case)]
    fn E03_C12_deleting_a_chat_deletes_its_vault() {
        let store = Store::open_in_memory().unwrap();
        let chat = store.create_chat("Secrets", None, "").unwrap();
        let other = store.create_chat("Other", None, "").unwrap();
        store
            .save_vault_entry(&chat.id, "<EMAIL_1>", "a@b.example")
            .unwrap();
        store
            .save_vault_entry(&chat.id, "<EMAIL_1>", "a@b.example")
            .unwrap();
        store
            .save_vault_entry(&other.id, "<EMAIL_1>", "c@d.example")
            .unwrap();
        assert_eq!(store.vault_entries(&chat.id).unwrap().len(), 1);

        store.delete_chat(&chat.id).unwrap();

        assert!(store.vault_entries(&chat.id).unwrap().is_empty());
        assert_eq!(store.vault_entries(&other.id).unwrap().len(), 1);
    }

    #[test]
    fn a_message_with_an_unknown_role_is_rejected() {
        let store = Store::open_in_memory().unwrap();
        let chat = store.create_chat("Roles", None, "").unwrap();
        assert!(store.add_message(&chat.id, "robot", "beep").is_err());
    }

    #[test]
    #[allow(non_snake_case)]
    fn E12_C19_a_chat_knows_where_its_title_came_from() {
        let store = Store::open_in_memory().unwrap();
        let fresh = store.create_chat("New chat", None, "").unwrap();
        let named = store.create_chat("Release notes", None, "").unwrap();
        assert_eq!(fresh.title_source, "default");
        assert_eq!(named.title_source, "user");
        store.rename_chat(&fresh.id, "Mine").unwrap();
        assert_eq!(
            store.get_chat(&fresh.id).unwrap().unwrap().title_source,
            "user"
        );
    }

    #[test]
    #[allow(non_snake_case)]
    fn E12_C19_a_database_of_the_previous_version_gets_the_right_source_for_every_chat() {
        let mut connection = Connection::open_in_memory().unwrap();
        connection
            .pragma_update(None, "foreign_keys", 1_i64)
            .unwrap();
        super::super::migrations::migrate_to(&mut connection, 5).unwrap();
        connection
            .execute_batch(
                "INSERT INTO chats (id, title, created_at, updated_at) VALUES ('a', 'New chat', 1, 1);
                 INSERT INTO chats (id, title, created_at, updated_at) VALUES ('b', 'Trip plan', 1, 1);",
            )
            .unwrap();
        let store = Store::from_connection(connection).unwrap();
        assert_eq!(
            store.get_chat("a").unwrap().unwrap().title_source,
            "default"
        );
        assert_eq!(store.get_chat("b").unwrap().unwrap().title_source, "user");
    }

    #[test]
    #[allow(non_snake_case)]
    fn E12_C20_the_ai_title_is_set_once_trimmed_and_cut_to_60_characters() {
        let store = Store::open_in_memory().unwrap();
        let chat = store.create_chat("New chat", None, "").unwrap();
        assert!(!store.set_auto_title(&chat.id, "   ").unwrap());
        let long = "x".repeat(80);
        assert!(
            store
                .set_auto_title(&chat.id, &format!("  {long}  "))
                .unwrap()
        );
        let saved = store.get_chat(&chat.id).unwrap().unwrap();
        assert_eq!(saved.title.chars().count(), 60);
        assert_eq!(saved.title_source, "auto");
    }

    #[test]
    #[allow(non_snake_case)]
    fn E12_C21_a_title_of_the_user_or_an_earlier_ai_title_is_never_replaced() {
        let store = Store::open_in_memory().unwrap();
        let typed = store.create_chat("New chat", None, "").unwrap();
        store.rename_chat(&typed.id, "New chat").unwrap();
        assert!(!store.set_auto_title(&typed.id, "AI title").unwrap());
        assert_eq!(
            store.get_chat(&typed.id).unwrap().unwrap().title,
            "New chat"
        );

        let chat = store.create_chat("New chat", None, "").unwrap();
        assert!(store.set_auto_title(&chat.id, "First").unwrap());
        assert!(!store.set_auto_title(&chat.id, "Second").unwrap());
        assert_eq!(store.get_chat(&chat.id).unwrap().unwrap().title, "First");
        store.rename_chat(&chat.id, "Mine").unwrap();
        assert!(!store.set_auto_title(&chat.id, "Third").unwrap());
        assert_eq!(store.get_chat(&chat.id).unwrap().unwrap().title, "Mine");
    }

    #[test]
    fn E25_C12_a_summary_is_saved_on_the_chat_and_the_messages_stay() {
        let store = Store::open_in_memory().unwrap();
        let chat = store.create_chat("New chat", None, "").unwrap();
        assert_eq!(store.get_summary(&chat.id).unwrap(), None);
        let first = store.add_message(&chat.id, "user", "hello").unwrap();
        store
            .set_summary(&chat.id, "They said hello.", first.id)
            .unwrap();
        assert_eq!(
            store.get_summary(&chat.id).unwrap(),
            Some(("They said hello.".to_string(), first.id))
        );
        store.set_summary(&chat.id, "Newer.", first.id + 5).unwrap();
        assert_eq!(
            store.get_summary(&chat.id).unwrap(),
            Some(("Newer.".to_string(), first.id + 5))
        );
        // the original message is untouched (E25-C13)
        assert_eq!(store.list_messages(&chat.id).unwrap()[0].text, "hello");
        assert_eq!(store.get_summary("missing").unwrap(), None);
    }
}
