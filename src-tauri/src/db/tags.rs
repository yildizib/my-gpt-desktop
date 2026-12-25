//! Tags: coloured labels a chat can carry. A name is unique ignoring case; deleting a tag removes
//! it from every chat.

use rusqlite::{Row, params};
use serde::Serialize;

use super::store::{Store, new_id, now_seconds};

const MAX_NAME_CHARS: usize = 40;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Tag {
    pub id: String,
    pub name: String,
    /// `#rrggbb`
    pub color: String,
}

/// One tag on one chat.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatTag {
    pub chat_id: String,
    pub tag_id: String,
}

fn refuse<T>(reason: impl Into<String>) -> rusqlite::Result<T> {
    Err(rusqlite::Error::InvalidParameterName(reason.into()))
}

fn clean_name(name: &str) -> rusqlite::Result<String> {
    let name = name.trim();
    if name.is_empty() {
        return refuse("A tag name cannot be empty.");
    }
    if name.chars().count() > MAX_NAME_CHARS {
        return refuse(format!(
            "A tag name can have at most {MAX_NAME_CHARS} characters."
        ));
    }
    Ok(name.to_owned())
}

fn clean_color(color: &str) -> rusqlite::Result<String> {
    let color = color.trim();
    let digits = color.strip_prefix('#').unwrap_or("");
    if digits.len() == 6 && digits.chars().all(|c| c.is_ascii_hexdigit()) {
        Ok(color.to_ascii_lowercase())
    } else {
        refuse("A tag colour must look like #1a2b3c.")
    }
}

fn tag_from_row(row: &Row<'_>) -> rusqlite::Result<Tag> {
    Ok(Tag {
        id: row.get(0)?,
        name: row.get(1)?,
        color: row.get(2)?,
    })
}

impl Store {
    fn tag_name_taken(&self, name: &str, except: Option<&str>) -> rusqlite::Result<bool> {
        self.connection.query_row(
            "SELECT EXISTS(SELECT 1 FROM tags WHERE name = ?1 COLLATE NOCASE AND id IS NOT ?2)",
            params![name, except],
            |row| row.get(0),
        )
    }

    /// Every tag, by name.
    pub fn list_tags(&self) -> rusqlite::Result<Vec<Tag>> {
        let mut statement = self
            .connection
            .prepare("SELECT id, name, color FROM tags ORDER BY name COLLATE NOCASE")?;
        statement
            .query_map([], tag_from_row)?
            .collect::<rusqlite::Result<Vec<Tag>>>()
    }

    pub fn create_tag(&self, name: &str, color: &str) -> rusqlite::Result<Tag> {
        let name = clean_name(name)?;
        let color = clean_color(color)?;
        if self.tag_name_taken(&name, None)? {
            return refuse(format!("There is already a tag named \"{name}\"."));
        }
        let tag = Tag {
            id: new_id(),
            name,
            color,
        };
        self.connection.execute(
            "INSERT INTO tags (id, name, color, created_at) VALUES (?1, ?2, ?3, ?4)",
            params![tag.id, tag.name, tag.color, now_seconds()],
        )?;
        Ok(tag)
    }

    /// Changes the name and the colour of a tag.
    pub fn update_tag(&self, id: &str, name: &str, color: &str) -> rusqlite::Result<()> {
        let name = clean_name(name)?;
        let color = clean_color(color)?;
        if self.tag_name_taken(&name, Some(id))? {
            return refuse(format!("There is already a tag named \"{name}\"."));
        }
        let changed = self.connection.execute(
            "UPDATE tags SET name = ?2, color = ?3 WHERE id = ?1",
            params![id, name, color],
        )?;
        if changed == 0 {
            return refuse("That tag does not exist any more.");
        }
        Ok(())
    }

    /// Deletes a tag and takes it off every chat.
    pub fn delete_tag(&self, id: &str) -> rusqlite::Result<()> {
        self.connection
            .execute("DELETE FROM tags WHERE id = ?1", [id])?;
        Ok(())
    }

    /// Every tag on every chat.
    pub fn list_chat_tags(&self) -> rusqlite::Result<Vec<ChatTag>> {
        let mut statement = self
            .connection
            .prepare("SELECT chat_id, tag_id FROM chat_tag_links ORDER BY chat_id, tag_id")?;
        statement
            .query_map([], |row| {
                Ok(ChatTag {
                    chat_id: row.get(0)?,
                    tag_id: row.get(1)?,
                })
            })?
            .collect::<rusqlite::Result<Vec<ChatTag>>>()
    }

    pub fn add_chat_tag(&self, chat_id: &str, tag_id: &str) -> rusqlite::Result<()> {
        if self.get_chat(chat_id)?.is_none() {
            return refuse("That chat does not exist any more.");
        }
        let exists: bool = self.connection.query_row(
            "SELECT EXISTS(SELECT 1 FROM tags WHERE id = ?1)",
            [tag_id],
            |row| row.get(0),
        )?;
        if !exists {
            return refuse("That tag does not exist any more.");
        }
        self.connection.execute(
            "INSERT OR IGNORE INTO chat_tag_links (chat_id, tag_id) VALUES (?1, ?2)",
            params![chat_id, tag_id],
        )?;
        Ok(())
    }

    pub fn remove_chat_tag(&self, chat_id: &str, tag_id: &str) -> rusqlite::Result<()> {
        self.connection.execute(
            "DELETE FROM chat_tag_links WHERE chat_id = ?1 AND tag_id = ?2",
            params![chat_id, tag_id],
        )?;
        Ok(())
    }
}

