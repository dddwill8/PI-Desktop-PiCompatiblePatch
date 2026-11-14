import { ensureSharedImports } from "../engine.mjs";

export const desktopAndUiRules = [
  {
    id: "03.mode-catalog",
    file: "apps/desktop/electron/main/runtime/mode-catalog.ts",
    transform(source) {
      let next = ensureSharedImports(source, ["resolveDesktopModesDir"]);
      next = next.replace(
        /export\s+function\s+modeDefinitionsDir\(\)\s*:\s*string\s*\{\s*return\s+[^;]+;\s*\}/,
        "export function modeDefinitionsDir(): string {\n  return resolveDesktopModesDir(homedir());\n}",
      );
      return next;
    },
    verifyAfter: (src) =>
      src.includes("resolveDesktopModesDir(homedir())") &&
      !/join\([^)]*["']\.pi["']\s*,\s*["']modes["']/.test(src),
  },
  {
    id: "03.importer-model-config",
    file: "apps/desktop/electron/main/importers/model-config.ts",
    transform(source) {
      let next = ensureSharedImports(source, [
        "resolveDesktopAgentDir",
        "resolveDesktopDataDir",
      ]);
      next = next.replace(
        /const\s+agentDir\s*=\s*path\.join\(\s*home\s*,\s*["']\.pi["']\s*,\s*["']agent["']\s*\)\s*;\s*\n\s*const\s+fallbackDir\s*=\s*path\.join\(\s*home\s*,\s*["']\.pi["']\s*\)\s*;/,
        "const agentDir = resolveDesktopAgentDir(home, env);\n  const fallbackDir = resolveDesktopDataDir(home, env);",
      );
      return next;
    },
    verifyAfter: (src) =>
      src.includes("resolveDesktopAgentDir(home, env)") &&
      src.includes("resolveDesktopDataDir(home, env)") &&
      !/path\.join\(\s*home\s*,\s*["']\.pi["']/.test(src),
  },
  {
    id: "03.importer-pi-sessions",
    file: "apps/desktop/electron/main/importers/pi.ts",
    optional: true,
    transform(source) {
      let next = ensureSharedImports(source, ["resolveDesktopAgentDir"]);
      next = next.replace(
        /const\s+SESSIONS_DIR\s*=\s*path\.join\(\s*os\.homedir\(\)\s*,\s*["']\.pi["']\s*,\s*["']agent["']\s*,\s*["']sessions["']\s*\)\s*;/,
        'const SESSIONS_DIR = path.join(resolveDesktopAgentDir(os.homedir()), "sessions");',
      );
      return next;
    },
    verifyAfter: (src) =>
      src.includes('path.join(resolveDesktopAgentDir(os.homedir()), "sessions")'),
  },
  {
    id: "03.importer-agent-skill-scan",
    file: "apps/desktop/electron/main/importers/agent-skill-scan.ts",
    transform(source) {
      let next = ensureSharedImports(source, [
        "PI_DESKTOP_CONFIG_DIR_NAME",
        "resolveDesktopAgentsCapabilityDir",
      ]);
      next = next.replace(
        /function\s+piUserDir\([\s\S]*?\n\}/,
        [
          "function piUserDir(home: string, env: NodeJS.ProcessEnv): string {",
          '  return path.join(resolveDesktopAgentsCapabilityDir(home, env), "skills");',
          "}",
        ].join("\n"),
      );
      next = next.replace(
        /path\.join\(\s*opts\.projectPath\s*,\s*["']\.agents["']\s*,\s*["']skills["']\s*\)/g,
        'path.join(opts.projectPath, PI_DESKTOP_CONFIG_DIR_NAME, "agents", "skills")',
      );
      return next;
    },
    verifyAfter: (src) =>
      src.includes('resolveDesktopAgentsCapabilityDir(home, env), "skills"') &&
      !src.includes('".agents"'),
  },
  {
    id: "03.ui-skills-page",
    file: "apps/desktop/src/components/settings/AgentSkillsPage.tsx",
    transform(source) {
      return source
        .replace(
          /const\s+GLOBAL_SKILLS_PATH\s*=\s*["']~\/\.agents\/skills["']\s*;/,
          'const GLOBAL_SKILLS_PATH = "~/.pi-desktop/agents/skills";',
        )
        .replace(/\/\.agents\/skills/g, "/.pi-desktop/agents/skills");
    },
    verifyAfter: (src) =>
      src.includes('GLOBAL_SKILLS_PATH = "~/.pi-desktop/agents/skills"') &&
      !src.includes("/.agents/skills"),
  },
  {
    id: "03.ui-mcp-page",
    file: "apps/desktop/src/components/settings/AgentMcpPage.tsx",
    transform(source) {
      return source
        .replace(
          /const\s+GLOBAL_MCP_PATH\s*=\s*["']~\/\.agents\/servers["']\s*;/,
          'const GLOBAL_MCP_PATH = "~/.pi-desktop/agents/servers";',
        )
        .replace(/\/\.agents\/servers/g, "/.pi-desktop/agents/servers");
    },
    verifyAfter: (src) =>
      src.includes('GLOBAL_MCP_PATH = "~/.pi-desktop/agents/servers"') &&
      !src.includes("/.agents/servers"),
  },
  {
    id: "03.ui-subagents-page",
    file: "apps/desktop/src/components/settings/AgentSubagentsPage.tsx",
    transform(source) {
      return source.replace(
        /const\s+GLOBAL_SUBAGENTS_PATH\s*=\s*["']~\/\.agents\/subagents["']\s*;/,
        'const GLOBAL_SUBAGENTS_PATH = "~/.pi-desktop/agents/subagents";',
      );
    },
    verifyAfter: (src) =>
      src.includes('GLOBAL_SUBAGENTS_PATH = "~/.pi-desktop/agents/subagents"'),
  },
];
