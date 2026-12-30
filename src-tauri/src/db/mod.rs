//! Local storage for projects, chats and messages (ADR 0002: raw text is stored).
//! Secrets such as tokens and API keys never belong in this database.

mod attachments;
mod folders;
mod migrations;
mod store;
mod summaries;
mod tags;
mod usage;

pub use attachments::Attachment;
pub use folders::Folder;
pub use store::{Chat, Message, MessagePage, Project, Store};
pub use summaries::SummarySegment;
pub use tags::{ChatTag, Tag};
pub use usage::{ChatUsage, Compaction, TokenUse};
