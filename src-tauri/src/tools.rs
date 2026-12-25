//! The built-in tools the model can call. Every tool lives in the Rust core: the web view starts no
//! process and opens no connection. The registry offers the tools to the model and runs a call by
//! its name, but only after the front end has the user's approval.

use serde_json::Value;

use crate::provider::ToolDefinition;

/// One built-in tool.
pub trait Tool: Send + Sync {
    fn definition(&self) -> ToolDefinition;

    /// Runs the tool with the real arguments (the front end unmasked them after approval).
    fn run(&self, arguments: &Value) -> Result<String, String>;
}

/// A group of tools that can change while the app runs (the tools of the MCP servers).
pub trait ToolSet: Send + Sync {
    fn definitions(&self) -> Vec<ToolDefinition>;

    /// `None` when none of the tools in the set has that name.
    fn call(&self, name: &str, arguments: &Value) -> Option<Result<String, String>>;
}

/// The tools of the app, by unique name.
#[derive(Default)]
pub struct Registry {
    tools: Vec<Box<dyn Tool>>,
    sets: Vec<std::sync::Arc<dyn ToolSet>>,
}

impl Registry {
    /// Adds a tool; a name that is already taken is refused.
    pub fn register(&mut self, tool: Box<dyn Tool>) -> Result<(), String> {
        let name = tool.definition().name;
        if self
            .tools
            .iter()
            .any(|known| known.definition().name == name)
        {
            return Err(format!("A tool named \"{name}\" is already registered."));
        }
        self.tools.push(tool);
        Ok(())
    }

    /// Adds a group of changing tools.
    pub fn add_set(&mut self, set: std::sync::Arc<dyn ToolSet>) {
        self.sets.push(set);
    }

    /// What the model is told about the tools. A name the sets offer twice, or that a built-in tool
    /// already has, is offered once.
    pub fn definitions(&self) -> Vec<ToolDefinition> {
        let mut definitions: Vec<ToolDefinition> =
            self.tools.iter().map(|tool| tool.definition()).collect();
        for definition in self.sets.iter().flat_map(|set| set.definitions()) {
            if !definitions
                .iter()
                .any(|known| known.name == definition.name)
            {
                definitions.push(definition);
            }
        }
        definitions
    }

    /// Runs the call with the tool of that name. An unknown name is an error the model is told about.
    pub fn call(&self, name: &str, arguments: &Value) -> Result<String, String> {
        if let Some(tool) = self
            .tools
            .iter()
            .find(|tool| tool.definition().name == name)
        {
            return tool.run(arguments);
        }
        self.sets
            .iter()
            .find_map(|set| set.call(name, arguments))
            .unwrap_or_else(|| Err(format!("There is no tool named \"{name}\".")))
    }
}

#[cfg(test)]
#[allow(non_snake_case)]
mod tests {
    use serde_json::json;

    use super::*;

    pub struct Echo(pub &'static str);

    impl Tool for Echo {
        fn definition(&self) -> ToolDefinition {
            ToolDefinition {
                name: self.0.to_owned(),
                description: "Repeats the text".to_owned(),
                parameters: json!({ "type": "object", "properties": { "text": { "type": "string" } } }),
            }
        }
        fn run(&self, arguments: &Value) -> Result<String, String> {
            Ok(arguments["text"].as_str().unwrap_or_default().to_owned())
        }
    }

    #[test]
    fn E06_C2_a_name_that_is_already_registered_is_refused() {
        let mut registry = Registry::default();
        registry.register(Box::new(Echo("echo"))).unwrap();
        let error = registry.register(Box::new(Echo("echo"))).unwrap_err();
        assert!(error.contains("already registered"));
        assert_eq!(registry.definitions().len(), 1);
        registry.register(Box::new(Echo("other"))).unwrap();
        assert_eq!(registry.definitions().len(), 2);
    }

    #[test]
    fn E06_C3_a_call_goes_to_the_tool_with_that_name() {
        let mut registry = Registry::default();
        registry.register(Box::new(Echo("echo"))).unwrap();
        assert_eq!(
            registry.call("echo", &json!({ "text": "hi" })),
            Ok("hi".to_owned())
        );
    }

    #[test]
    fn E06_C3_an_unknown_tool_name_is_an_error_for_the_model() {
        let registry = Registry::default();
        let error = registry.call("rm", &json!({})).unwrap_err();
        assert!(error.contains("no tool named \"rm\""));
    }

    struct Dynamic;

    impl ToolSet for Dynamic {
        fn definitions(&self) -> Vec<ToolDefinition> {
            Echo("mcp_one_echo").definition().into_iter_one()
        }
        fn call(&self, name: &str, arguments: &Value) -> Option<Result<String, String>> {
            (name == "mcp_one_echo").then(|| Ok(format!("set:{}", arguments["text"])))
        }
    }

    trait IntoOne {
        fn into_iter_one(self) -> Vec<ToolDefinition>;
    }
    impl IntoOne for ToolDefinition {
        fn into_iter_one(self) -> Vec<ToolDefinition> {
            vec![self]
        }
    }

    #[test]
    fn E06_C21_tools_of_a_set_are_offered_and_called_through_the_same_registry() {
        let mut registry = Registry::default();
        registry.register(Box::new(Echo("echo"))).unwrap();
        registry.add_set(std::sync::Arc::new(Dynamic));
        let names: Vec<String> = registry.definitions().into_iter().map(|d| d.name).collect();
        assert_eq!(names, vec!["echo".to_owned(), "mcp_one_echo".to_owned()]);
        assert_eq!(
            registry.call("mcp_one_echo", &json!({ "text": "x" })),
            Ok("set:\"x\"".to_owned())
        );
    }
}
