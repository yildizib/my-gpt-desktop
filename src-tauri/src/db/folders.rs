//! Folders: a tree that sorts chats, inside a project or standalone. A folder nests up to
//! `MAX_DEPTH` levels, a name is unique in its place, and a folder that still holds chats or folders
//! cannot be deleted. A chat in a folder always has the folder's project.

use rusqlite::{OptionalExtension, Row, params};
use serde::Serialize;

use super::store::{Chat, Store, new_id, now_seconds};

/// How many levels of folders may be nested.
pub const MAX_DEPTH: usize = 3;
const MAX_NAME_CHARS: usize = 100;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Folder {
    pub id: String,
    pub name: String,
    pub parent_id: Option<String>,
    pub project_id: Option<String>,
}

/// A refusal with a reason written for the user.
fn refuse<T>(reason: impl Into<String>) -> rusqlite::Result<T> {
    Err(rusqlite::Error::InvalidParameterName(reason.into()))
}

fn too_deep<T>() -> rusqlite::Result<T> {
    refuse(format!("Folders can be nested up to {MAX_DEPTH} levels."))
}

fn clean_name(name: &str) -> rusqlite::Result<String> {
    let name = name.trim();
    if name.is_empty() {
        return refuse("A folder name cannot be empty.");
    }
    if name.chars().count() > MAX_NAME_CHARS {
        return refuse(format!(
            "A folder name can have at most {MAX_NAME_CHARS} characters."
        ));
    }
    Ok(name.to_owned())
}

fn folder_from_row(row: &Row<'_>) -> rusqlite::Result<Folder> {
    Ok(Folder {
        id: row.get(0)?,
        name: row.get(1)?,
        parent_id: row.get(2)?,
        project_id: row.get(3)?,
    })
}

const COLUMNS: &str = "id, name, parent_id, project_id";

impl Store {
    pub fn get_folder(&self, id: &str) -> rusqlite::Result<Option<Folder>> {
        self.connection
            .query_row(
                &format!("SELECT {COLUMNS} FROM folders WHERE id = ?1"),
                [id],
                folder_from_row,
            )
            .optional()
    }

    fn existing_folder(&self, id: &str) -> rusqlite::Result<Folder> {
        match self.get_folder(id)? {
            Some(folder) => Ok(folder),
            None => refuse("That folder does not exist any more."),
        }
    }

    /// Every folder, by name.
    pub fn list_folders(&self) -> rusqlite::Result<Vec<Folder>> {
        let mut statement = self.connection.prepare(&format!(
            "SELECT {COLUMNS} FROM folders ORDER BY name COLLATE NOCASE, rowid"
        ))?;
        statement
            .query_map([], folder_from_row)?
            .collect::<rusqlite::Result<Vec<Folder>>>()
    }

    /// The level of a folder: 1 for a top-level folder.
    fn depth_of(&self, id: &str) -> rusqlite::Result<usize> {
        let mut depth = 0;
        let mut current = Some(id.to_owned());
        while let Some(folder_id) = current {
            depth += 1;
            if depth > MAX_DEPTH + 1 {
                break;
            }
            current = self.existing_folder(&folder_id)?.parent_id;
        }
        Ok(depth)
    }

    /// How many levels a folder and everything inside it take: 1 for a folder without folders.
    fn height_of(&self, id: &str) -> rusqlite::Result<usize> {
        let mut statement = self
            .connection
            .prepare("SELECT id FROM folders WHERE parent_id = ?1")?;
        let children = statement
            .query_map([id], |row| row.get::<_, String>(0))?
            .collect::<rusqlite::Result<Vec<String>>>()?;
        let mut deepest = 0;
        for child in children {
            deepest = deepest.max(self.height_of(&child)?);
        }
        Ok(1 + deepest)
    }

    /// Whether `candidate` is `folder` or lies somewhere inside it.
    fn is_inside(&self, candidate: &str, folder: &str) -> rusqlite::Result<bool> {
        let mut current = Some(candidate.to_owned());
        let mut steps = 0;
        while let Some(id) = current {
            if id == folder {
                return Ok(true);
            }
            steps += 1;
            if steps > MAX_DEPTH + 1 {
                break;
            }
            current = self.existing_folder(&id)?.parent_id;
        }
        Ok(false)
    }

