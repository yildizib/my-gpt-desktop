//! The token use a provider reports (E27): the use of each answer is kept on its message, and
//! every compaction of a chat is kept as a record with its size change and its own use.

use rusqlite::{OptionalExtension, Row, params};
use serde::{Deserialize, Serialize};

use super::store::{Store, now_seconds};

/// The tokens one request sent and received, as the provider reported them.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TokenUse {
    pub input: i64,
    pub output: i64,
}

/// What a chat used so far: answers and compactions apart, and the last answer's use.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatUsage {
    pub answers: TokenUse,
    pub compactions: TokenUse,
    /// The use of the newest answer that has a report.
    pub last: Option<TokenUse>,
}

/// One compaction of a chat; it is shown after the message `after_id`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Compaction {
    pub id: i64,
    pub after_id: i64,
    pub before_tokens: i64,
    pub after_tokens: i64,
    pub text: String,
    pub usage: Option<TokenUse>,
}

fn token_use(input: Option<i64>, output: Option<i64>) -> Option<TokenUse> {
    match (input, output) {
        (None, None) => None,
        (input, output) => Some(TokenUse {
            input: input.unwrap_or(0),
            output: output.unwrap_or(0),
        }),
    }
}

fn compaction_from_row(row: &Row<'_>) -> rusqlite::Result<Compaction> {
    Ok(Compaction {
        id: row.get("id")?,
        after_id: row.get("after_id")?,
        before_tokens: row.get("before_tokens")?,
        after_tokens: row.get("after_tokens")?,
        text: row.get("text")?,
        usage: token_use(row.get("input_tokens")?, row.get("output_tokens")?),
    })
}

impl Store {
    /// Keeps the use the provider reported for an answer on its message (E27-C1).
    pub fn set_message_usage(
        &self,
        chat_id: &str,
        message_id: i64,
        usage: TokenUse,
    ) -> rusqlite::Result<()> {
        let changed = self.connection.execute(
            "UPDATE messages SET input_tokens = ?3, output_tokens = ?4
             WHERE chat_id = ?1 AND id = ?2",
            params![chat_id, message_id, usage.input, usage.output],
        )?;
        if changed == 0 {
            return Err(rusqlite::Error::QueryReturnedNoRows);
        }
        Ok(())
    }

    /// A chat's use: the answers' and the compactions' totals and the last answer's use (E27-C1).
    pub fn chat_usage(&self, chat_id: &str) -> rusqlite::Result<ChatUsage> {
        let answers = self.connection.query_row(
            "SELECT COALESCE(SUM(input_tokens), 0), COALESCE(SUM(output_tokens), 0)
             FROM messages WHERE chat_id = ?1",
            [chat_id],
            |row| {
                Ok(TokenUse {
                    input: row.get(0)?,
                    output: row.get(1)?,
                })
            },
        )?;
        let compactions = self.connection.query_row(
            "SELECT COALESCE(SUM(input_tokens), 0), COALESCE(SUM(output_tokens), 0)
             FROM chat_compactions WHERE chat_id = ?1",
            [chat_id],
            |row| {
                Ok(TokenUse {
                    input: row.get(0)?,
                    output: row.get(1)?,
                })
            },
        )?;
        let last = self
            .connection
            .query_row(
                "SELECT input_tokens, output_tokens FROM messages
                 WHERE chat_id = ?1 AND (input_tokens IS NOT NULL OR output_tokens IS NOT NULL)
                 ORDER BY id DESC LIMIT 1",
                [chat_id],
                |row| Ok(token_use(row.get(0)?, row.get(1)?)),
            )
            .optional()?
            .flatten();
        Ok(ChatUsage {
            answers,
            compactions,
            last,
        })
    }

    /// Keeps a record of a compaction that follows the message `after_id` (E27-C2).
    pub fn add_compaction(
        &self,
        chat_id: &str,
        after_id: i64,
        before_tokens: i64,
        after_tokens: i64,
        text: &str,
        usage: Option<TokenUse>,
    ) -> rusqlite::Result<Compaction> {
        self.connection.execute(
            "INSERT INTO chat_compactions
               (chat_id, after_id, before_tokens, after_tokens, text, input_tokens, output_tokens,
                created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
            params![
                chat_id,
                after_id,
                before_tokens,
                after_tokens,
                text,
                usage.map(|usage| usage.input),
                usage.map(|usage| usage.output),
                now_seconds()
            ],
        )?;
        Ok(Compaction {
            id: self.connection.last_insert_rowid(),
            after_id,
            before_tokens,
            after_tokens,
            text: text.to_owned(),
            usage,
        })
    }

    /// The compactions of a chat that follow the message `from_id` or a later one, in order
    /// (E27-C2).
    pub fn list_compactions(
        &self,
        chat_id: &str,
        from_id: i64,
    ) -> rusqlite::Result<Vec<Compaction>> {
        let mut statement = self.connection.prepare(
            "SELECT id, after_id, before_tokens, after_tokens, text, input_tokens, output_tokens
             FROM chat_compactions WHERE chat_id = ?1 AND after_id >= ?2
             ORDER BY after_id, id",
        )?;
        statement
            .query_map(params![chat_id, from_id], compaction_from_row)?
            .collect::<rusqlite::Result<Vec<_>>>()
    }
}

#[cfg(test)]
#[allow(non_snake_case)]
mod tests {
    use super::*;

