//! The layered summary of a long chat (E26): each compaction adds a level-0 segment that covers
//! the messages after the newest segment, and the oldest segments of a level are merged into one
//! segment a level up. The messages themselves are never changed.

use rusqlite::{OptionalExtension, Row, params};
use serde::Serialize;

use super::store::{Store, now_seconds};

/// One summary segment: the text that stands for the messages `from_id..=upto` of a chat.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SummarySegment {
    pub id: i64,
    pub level: i64,
    /// The first message id it covers (0 for "from the start").
    pub from_id: i64,
    /// The last message id it covers.
    pub upto: i64,
    pub text: String,
}

fn segment_from_row(row: &Row<'_>) -> rusqlite::Result<SummarySegment> {
    Ok(SummarySegment {
        id: row.get("id")?,
        level: row.get("level")?,
        from_id: row.get("from_id")?,
        upto: row.get("upto")?,
        text: row.get("text")?,
    })
}

fn refuse(reason: &str) -> rusqlite::Error {
    rusqlite::Error::InvalidParameterName(reason.to_owned())
}

impl Store {
    /// The active segments of a chat (not merged into another one), oldest first.
    pub fn list_summaries(&self, chat_id: &str) -> rusqlite::Result<Vec<SummarySegment>> {
        let mut statement = self.connection.prepare(
            "SELECT id, level, from_id, upto, text FROM chat_summaries
             WHERE chat_id = ?1 AND merged_into IS NULL ORDER BY upto",
        )?;
        statement
            .query_map([chat_id], segment_from_row)?
            .collect::<rusqlite::Result<Vec<_>>>()
    }

    /// Adds a level-0 segment for the messages `from_id..=upto`. It must start after the newest
    /// active segment, so the segments never overlap.
    pub fn add_summary(
        &self,
        chat_id: &str,
        from_id: i64,
        upto: i64,
        text: &str,
    ) -> rusqlite::Result<SummarySegment> {
        if upto < from_id {
            return Err(refuse("a summary must cover at least one message"));
        }
        let newest: Option<i64> = self
            .connection
            .query_row(
                "SELECT MAX(upto) FROM chat_summaries WHERE chat_id = ?1 AND merged_into IS NULL",
                [chat_id],
                |row| row.get(0),
            )
            .optional()?
            .flatten();
        if newest.is_some_and(|newest| from_id <= newest) {
            return Err(refuse("a summary must start after the newest one"));
        }
        self.connection.execute(
            "INSERT INTO chat_summaries (chat_id, level, from_id, upto, text, created_at)
             VALUES (?1, 0, ?2, ?3, ?4, ?5)",
            params![chat_id, from_id, upto, text, now_seconds()],
        )?;
        Ok(SummarySegment {
            id: self.connection.last_insert_rowid(),
            level: 0,
            from_id,
            upto,
            text: text.to_owned(),
        })
    }

    /// Merges active segments of one level that follow each other into one segment a level up.
    /// The merged segments are kept (marked with the new one) as a record.
    pub fn merge_summaries(
        &self,
        chat_id: &str,
        ids: &[i64],
        text: &str,
    ) -> rusqlite::Result<SummarySegment> {
        if ids.len() < 2 {
            return Err(refuse("at least two summaries are merged"));
        }
        let active = self.list_summaries(chat_id)?;
        let Some(start) = active.iter().position(|segment| segment.id == ids[0]) else {
            return Err(refuse("the summary is not an active one of this chat"));
        };
        let parts = active.get(start..start + ids.len()).unwrap_or_default();
        let in_order = parts.len() == ids.len()
            && parts.iter().zip(ids).all(|(segment, id)| segment.id == *id);
        if !in_order {
            return Err(refuse("the merged summaries must follow each other"));
        }
        let level = parts[0].level;
        if parts.iter().any(|segment| segment.level != level) {
            return Err(refuse("the merged summaries must have the same level"));
        }
        let from_id = parts[0].from_id;
        let upto = parts[parts.len() - 1].upto;

        let transaction = self.connection.unchecked_transaction()?;
        transaction.execute(
            "INSERT INTO chat_summaries (chat_id, level, from_id, upto, text, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![chat_id, level + 1, from_id, upto, text, now_seconds()],
        )?;
        let id = transaction.last_insert_rowid();
        for part in parts {
            transaction.execute(
                "UPDATE chat_summaries SET merged_into = ?1 WHERE id = ?2",
                params![id, part.id],
            )?;
        }
        transaction.commit()?;
        Ok(SummarySegment {
            id,
            level: level + 1,
            from_id,
            upto,
            text: text.to_owned(),
        })
    }
}