    fn name_is_taken(
        &self,
        name: &str,
        parent_id: Option<&str>,
        project_id: Option<&str>,
        except: Option<&str>,
    ) -> rusqlite::Result<bool> {
        self.connection.query_row(
            "SELECT EXISTS(SELECT 1 FROM folders
               WHERE name = ?1 COLLATE NOCASE AND parent_id IS ?2 AND project_id IS ?3
                 AND id IS NOT ?4)",
            params![name, parent_id, project_id, except],
            |row| row.get(0),
        )
    }

    /// Makes a folder. In a parent folder it takes the parent's project.
    pub fn create_folder(
        &self,
        name: &str,
        parent_id: Option<&str>,
        project_id: Option<&str>,
    ) -> rusqlite::Result<Folder> {
        let name = clean_name(name)?;
        let project_id = match parent_id {
            Some(parent) => {
                if self.depth_of(parent)? >= MAX_DEPTH {
                    return too_deep();
                }
                self.existing_folder(parent)?.project_id
            }
            None => project_id.map(str::to_owned),
        };
        if self.name_is_taken(&name, parent_id, project_id.as_deref(), None)? {
            return refuse(format!(
                "There is already a folder named \"{name}\" in this place."
            ));
        }
        let folder = Folder {
            id: new_id(),
            name,
            parent_id: parent_id.map(str::to_owned),
            project_id,
        };
        self.connection.execute(
            "INSERT INTO folders (id, name, parent_id, project_id, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5)",
            params![
                folder.id,
                folder.name,
                folder.parent_id,
                folder.project_id,
                now_seconds()
            ],
        )?;
        Ok(folder)
    }

    pub fn rename_folder(&self, id: &str, name: &str) -> rusqlite::Result<()> {
        let name = clean_name(name)?;
        let folder = self.existing_folder(id)?;
        if self.name_is_taken(
            &name,
            folder.parent_id.as_deref(),
            folder.project_id.as_deref(),
            Some(id),
        )? {
            return refuse(format!(
                "There is already a folder named \"{name}\" in this place."
            ));
        }
        self.connection.execute(
            "UPDATE folders SET name = ?1 WHERE id = ?2",
            params![name, id],
        )?;
        Ok(())
    }

    /// Moves a folder with everything in it into another folder, or to the top of a project (or of
    /// the standalone chats). The folders and chats inside take the new project.
    pub fn move_folder(
        &self,
        id: &str,
        parent_id: Option<&str>,
        project_id: Option<&str>,
    ) -> rusqlite::Result<()> {
        let folder = self.existing_folder(id)?;
        let project_id = match parent_id {
            Some(parent) => {
                if self.is_inside(parent, id)? {
                    return refuse(
                        "A folder cannot be moved into itself or one of its own folders.",
                    );
                }
                if self.depth_of(parent)? + self.height_of(id)? > MAX_DEPTH {
                    return too_deep();
                }
                self.existing_folder(parent)?.project_id
            }
            None => project_id.map(str::to_owned),
        };
        if self.name_is_taken(&folder.name, parent_id, project_id.as_deref(), Some(id))? {
            return refuse(format!(
                "There is already a folder named \"{}\" in the place you chose.",
                folder.name
            ));
        }
        let subtree = "WITH RECURSIVE sub(id) AS (
                 SELECT ?1 UNION ALL SELECT f.id FROM folders f JOIN sub s ON f.parent_id = s.id)";
        self.connection.execute_batch("BEGIN")?;
        let moved = (|| -> rusqlite::Result<()> {
            self.connection.execute(
                "UPDATE folders SET parent_id = ?2 WHERE id = ?1",
                params![id, parent_id],
            )?;
            self.connection.execute(
                &format!(
                    "{subtree} UPDATE folders SET project_id = ?2 WHERE id IN (SELECT id FROM sub)"
                ),
                params![id, project_id],
            )?;
            self.connection.execute(
                &format!("{subtree} UPDATE chats SET project_id = ?2 WHERE folder_id IN (SELECT id FROM sub)"),
                params![id, project_id],
            )?;
            Ok(())
        })();
        match moved {
            Ok(()) => self.connection.execute_batch("COMMIT"),
            Err(error) => {
                let _ = self.connection.execute_batch("ROLLBACK");
                Err(error)
            }
        }
    }

    /// Deletes an empty folder; one with chats or folders in it is refused with the reason.
    pub fn delete_folder(&self, id: &str) -> rusqlite::Result<()> {
        self.existing_folder(id)?;
        let has_folders: bool = self.connection.query_row(
            "SELECT EXISTS(SELECT 1 FROM folders WHERE parent_id = ?1)",
            [id],
            |row| row.get(0),
        )?;
        if has_folders {
            return refuse("The folder still has folders in it. Move or delete them first.");
        }
        let has_chats: bool = self.connection.query_row(
            "SELECT EXISTS(SELECT 1 FROM chats WHERE folder_id = ?1)",
            [id],
            |row| row.get(0),
        )?;
        if has_chats {
            return refuse("The folder still has chats in it. Move them first.");
        }
        self.connection
            .execute("DELETE FROM folders WHERE id = ?1", [id])?;
        Ok(())
    }

    /// Makes a chat in a folder (it takes the folder's project), or in a project, or on its own.
    pub fn create_chat_in(
        &self,
        title: &str,
        project_id: Option<&str>,
        folder_id: Option<&str>,
        model: &str,
    ) -> rusqlite::Result<Chat> {
        let project_id = match folder_id {
            Some(folder) => self.existing_folder(folder)?.project_id,
            None => {
                if let Some(project) = project_id {
                    let exists: bool = self.connection.query_row(
                        "SELECT EXISTS(SELECT 1 FROM projects WHERE id = ?1)",
                        [project],
                        |row| row.get(0),
                    )?;
                    if !exists {
                        return refuse("That project does not exist any more.");
                    }
                }
                project_id.map(str::to_owned)
            }
        };
        let chat = self.create_chat(title, project_id.as_deref(), model)?;
        if folder_id.is_some() {
            self.set_chat_folder(&chat.id, folder_id)?;
            return Ok(self.get_chat(&chat.id)?.unwrap_or(chat));
        }
        Ok(chat)
    }

    /// Puts a chat into a folder (the chat takes the folder's project), or takes it out of its
    /// folder with `None` (it keeps its project).
    pub fn set_chat_folder(&self, chat_id: &str, folder_id: Option<&str>) -> rusqlite::Result<()> {
        if self.get_chat(chat_id)?.is_none() {
            return refuse("That chat does not exist any more.");
        }
        match folder_id {
            Some(folder) => {
                let folder = self.existing_folder(folder)?;
                self.connection.execute(
                    "UPDATE chats SET folder_id = ?2, project_id = ?3 WHERE id = ?1",
                    params![chat_id, folder.id, folder.project_id],
                )?;
            }
            None => {
                self.connection
                    .execute("UPDATE chats SET folder_id = NULL WHERE id = ?1", [chat_id])?;
            }
        }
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
    fn E12_C1_a_folder_has_a_name_a_parent_and_a_project_and_a_chat_has_a_folder() {
        let store = Store::open_in_memory().unwrap();
        let project = store.create_project("Work", "", "").unwrap();
        let top = store
            .create_folder("Reports", None, Some(&project.id))
            .unwrap();
        let inner = store.create_folder("2026", Some(&top.id), None).unwrap();
        assert_eq!(inner.parent_id.as_deref(), Some(top.id.as_str()));
        assert_eq!(inner.project_id.as_deref(), Some(project.id.as_str()));

        let chat = store.create_chat("Q1", None, "").unwrap();
        store.set_chat_folder(&chat.id, Some(&inner.id)).unwrap();
        let saved = store.get_chat(&chat.id).unwrap().unwrap();
        assert_eq!(saved.folder_id.as_deref(), Some(inner.id.as_str()));
        assert_eq!(saved.project_id.as_deref(), Some(project.id.as_str()));

        store.set_chat_folder(&chat.id, None).unwrap();
        let saved = store.get_chat(&chat.id).unwrap().unwrap();
        assert_eq!(saved.folder_id, None);
        assert_eq!(saved.project_id.as_deref(), Some(project.id.as_str()));
        assert_eq!(store.list_folders().unwrap().len(), 2);
    }

    #[test]
    fn E12_C2_the_fourth_level_an_empty_name_and_a_duplicate_are_refused_with_the_reason() {
        let store = Store::open_in_memory().unwrap();
        let one = store.create_folder("One", None, None).unwrap();
        let two = store.create_folder("Two", Some(&one.id), None).unwrap();
        let three = store.create_folder("Three", Some(&two.id), None).unwrap();

        assert!(reason(store.create_folder("Four", Some(&three.id), None)).contains("3 levels"));
        assert!(reason(store.create_folder("  ", None, None)).contains("cannot be empty"));
        assert!(reason(store.create_folder("one", None, None)).contains("already a folder"));
        store.create_folder("Side", Some(&one.id), None).unwrap();
        assert!(reason(store.rename_folder(&two.id, " side ")).contains("already a folder"));
        // the same name in another place is fine
        let project = store.create_project("P", "", "").unwrap();
        store.create_folder("One", None, Some(&project.id)).unwrap();
        assert!(reason(store.create_folder(&"x".repeat(101), None, None)).contains("100"));
    }

    #[test]
    fn E12_C2_a_folder_cannot_move_into_itself_or_make_the_tree_too_deep() {
        let store = Store::open_in_memory().unwrap();
        let a = store.create_folder("A", None, None).unwrap();
        let b = store.create_folder("B", Some(&a.id), None).unwrap();
        let c = store.create_folder("C", None, None).unwrap();
        let d = store.create_folder("D", Some(&c.id), None).unwrap();
        let e = store.create_folder("E", Some(&d.id), None).unwrap();

        assert!(reason(store.move_folder(&a.id, Some(&a.id), None)).contains("itself"));
        assert!(reason(store.move_folder(&a.id, Some(&b.id), None)).contains("itself"));
        // A (with B inside) is two levels; under E (level 3) it would be five
        assert!(reason(store.move_folder(&a.id, Some(&e.id), None)).contains("3 levels"));
        store.move_folder(&b.id, Some(&d.id), None).unwrap();
        assert_eq!(
            store.get_folder(&b.id).unwrap().unwrap().parent_id,
            Some(d.id)
        );
    }

    #[test]
    fn E12_C3_a_folder_with_chats_or_folders_cannot_be_deleted_and_an_empty_one_can() {
        let store = Store::open_in_memory().unwrap();
        let parent = store.create_folder("Parent", None, None).unwrap();
        let child = store
            .create_folder("Child", Some(&parent.id), None)
            .unwrap();
        let chat = store.create_chat("In child", None, "").unwrap();
        store.set_chat_folder(&chat.id, Some(&child.id)).unwrap();

        assert!(reason(store.delete_folder(&parent.id)).contains("folders in it"));
        assert!(reason(store.delete_folder(&child.id)).contains("chats in it"));
        store.set_chat_folder(&chat.id, None).unwrap();
        store.delete_folder(&child.id).unwrap();
        store.delete_folder(&parent.id).unwrap();
        assert!(store.list_folders().unwrap().is_empty());
        assert!(store.get_chat(&chat.id).unwrap().is_some());
    }

    #[test]
    fn E12_C1_moving_a_folder_moves_the_project_of_what_is_inside() {
        let store = Store::open_in_memory().unwrap();
        let project = store.create_project("Work", "", "").unwrap();
        let top = store.create_folder("Top", None, None).unwrap();
        let inner = store.create_folder("Inner", Some(&top.id), None).unwrap();
        let chat = store.create_chat("Chat", None, "").unwrap();
        store.set_chat_folder(&chat.id, Some(&inner.id)).unwrap();

        store.move_folder(&top.id, None, Some(&project.id)).unwrap();

        let project_of = |id: &str| store.get_folder(id).unwrap().unwrap().project_id;
        assert_eq!(project_of(&top.id).as_deref(), Some(project.id.as_str()));
        assert_eq!(project_of(&inner.id).as_deref(), Some(project.id.as_str()));
        let saved = store.get_chat(&chat.id).unwrap().unwrap();
        assert_eq!(saved.project_id.as_deref(), Some(project.id.as_str()));
        assert_eq!(saved.folder_id.as_deref(), Some(inner.id.as_str()));
    }

    #[test]
    fn E12_C1_deleting_a_project_keeps_its_folders_and_chats() {
        let store = Store::open_in_memory().unwrap();
        let project = store.create_project("Work", "", "").unwrap();
        let folder = store
            .create_folder("Docs", None, Some(&project.id))
            .unwrap();
        let chat = store.create_chat("Chat", None, "").unwrap();
        store.set_chat_folder(&chat.id, Some(&folder.id)).unwrap();

        store.delete_project(&project.id).unwrap();

        assert_eq!(
            store.get_folder(&folder.id).unwrap().unwrap().project_id,
            None
        );
        let saved = store.get_chat(&chat.id).unwrap().unwrap();
        assert_eq!(saved.project_id, None);
        assert_eq!(saved.folder_id.as_deref(), Some(folder.id.as_str()));
    }

    #[test]
    fn E12_C13_search_matches_the_folder_name_and_the_tags_as_well_as_title_and_text() {
        let store = Store::open_in_memory().unwrap();
        let folder = store.create_folder("Quarterly", None, None).unwrap();
        let tag = store.create_tag("Budget", "#112233").unwrap();
        let by_folder = store.create_chat("A", None, "").unwrap();
        let by_tag = store.create_chat("B", None, "").unwrap();
        let by_title = store.create_chat("quarterly plan", None, "").unwrap();
        let other = store.create_chat("C", None, "").unwrap();
        store
            .set_chat_folder(&by_folder.id, Some(&folder.id))
            .unwrap();
        store.add_chat_tag(&by_tag.id, &tag.id).unwrap();

        let mut found = store.search_chat_ids("quarter").unwrap();
        found.sort();
        let mut expected = vec![by_folder.id.clone(), by_title.id.clone()];
        expected.sort();
        assert_eq!(found, expected);
        assert_eq!(store.search_chat_ids("BUDG").unwrap(), [by_tag.id]);
        assert!(
            !store
                .search_chat_ids("quarter")
                .unwrap()
                .contains(&other.id)
        );
        // each chat once, even with several matching tags
        let second = store.create_tag("Budget 2", "#112233").unwrap();
        store.add_chat_tag(&other.id, &tag.id).unwrap();
        store.add_chat_tag(&other.id, &second.id).unwrap();
        assert_eq!(
            store
                .search_chat_ids("budget")
                .unwrap()
                .iter()
                .filter(|id| **id == other.id)
                .count(),
            1
        );
    }

    #[test]
    fn E12_C15_a_chat_is_made_in_a_folder_in_a_project_or_on_its_own() {
        let store = Store::open_in_memory().unwrap();
        let project = store.create_project("Work", "", "").unwrap();
        let folder = store
            .create_folder("Docs", None, Some(&project.id))
            .unwrap();

        let in_folder = store
            .create_chat_in("A", None, Some(&folder.id), "m")
            .unwrap();
        assert_eq!(in_folder.folder_id.as_deref(), Some(folder.id.as_str()));
        assert_eq!(in_folder.project_id.as_deref(), Some(project.id.as_str()));
        let saved = store.get_chat(&in_folder.id).unwrap().unwrap();
        assert_eq!(saved.folder_id, in_folder.folder_id);

        let in_project = store
            .create_chat_in("B", Some(&project.id), None, "m")
            .unwrap();
        assert_eq!(in_project.project_id.as_deref(), Some(project.id.as_str()));
        assert_eq!(in_project.folder_id, None);

        let alone = store.create_chat_in("C", None, None, "m").unwrap();
        assert_eq!((alone.project_id, alone.folder_id), (None, None));
    }

    #[test]
    fn E12_C15_an_unknown_folder_or_project_is_refused_and_no_chat_is_made() {
        let store = Store::open_in_memory().unwrap();
        assert!(reason(store.create_chat_in("A", None, Some("gone"), "m")).contains("folder"));
        assert!(reason(store.create_chat_in("A", Some("gone"), None, "m")).contains("project"));
        assert!(store.list_chats().unwrap().is_empty());
    }

    #[test]
    fn E12_C4_a_database_of_the_previous_version_opens_with_everything_intact() {
        let mut connection = Connection::open_in_memory().unwrap();
        connection
            .pragma_update(None, "foreign_keys", 1_i64)
            .unwrap();
        migrate_to(&mut connection, 3).unwrap();
        connection
            .execute_batch(
                "INSERT INTO projects (id, name, created_at) VALUES ('p1', 'Work', 1);
                 INSERT INTO chats (id, project_id, title, created_at, updated_at) VALUES ('c1', 'p1', 'Old chat', 1, 2);
                 INSERT INTO chats (id, title, created_at, updated_at) VALUES ('c2', 'Loose chat', 1, 3);
                 INSERT INTO messages (chat_id, role, text, created_at) VALUES ('c1', 'user', 'hello', 1);
                 INSERT INTO chat_tags (chat_id, tag) VALUES ('c1', 'work');",
            )
            .unwrap();

        let store = Store::from_connection(connection).unwrap();

        let chats = store.list_chats().unwrap();
        assert_eq!(chats.len(), 2);
        let old = chats.iter().find(|chat| chat.id == "c1").unwrap();
        assert_eq!(old.project_id.as_deref(), Some("p1"));
        assert_eq!(old.folder_id, None);
        assert_eq!(store.list_messages("c1").unwrap().len(), 1);
        assert_eq!(store.list_projects().unwrap().len(), 1);
    }
}