    fn tokens(input: i64, output: i64) -> TokenUse {
        TokenUse { input, output }
    }

    #[test]
    fn E27_C1_answer_use_is_kept_and_summed_per_chat() {
        let store = Store::open_in_memory().unwrap();
        let chat = store.create_chat("Usage", None, "").unwrap();
        let empty = store.chat_usage(&chat.id).unwrap();
        assert_eq!(empty.answers, tokens(0, 0));
        assert_eq!(empty.compactions, tokens(0, 0));
        assert_eq!(empty.last, None);

        store.add_message(&chat.id, "user", "hi").unwrap();
        let first = store.add_message(&chat.id, "assistant", "hello").unwrap();
        store
            .set_message_usage(&chat.id, first.id, tokens(100, 20))
            .unwrap();
        store.add_message(&chat.id, "user", "more").unwrap();
        let second = store.add_message(&chat.id, "assistant", "sure").unwrap();
        store
            .set_message_usage(&chat.id, second.id, tokens(150, 30))
            .unwrap();
        // an answer without a report changes neither the totals nor the last use
        store
            .add_message(&chat.id, "assistant", "no report")
            .unwrap();
        store
            .add_compaction(&chat.id, second.id, 900, 90, "S", Some(tokens(800, 60)))
            .unwrap();

        let usage = store.chat_usage(&chat.id).unwrap();
        assert_eq!(usage.answers, tokens(250, 50));
        assert_eq!(usage.compactions, tokens(800, 60));
        assert_eq!(usage.last, Some(tokens(150, 30)));

        // a message of another chat is not counted, and cannot be given use through this chat
        let other = store.create_chat("Other", None, "").unwrap();
        let theirs = store.add_message(&other.id, "assistant", "x").unwrap();
        assert!(
            store
                .set_message_usage(&chat.id, theirs.id, tokens(5, 5))
                .is_err()
        );
        store
            .set_message_usage(&other.id, theirs.id, tokens(7, 3))
            .unwrap();
        assert_eq!(store.chat_usage(&chat.id).unwrap().answers, tokens(250, 50));
        assert_eq!(store.chat_usage(&other.id).unwrap().answers, tokens(7, 3));

        // deleting the chat removes its use
        store.delete_chat(&chat.id).unwrap();
        let gone = store.chat_usage(&chat.id).unwrap();
        assert_eq!(gone.answers, tokens(0, 0));
        assert_eq!(gone.compactions, tokens(0, 0));
        assert_eq!(gone.last, None);
    }

    #[test]
    fn E27_C2_compactions_are_kept_in_order_from_a_message_on() {
        let store = Store::open_in_memory().unwrap();
        let chat = store.create_chat("Long", None, "").unwrap();
        let later = store
            .add_compaction(&chat.id, 40, 5_000, 400, "Later", None)
            .unwrap();
        let early = store
            .add_compaction(&chat.id, 10, 9_000, 600, "Early", Some(tokens(8_000, 500)))
            .unwrap();
        assert_eq!(early.usage, Some(tokens(8_000, 500)));

        let all = store.list_compactions(&chat.id, 0).unwrap();
        assert_eq!(all, [early.clone(), later.clone()]);
        assert_eq!(
            (all[0].after_id, all[0].before_tokens, all[0].after_tokens),
            (10, 9_000, 600)
        );
        assert_eq!(all[0].text, "Early");
        assert_eq!(all[1].usage, None);

        assert_eq!(store.list_compactions(&chat.id, 11).unwrap(), [later]);
        assert!(store.list_compactions(&chat.id, 41).unwrap().is_empty());

        let other = store.create_chat("Other", None, "").unwrap();
        assert!(store.list_compactions(&other.id, 0).unwrap().is_empty());
        store.delete_chat(&chat.id).unwrap();
        assert!(store.list_compactions(&chat.id, 0).unwrap().is_empty());
    }
}