#[cfg(test)]
#[allow(non_snake_case)]
mod tests {
    use rusqlite::Connection;

    use super::super::migrations::migrate_to;
    use super::*;

    fn ranges(segments: &[SummarySegment]) -> Vec<(i64, i64, i64)> {
        segments
            .iter()
            .map(|segment| (segment.level, segment.from_id, segment.upto))
            .collect()
    }

    #[test]
    fn E26_C2_segments_stay_in_order_without_overlap_and_merge_a_level_up() {
        let store = Store::open_in_memory().unwrap();
        let chat = store.create_chat("Long", None, "").unwrap();
        assert!(store.list_summaries(&chat.id).unwrap().is_empty());

        let a = store.add_summary(&chat.id, 0, 10, "A").unwrap();
        let b = store.add_summary(&chat.id, 11, 20, "B").unwrap();
        // a segment that starts inside the newest one is refused
        assert!(store.add_summary(&chat.id, 15, 30, "X").is_err());
        assert!(store.add_summary(&chat.id, 40, 30, "X").is_err());
        let c = store.add_summary(&chat.id, 21, 30, "C").unwrap();
        assert_eq!(
            ranges(&store.list_summaries(&chat.id).unwrap()),
            [(0, 0, 10), (0, 11, 20), (0, 21, 30)]
        );

        // only neighbours of the same level merge
        assert!(
            store
                .merge_summaries(&chat.id, &[a.id, c.id], "AC")
                .is_err()
        );
        assert!(store.merge_summaries(&chat.id, &[a.id], "A").is_err());
        let ab = store
            .merge_summaries(&chat.id, &[a.id, b.id], "AB")
            .unwrap();
        assert_eq!((ab.level, ab.from_id, ab.upto), (1, 0, 20));
        let active = store.list_summaries(&chat.id).unwrap();
        assert_eq!(ranges(&active), [(1, 0, 20), (0, 21, 30)]);
        assert_eq!(active[0].text, "AB");
        assert!(
            store
                .merge_summaries(&chat.id, &[ab.id, c.id], "ABC")
                .is_err()
        );

        // another chat does not see them, and deleting the chat removes them
        let other = store.create_chat("Other", None, "").unwrap();
        assert!(store.list_summaries(&other.id).unwrap().is_empty());
        store.delete_chat(&chat.id).unwrap();
        assert!(store.list_summaries(&chat.id).unwrap().is_empty());
    }

    #[test]
    fn E26_C2_an_old_chat_summary_becomes_one_level_zero_segment() {
        let mut connection = Connection::open_in_memory().unwrap();
        connection
            .pragma_update(None, "foreign_keys", 1_i64)
            .unwrap();
        migrate_to(&mut connection, 9).unwrap();
        connection
            .execute_batch(
                "INSERT INTO chats (id, title, created_at, updated_at, summary, summary_upto)
                   VALUES ('c1', 'Old', 1, 2, 'They said hello.', 7);
                 INSERT INTO chats (id, title, created_at, updated_at) VALUES ('c2', 'Plain', 1, 2);",
            )
            .unwrap();

        let store = Store::from_connection(connection).unwrap();
        let moved = store.list_summaries("c1").unwrap();
        assert_eq!(ranges(&moved), [(0, 0, 7)]);
        assert_eq!(moved[0].text, "They said hello.");
        assert!(store.list_summaries("c2").unwrap().is_empty());
    }
}
