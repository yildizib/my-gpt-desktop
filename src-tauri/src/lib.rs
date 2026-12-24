pub mod db;

pub fn run() {
    tauri::Builder::default()
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

#[cfg(test)]
mod tests {
    // The criterion ID in the name links the test to its acceptance criterion (E01-C9).
    #[test]
    #[allow(non_snake_case)]
    fn E01_C9_bundle_targets_are_macos_only() {
        let config: serde_json::Value = serde_json::from_str(include_str!("../tauri.conf.json"))
            .expect("tauri.conf.json is valid JSON");
        let targets: Vec<&str> = config["bundle"]["targets"]
            .as_array()
            .expect("bundle.targets is a list")
            .iter()
            .map(|target| target.as_str().expect("a target is a string"))
            .collect();
        assert_eq!(targets, ["app", "dmg"]);
    }
}
