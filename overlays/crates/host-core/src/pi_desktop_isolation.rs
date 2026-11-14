//! PI-Desktop <-> Pi CLI complete path isolation hub for Rust `host-core`.

use std::path::{Path, PathBuf};

pub const WORKSPACE_CONFIG_DIR: &str = ".pi-desktop";

pub fn resolve_data_dir() -> Option<PathBuf> {
    if let Ok(configured) = std::env::var("PI_DESKTOP_DATA_DIR") {
        let trimmed = configured.trim();
        if !trimmed.is_empty() {
            return Some(PathBuf::from(trimmed));
        }
    }
    dirs::home_dir().map(|home| home.join(WORKSPACE_CONFIG_DIR))
}

pub fn resolve_agent_dir() -> Option<PathBuf> {
    if let Ok(configured) = std::env::var("PI_DESKTOP_AGENT_DIR") {
        let trimmed = configured.trim();
        if !trimmed.is_empty() {
            return Some(PathBuf::from(trimmed));
        }
    }
    resolve_data_dir().map(|data| data.join("agent"))
}

pub fn global_instruction_path() -> Option<PathBuf> {
    resolve_agent_dir().map(|agent| agent.join("AGENTS.md"))
}

pub fn global_agents_dir() -> PathBuf {
    if let Ok(configured) = std::env::var("PI_DESKTOP_AGENTS_DIR") {
        let trimmed = configured.trim();
        if !trimmed.is_empty() {
            return PathBuf::from(trimmed);
        }
    }
    resolve_data_dir()
        .unwrap_or_else(|| PathBuf::from(".").join(WORKSPACE_CONFIG_DIR))
        .join("agents")
}

pub fn project_agents_dir(project_root: &Path) -> PathBuf {
    project_root.join(WORKSPACE_CONFIG_DIR).join("agents")
}
