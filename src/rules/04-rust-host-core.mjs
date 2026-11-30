export const rustHostCoreRules = [
  {
    id: "04.rust-config-sync-instructions",
    file: "crates/host-core/src/config_sync/domains_capture.rs",
    transform(source) {
      return source.replace(
        /fn\s+global_instruction_path\(\)\s*->\s*Option<PathBuf>\s*\{[\s\S]*?\n\}/,
        [
          "fn global_instruction_path() -> Option<PathBuf> {",
          "    crate::pi_desktop_isolation::global_instruction_path()",
          "}",
        ].join("\n"),
      );
    },
    verifyAfter: (src) =>
      src.includes("crate::pi_desktop_isolation::global_instruction_path()") &&
      !src.includes('.join(".pi")'),
  },
  {
    id: "04.rust-plans-artifact",
    file: "crates/host-core/src/plans/artifact.rs",
    transform(source) {
      return source
        .replace(
          /let\s+pi\s*=\s*root\.join\("\.pi"\)\s*;/g,
          "let pi = root.join(crate::pi_desktop_isolation::WORKSPACE_CONFIG_DIR);",
        )
        .replace(
          /let\s+relative_path\s*=\s*format!\("\.pi\/\{kind\}\/\{filename\}"\)\s*;/g,
          'let relative_path = format!("{}/{kind}/{filename}", crate::pi_desktop_isolation::WORKSPACE_CONFIG_DIR);',
        )
        .replace(
          /Component::Normal\("\.pi"\.as_ref\(\)\)/g,
          "Component::Normal(crate::pi_desktop_isolation::WORKSPACE_CONFIG_DIR.as_ref())",
        )
        .replace(
          /let\s+path\s*=\s*root\.join\("\.pi"\)\.join\(kind\)\.join\(filename\)\s*;/g,
          "let path = root.join(crate::pi_desktop_isolation::WORKSPACE_CONFIG_DIR).join(kind).join(filename);",
        );
    },
    verifyAfter: (src) =>
      src.includes("crate::pi_desktop_isolation::WORKSPACE_CONFIG_DIR") &&
      !src.includes('".pi"'),
  },
  {
    id: "04.rust-agent-capabilities",
    file: "crates/host-core/src/agent_capabilities.rs",
    transform(source) {
      let next = source.replace(
        /pub\s+const\s+AGENTS_DIR\s*:\s*&str\s*=\s*"\.agents"\s*;/,
        '#[allow(dead_code)]\npub const AGENTS_DIR: &str = ".pi-desktop/agents";',
      );
      next = next.replace(
        /pub\s+fn\s+global_agents_dir\(\)\s*->\s*PathBuf\s*\{[\s\S]*?\n\}/,
        [
          "pub fn global_agents_dir() -> PathBuf {",
          "    crate::pi_desktop_isolation::global_agents_dir()",
          "}",
        ].join("\n"),
      );
      next = next.replace(
        /Ok\(\s*PathBuf::from\(\s*path\s*\)\.join\(\s*AGENTS_DIR\s*\)\.join\(\s*leaf\s*\)\s*\)/,
        "Ok(crate::pi_desktop_isolation::project_agents_dir(Path::new(path)).join(leaf))",
      );
      return next;
    },
    verifyAfter: (src) =>
      src.includes('pub const AGENTS_DIR: &str = ".pi-desktop/agents";') &&
      src.includes("crate::pi_desktop_isolation::global_agents_dir()") &&
      src.includes("crate::pi_desktop_isolation::project_agents_dir(Path::new(path)).join(leaf)"),
  },
  {
    id: "04.rust-mcp-servers-doc",
    file: "crates/host-core/src/mcp_servers.rs",
    optional: true,
    transform(source) {
      return source.replace(/\.agents\/servers/g, ".pi-desktop/agents/servers");
    },
    verifyAfter: (src) => !src.includes(".agents/servers"),
  },
  {
    id: "04.rust-capability-docs",
    files: [
      "apps/desktop/electron/main/ipc/skills-ipc.ts",
      "apps/desktop/electron/main/ipc/mcp-ipc.ts",
      "apps/desktop/electron/main/runtime/session-launch.ts",
    ],
    optional: true,
    transform(source) {
      return source
        .replaceAll(".agents/skills", ".pi-desktop/agents/skills")
        .replaceAll(".agents/servers", ".pi-desktop/agents/servers")
        .replaceAll("~/.agents/subagents", "~/.pi-desktop/agents/subagents");
    },
    verifyAfter: (src) =>
      !src.includes(".agents/skills") &&
      !src.includes(".agents/servers") &&
      !src.includes("~/.agents/subagents"),
  },
];
