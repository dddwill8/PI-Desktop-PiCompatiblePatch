export const upstreamTestRules = [
  {
    id: "06.test-project-instructions",
    file: "packages/agent-runtime/src/project-instructions.test.ts",
    optional: true,
    transform: (src) =>
      src.replaceAll("~/.pi/agent/AGENTS.md", "~/.pi-desktop/agent/AGENTS.md"),
  },
  {
    id: "06.test-custom-system-prompt",
    file: "packages/agent-runtime/src/custom-system-prompt.test.ts",
    optional: true,
    transform: (src) =>
      src
        .replace(/join\(([^,]+),\s*["']\.pi["']\)/g, 'join($1, ".pi-desktop")')
        .replaceAll('".pi/SYSTEM.md"', '".pi-desktop/SYSTEM.md"')
        .replaceAll('".pi/APPEND_SYSTEM.md"', '".pi-desktop/APPEND_SYSTEM.md"'),
  },
  {
    id: "06.test-prompt-templates",
    file: "packages/agent-runtime/src/prompt-templates.test.ts",
    optional: true,
    transform: (src) =>
      src
        .replace(
          /join\(\s*([^,]+)\s*,\s*["']\.pi["']/g,
          'join($1, ".pi-desktop"',
        )
        .replace(
          /join\(\s*["']\.pi["']\s*,\s*["']agent["']\s*,\s*["']prompts["']\s*\)/g,
          'join(".pi-desktop", "agent", "prompts")',
        ),
  },
  {
    id: "06.test-extensions-discovery",
    file: "packages/agent-runtime/src/extensions/discovery.test.ts",
    optional: true,
    transform: (src) =>
      src.replace(
        /join\(\s*project\s*,\s*["']\.pi["']\s*,\s*["']extensions["']/g,
        'join(project, ".pi-desktop", "extensions"',
      ),
  },
  {
    id: "06.test-subagent-definitions",
    file: "packages/agent-runtime/src/subagent-definitions.test.ts",
    optional: true,
    transform: (src) =>
      src
        .replace(
          /join\(\s*homedir\(\)\s*,\s*["']\.agents["']\s*,\s*["']subagents["']\s*\)/g,
          'join(homedir(), ".pi-desktop", "agents", "subagents")',
        )
        .replaceAll("/.agents/subagents/", "/.pi-desktop/agents/subagents/"),
  },
  {
    id: "06.test-runtime-subagent-paths",
    files: [
      "packages/agent-runtime/src/runtime.ts",
      "packages/agent-runtime/src/runtime.test.ts",
    ],
    optional: true,
    transform: (src) =>
      src
        .replaceAll("~/.agents/subagents", "~/.pi-desktop/agents/subagents")
        .replaceAll("/.agents/subagents/", "/.pi-desktop/agents/subagents/"),
  },
  {
    id: "06.test-native-pi-session",
    file: "packages/agent-runtime/src/native-pi-session.test.ts",
    optional: true,
    transform: (src) =>
      src
        .replace(
          /join\(\s*([^,]+)\s*,\s*["']\.pi["']\s*,\s*["'](sessions|settings\.json)["']\s*\)/g,
          'join($1, ".pi-desktop", "$2")',
        )
        .replaceAll('sessionDir: ".pi/sessions"', 'sessionDir: ".pi-desktop/sessions"'),
  },
  {
    id: "06.test-mode-definitions",
    file: "packages/agent-runtime/src/mode-definitions.test.ts",
    optional: true,
    transform: (src) =>
      src
        .replaceAll('".pi/goals/{{run.id}}.md"', '".pi-desktop/goals/{{run.id}}.md"')
        .replaceAll("/home/user/.pi/modes/", "/home/user/.pi-desktop/modes/")
        .replaceAll("~/.pi/modes/", "~/.pi-desktop/modes/"),
  },
  {
    id: "06.test-mode-prompts",
    file: "packages/agent-runtime/src/mode-prompts.test.ts",
    optional: true,
    transform: (src) =>
      src.replaceAll(
        "host writes a new .pi/plan artifact",
        "host writes a new .pi-desktop/plan artifact",
      ),
  },
  {
    id: "06.test-stage-brief",
    file: "packages/agent-runtime/src/modes/stage-brief.test.ts",
    optional: true,
    transform: (src) =>
      src.replaceAll(".pi/goals/run-7.md", ".pi-desktop/goals/run-7.md"),
  },
  {
    id: "06.test-desktop-model-config-import",
    file: "apps/desktop/test/model-config-import.test.mjs",
    optional: true,
    transform: (src) =>
      src
        .replace(
          /join\(\s*home\s*,\s*["']\.pi["']\s*,\s*["']agent["']/g,
          'join(home, ".pi-desktop", "agent"',
        )
        .replace(
          /join\(\s*home\s*,\s*["']\.pi["']\s*\)/g,
          'join(home, ".pi-desktop")',
        ),
  },
  {
    id: "06.test-mode-definitions-user-path",
    file: "apps/desktop/test/mode-definitions-user-path.test.mjs",
    optional: true,
    transform: (src) =>
      src
        .replaceAll("/home/user/.pi/modes", "/home/user/.pi-desktop/modes")
        .replaceAll("~/.pi/modes/", "~/.pi-desktop/modes/"),
  },
  {
    id: "06.test-mode-definitions-renderer",
    file: "apps/desktop/test/mode-definitions-renderer.test.mjs",
    optional: true,
    transform: (src) => src.replaceAll("/home/user/.pi/modes", "/home/user/.pi-desktop/modes"),
  },
  {
    id: "06.test-desktop-custom-system-prompt",
    file: "apps/desktop/test/custom-system-prompt-launch.test.mjs",
    optional: true,
    transform: (src) =>
      src.replace(
        /join\(\s*workspace\s*,\s*["']\.pi["']/g,
        'join(workspace, ".pi-desktop"',
      ),
  },
  {
    id: "06.test-desktop-extensions-page",
    file: "apps/desktop/test/extensions-page.test.mjs",
    optional: true,
    transform: (src) =>
      src
        .replaceAll(
          'GLOBAL_SUBAGENTS_PATH = "~\\/\\.agents\\/subagents"',
          'GLOBAL_SUBAGENTS_PATH = "~\\/\\.pi-desktop\\/agents\\/subagents"',
        )
        .replaceAll("~\\/\\.agents\\/skills", "~\\/\\.pi-desktop\\/agents\\/skills")
        .replaceAll("~\\/\\.agents\\/servers", "~\\/\\.pi-desktop\\/agents\\/servers")
        .replaceAll("~\\/\\.agents\\/subagents", "~\\/\\.pi-desktop\\/agents\\/subagents"),
  },
  {
    id: "06.test-desktop-capability-settings",
    file: "apps/desktop/test/agent-capability-settings.test.mjs",
    optional: true,
    transform: (src) =>
      src
        .replaceAll("\\.agents\\/servers", "\\.pi-desktop\\/agents\\/servers")
        .replaceAll(
          'pub const AGENTS_DIR: &str = "\\.agents";',
          'pub const AGENTS_DIR: &str = "\\.pi-desktop\\/agents";',
        ),
  },
  {
    id: "06.test-electron-agent-skill-scan",
    file: "apps/desktop/electron/test/agent-skill-scan.test.mjs",
    optional: true,
    transform: (src) =>
      src.replace(
        /join\(\s*project\s*,\s*["']\.agents["']\s*,\s*["']skills["']/g,
        'join(project, ".pi-desktop", "agents", "skills"',
      ),
  },
  {
    id: "06.test-rust-plans",
    file: "crates/host-core/src/plans/tests.rs",
    optional: true,
    transform: (src) =>
      src
        .replaceAll('".pi"', '".pi-desktop"')
        .replaceAll('".pi/', '".pi-desktop/'),
  },
  {
    id: "06.test-rust-user-skills",
    file: "crates/host-core/src/user_skills/tests.rs",
    optional: true,
    transform: (src) =>
      src
        .replaceAll('".agents/skills', '".pi-desktop/agents/skills')
        .replaceAll('.contains(".agents")', '.contains(".pi-desktop/agents")'),
  },
  {
    id: "06.test-rust-mcp-servers",
    file: "crates/host-core/src/mcp_servers/tests.rs",
    optional: true,
    transform: (src) =>
      src.replaceAll('".agents/servers', '".pi-desktop/agents/servers'),
  },
  {
    id: "06.e2e-plan-script",
    file: "scripts/e2e/plan.mjs",
    optional: true,
    transform: (src) => src.replaceAll("\\.pi\\/plan\\/", "\\.pi-desktop\\/plan\\/"),
  },
  {
    id: "06.e2e-plan-ui-script",
    file: "scripts/e2e-plan-ui.mjs",
    optional: true,
    transform: (src) => src.replaceAll("\\.pi\\/plan\\/", "\\.pi-desktop\\/plan\\/"),
  },
  {
    id: "06.e2e-goal-live-script",
    file: "scripts/e2e-goal-live.mjs",
    optional: true,
    transform: (src) =>
      src
        .replace(
          /join\(\s*([^,]+)\s*,\s*["']\.pi["']\s*,\s*["']goals["']\s*\)/g,
          'join($1, ".pi-desktop", "goals")',
        )
        .replaceAll('".pi/goals"', '".pi-desktop/goals"'),
  },
  {
    id: "06.e2e-subagents-script",
    file: "scripts/e2e-subagents.mjs",
    optional: true,
    transform: (src) =>
      src
        .replace(
          /join\(\s*homeDir\s*,\s*["']\.agents["']\s*,\s*["']subagents["']\s*\)/g,
          'join(dataDir, "agents", "subagents")',
        )
        .replaceAll("~/.agents/subagents/", "~/.pi-desktop/agents/subagents/"),
  },
  {
    id: "06.e2e-skill-market-script",
    file: "scripts/e2e-skill-market.mjs",
    optional: true,
    transform: (src) =>
      src.replace(
        /join\(\s*home\s*,\s*["']\.agents["']\s*,\s*["']skills["']/g,
        'join(dataDir, "agents", "skills"',
      ),
  },
  {
    id: "06.e2e-mcp-market-script",
    file: "scripts/e2e-mcp-market.mjs",
    optional: true,
    transform: (src) =>
      src.replace(
        /join\(\s*home\s*,\s*["']\.agents["']\s*,\s*["']servers["']/g,
        'join(dataDir, "agents", "servers"',
      ),
  },
  {
    id: "06.e2e-capability-move-script",
    file: "scripts/e2e-capability-move.mjs",
    optional: true,
    transform: (src) =>
      src
        .replace(
          /join\(\s*home\s*,\s*["']\.agents["']\s*\)/g,
          'join(home, ".pi-desktop", "agents")',
        )
        .replace(
          /join\(\s*levelRoot\s*,\s*["']\.agents["']\s*,/g,
          'join(levelRoot, ".pi-desktop", "agents",',
        ),
  },
  {
    id: "06.e2e-trusted-extensions-script",
    file: "scripts/e2e-trusted-extensions.mjs",
    optional: true,
    transform: (src) =>
      src
        .replace(
          /join\(\s*homeDir\s*,\s*["']\.pi["']\s*,\s*["']agent["']\s*\)/g,
          'join(dataDir, "agent")',
        )
        .replace(
          /join\(\s*project\s*,\s*["']\.pi["']/g,
          'join(project, ".pi-desktop"',
        ),
  },
  {
    id: "06.e2e-mode-definitions-script",
    file: "scripts/e2e-mode-definitions.mjs",
    optional: true,
    transform: (src) => src.replaceAll('".pi/runs/', '".pi-desktop/runs/'),
  },
  {
    id: "06.e2e-plugin-ui-slots-script",
    file: "scripts/e2e-plugin-ui-slots.mjs",
    optional: true,
    transform: (src) =>
      src.replace(
        /join\(\s*homeDir\s*,\s*["']\.pi["']\s*,\s*["']agent["']\s*\)/g,
        'join(homeDir, ".pi-desktop", "agent")',
      ),
  },
  {
    id: "06.manual-transcript-script",
    file: "scripts/manual-transcript-desktop.mjs",
    optional: true,
    transform: (src) =>
      src
        .replace(
          /join\(\s*home\s*,\s*["']\.pi["']\s*,\s*["']agent["']\s*\)/g,
          'join(home, ".pi-desktop", "agent")',
        )
        .replace(
          /join\(\s*home\s*,\s*["']\.agents["']\s*\)/g,
          'join(home, ".pi-desktop", "agents")',
        ),
  },
];