#[cfg(test)]
#[allow(non_snake_case)]
mod tests {
    use rusqlite::Connection;

    use super::super::migrations::migrate_to;
    use super::*;

    fn reason<T: std::fmt::Debug>(result: rusqlite::Result<T>) -> String {
        match result.unwrap_err() {
            rusqlite::Error::InvalidParameterName(reason) => reason,
            other => other.to_string(),
        }
    }

    #[test]
    fn E12_C9_a_tag_has_a_name_and_a_colour_and_is_added_to_and_removed_from_a_chat() {
        let store = Store::open_in_memory().unwrap();
        let chat = store.create_chat("Chat", None, "").unwrap();
        let tag = store.create_tag("  Urgent ", "#FF0000").unwrap();
        assert_eq!(
            (tag.name.as_str(), tag.color.as_str()),
            ("Urgent", "#ff0000")
        );

        store.add_chat_tag(&chat.id, &tag.id).unwrap();
        store.add_chat_tag(&chat.id, &tag.id).unwrap();
        let links = store.list_chat_tags().unwrap();
        assert_eq!(
            links,
            [ChatTag {
                chat_id: chat.id.clone(),
                tag_id: tag.id.clone()
            }]
        );

        store.remove_chat_tag(&chat.id, &tag.id).unwrap();
        assert!(store.list_chat_tags().unwrap().is_empty());
        assert_eq!(store.list_tags().unwrap().len(), 1);
    }

    #[test]
    fn E12_C9_a_tag_is_renamed_recoloured_and_deleted_from_every_chat() {
        let store = Store::open_in_memory().unwrap();
        let one = store.create_chat("One", None, "").unwrap();
        let two = store.create_chat("Two", None, "").unwrap();
        let tag = store.create_tag("Idea", "#00ff00").unwrap();
        store.add_chat_tag(&one.id, &tag.id).unwrap();
        store.add_chat_tag(&two.id, &tag.id).unwrap();

        store.update_tag(&tag.id, "Plan", "#0000ff").unwrap();
        let saved = &store.list_tags().unwrap()[0];
        assert_eq!(
            (saved.name.as_str(), saved.color.as_str()),
            ("Plan", "#0000ff")
        );
        assert_eq!(store.list_chat_tags().unwrap().len(), 2);

        store.delete_tag(&tag.id).unwrap();
        assert!(store.list_tags().unwrap().is_empty());
        assert!(store.list_chat_tags().unwrap().is_empty());
        assert!(store.get_chat(&one.id).unwrap().is_some());
    }

    #[test]
    fn E12_C10_tag_names_are_unique_ignoring_case_and_bad_input_is_refused() {
        let store = Store::open_in_memory().unwrap();
        let work = store.create_tag("Work", "#111111").unwrap();
        assert!(reason(store.create_tag("work", "#222222")).contains("already a tag"));
        let home = store.create_tag("Home", "#222222").unwrap();
        assert!(reason(store.update_tag(&home.id, "WORK", "#222222")).contains("already a tag"));
        store.update_tag(&work.id, "WORK", "#333333").unwrap();
        assert!(reason(store.create_tag("  ", "#222222")).contains("cannot be empty"));
        assert!(reason(store.create_tag(&"x".repeat(41), "#222222")).contains("40"));
        assert!(reason(store.create_tag("Blue", "blue")).contains("colour"));
        assert!(reason(store.create_tag("Blue", "#12345")).contains("colour"));
        assert!(reason(store.update_tag("missing", "Z", "#222222")).contains("does not exist"));
    }

    #[test]
    fn E12_C11_tags_of_the_previous_version_are_kept_when_the_database_is_upgraded() {
        let mut connection = Connection::open_in_memory().unwrap();
        connection
            .pragma_update(None, "foreign_keys", 1_i64)
            .unwrap();
        migrate_to(&mut connection, 4).unwrap();
        connection
            .execute_batch(
                "INSERT INTO chats (id, title, created_at, updated_at) VALUES ('c1', 'One', 1, 1);
                 INSERT INTO chats (id, title, created_at, updated_at) VALUES ('c2', 'Two', 1, 1);
                 INSERT INTO chat_tags (chat_id, tag) VALUES ('c1', 'Work');
                 INSERT INTO chat_tags (chat_id, tag) VALUES ('c2', 'work');
                 INSERT INTO chat_tags (chat_id, tag) VALUES ('c2', 'ideas');",
            )
            .unwrap();

        let store = Store::from_connection(connection).unwrap();

        let names: Vec<String> = store
            .list_tags()
            .unwrap()
            .into_iter()
            .map(|t| t.name)
            .collect();
        assert_eq!(names, ["ideas", "Work"]);
        assert_eq!(store.list_chat_tags().unwrap().len(), 3);
    }

    #[test]
    fn E12_C11_deleting_a_chat_removes_its_tag_links_but_keeps_the_tag() {
        let store = Store::open_in_memory().unwrap();
        let chat = store.create_chat("Chat", None, "").unwrap();
        let tag = store.create_tag("Keep", "#123456").unwrap();
        store.add_chat_tag(&chat.id, &tag.id).unwrap();
        store.delete_chat(&chat.id).unwrap();
        assert!(store.list_chat_tags().unwrap().is_empty());
        assert_eq!(store.list_tags().unwrap().len(), 1);
    }
}
