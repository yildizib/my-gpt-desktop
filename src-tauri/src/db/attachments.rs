//! The record of a file attached to a chat. The file itself is kept by `crate::attachments`.

use rusqlite::{OptionalExtension, Row, params};
use serde::Serialize;

use super::store::{Store, new_id, now_seconds};

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Attachment {
    pub id: String,
    pub chat_id: String,
    pub name: String,
    /// `image`, `pdf`, `docx`, `xlsx` or `text`
    pub kind: String,
    pub size: i64,
}

fn read(row: &Row) -> rusqlite::Result<Attachment> {
    Ok(Attachment {
        id: row.get("id")?,
        chat_id: row.get("chat_id")?,
        name: row.get("name")?,
        kind: row.get("kind")?,
        size: row.get("size")?,
    })
}

impl Store {
    pub fn add_attachment(
        &self,
        chat_id: &str,
        name: &str,
        kind: &str,
        size: i64,
    ) -> rusqlite::Result<Attachment> {
        let attachment = Attachment {
            id: new_id(),
            chat_id: chat_id.to_owned(),
            name: name.to_owned(),
            kind: kind.to_owned(),
            size,
        };
        self.connection.execute(
            "INSERT INTO attachments (id, chat_id, name, kind, size, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![
                attachment.id,
                attachment.chat_id,
                attachment.name,
                attachment.kind,
                attachment.size,
                now_seconds()
            ],
        )?;
        Ok(attachment)
    }

    pub fn list_attachments(&self, chat_id: &str) -> rusqlite::Result<Vec<Attachment>> {
        let mut statement = self.connection.prepare(
            "SELECT id, chat_id, name, kind, size FROM attachments
             WHERE chat_id = ?1 ORDER BY created_at, rowid",
        )?;
        statement.query_map([chat_id], read)?.collect()
    }

    pub fn get_attachment(&self, id: &str) -> rusqlite::Result<Option<Attachment>> {
        self.connection
            .query_row(
                "SELECT id, chat_id, name, kind, size FROM attachments WHERE id = ?1",
                [id],
                read,
            )
            .optional()
    }

    pub fn delete_attachment(&self, id: &str) -> rusqlite::Result<()> {
        self.connection
            .execute("DELETE FROM attachments WHERE id = ?1", [id])?;
        Ok(())
    }
}
