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
    /// The message the file was sent with; none while it waits to be sent.
    pub message_id: Option<i64>,
}

fn read(row: &Row) -> rusqlite::Result<Attachment> {
    Ok(Attachment {
        id: row.get("id")?,
        chat_id: row.get("chat_id")?,
        name: row.get("name")?,
        kind: row.get("kind")?,
        size: row.get("size")?,
        message_id: row.get("message_id")?,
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
            message_id: None,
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
            "SELECT id, chat_id, name, kind, size, message_id FROM attachments
             WHERE chat_id = ?1 ORDER BY created_at, rowid",
        )?;
        statement.query_map([chat_id], read)?.collect()
    }

    pub fn get_attachment(&self, id: &str) -> rusqlite::Result<Option<Attachment>> {
        self.connection
            .query_row(
                "SELECT id, chat_id, name, kind, size, message_id FROM attachments WHERE id = ?1",
                [id],
                read,
            )
            .optional()
    }

    /// Marks files as sent with a message.
    pub fn link_attachments(&self, ids: &[String], message_id: i64) -> rusqlite::Result<()> {
        for id in ids {
            self.connection.execute(
                "UPDATE attachments SET message_id = ?1 WHERE id = ?2 AND message_id IS NULL",
                params![message_id, id],
            )?;
        }
        Ok(())
    }

    pub fn delete_attachment(&self, id: &str) -> rusqlite::Result<()> {
        self.connection
            .execute("DELETE FROM attachments WHERE id = ?1", [id])?;
        Ok(())
    }
}
