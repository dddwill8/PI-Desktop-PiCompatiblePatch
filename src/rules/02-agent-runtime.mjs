import { ensureSharedImports } from "../engine.mjs";

export const agentRuntimeRules = [
  {
    id: "02.project-instructions",
    file: "packages/agent-runtime/src/project-instructions.ts",
    transform(source) {
      let next = ensureSharedImports(source, [
        "PI_DESKTOP_GLOBAL_INSTRUCTION_SOURCE",
        "resolveDesktopGlobalInstructionPath",
      ]);
      next = next.replace(
        /const\s+GLOBAL_INSTRUCTION_PATH\s*=\s*[^;]+;\s*\nconst\s+GLOBAL_INSTRUCTION_SOURCE\s*=\s*[^;]+;/,
        "const GLOBAL_INSTRUCTION_SOURCE = PI_DESKTOP_GLOBAL_INSTRUCTION_SOURCE;",
      );
      next = next.replace(
        /export\s+function\s+globalInstructionPath\(\)\s*:\s*string\s*\{\s*return\s+[^;]+;\s*\}/,
        "export function globalInstructionPath(): string {\n  return resolveDesktopGlobalInstructionPath(homedir());\n}",
      );
      next = next.replace(
        /globalPath\s*=\s*GLOBAL_INSTRUCTION_PATH/g,
        "globalPath = globalInstructionPath()",
      );
      return next;
    },
    verifyAfter: (src) =>
      src.includes("resolveDesktopGlobalInstructionPath(homedir())") &&
      !src.includes('".pi"') &&
      !src.includes("~/.pi/agent/AGENTS.md"),
  },
  {
    id: "02.custom-system-prompt",
    file: "packages/agent-runtime/src/custom-system-prompt.ts",
    transform(source) {
      let next = ensureSharedImports(source, [
        "PI_DESKTOP_CONFIG_DIR_NAME",
        "resolveDesktopAgentDir",
      ]);
      next = next.replace(
        /join\(\s*workspaceRoot\.trim\(\)\s*,\s*["']\.pi["']\s*\)/g,
        "join(workspaceRoot.trim(), PI_DESKTOP_CONFIG_DIR_NAME)",
      );
      next = next.replace(
        /join\(\s*homedir\(\)\s*,\s*["']\.pi["']\s*,\s*["']agent["']\s*\)/g,
        "resolveDesktopAgentDir(homedir())",
      );
      next = next.replaceAll("~/.pi/agent/", "~/.pi-desktop/agent/");
      return next;
    },
    verifyAfter: (src) =>
      src.includes("PI_DESKTOP_CONFIG_DIR_NAME") &&
      src.includes("resolveDesktopAgentDir(homedir())") &&
      !/join\([^)]*["']\.pi["']/.test(src) &&
      !src.includes("~/.pi/agent/"),
  },
  {
    id: "02.prompt-templates",
    file: "packages/agent-runtime/src/prompt-templates.ts",
    transform(source) {
      let next = ensureSharedImports(source, [
        "PI_DESKTOP_CONFIG_DIR_NAME",
        "resolveDesktopAgentDir",
      ]);
      next = next.replace(
        /join\(\s*workspaceRoot\s*,\s*["']\.pi["']\s*,\s*["']prompts["']\s*\)/g,
        'join(workspaceRoot, PI_DESKTOP_CONFIG_DIR_NAME, "prompts")',
      );
      next = next.replace(
        /join\(\s*homedir\(\)\s*,\s*["']\.pi["']\s*,\s*["']agent["']\s*,\s*["']prompts["']\s*\)/g,
        'join(resolveDesktopAgentDir(homedir()), "prompts")',
      );
      next = next.replaceAll("~/.pi/agent/", "~/.pi-desktop/agent/");
      return next;
    },
    verifyAfter: (src) =>
      src.includes('join(resolveDesktopAgentDir(homedir()), "prompts")') &&
      !/join\([^)]*["']\.pi["']/.test(src) &&
      !src.includes("~/.pi/agent/"),
  },
  {
    id: "02.extensions-discovery",
    file: "packages/agent-runtime/src/extensions/discovery.ts",
    transform(source) {
      let next = ensureSharedImports(source, ["PI_DESKTOP_CONFIG_DIR_NAME"]);
      next = next.replace(
        /join\(\s*input\.projectPath\s*,\s*["']\.pi["']\s*,\s*["']extensions["']\s*\)/g,
        'join(input.projectPath, PI_DESKTOP_CONFIG_DIR_NAME, "extensions")',
      );
      next = next.replaceAll("`~/.pi/agent`", "`~/.pi-desktop/agent`");
      return next;
    },
    verifyAfter: (src) =>
      src.includes('join(input.projectPath, PI_DESKTOP_CONFIG_DIR_NAME, "extensions")') &&
      !src.includes("`~/.pi/agent`"),
  },
  {
    id: "02.subagent-definitions",
    file: "packages/agent-runtime/src/subagent-definitions.ts",
    transform(source) {
      let next = ensureSharedImports(source, ["resolveDesktopAgentsCapabilityDir"]);
      next = next.replace(
        /join\(\s*homedir\(\)\s*,\s*["']\.agents["']\s*,\s*["']subagents["']\s*\)/g,
        'join(resolveDesktopAgentsCapabilityDir(homedir()), "subagents")',
      );
      next = next.replaceAll("~/.agents/subagents", "~/.pi-desktop/agents/subagents");
      return next;
    },
    verifyAfter: (src) =>
      src.includes('join(resolveDesktopAgentsCapabilityDir(homedir()), "subagents")') &&
      !src.includes("~/.agents/subagents"),
  },
  {
    id: "02.native-pi-session",
    file: "packages/agent-runtime/src/native-pi-session.ts",
    transform(source) {
      let next = ensureSharedImports(source, ["resolveDesktopAgentDir"]);
      next = next.replace(
        /options\.agentDir\s*\?\?\s*join\(\s*homedir\(\)\s*,\s*["']\.pi["']\s*,\s*["']agent["']\s*\)/g,
        "options.agentDir ?? resolveDesktopAgentDir(homedir())",
      );
      return next;
    },
    verifyAfter: (src) =>
      src.includes("options.agentDir ?? resolveDesktopAgentDir(homedir())") &&
      !/join\(\s*homedir\(\)\s*,\s*["']\.pi["']/.test(src),
  },
  {
    id: "02.mode-definitions-paths",
    file: "packages/agent-runtime/src/mode-definitions.ts",
    transform(source) {
      return source
        .replace(
          /path:\s*["']\.pi\/goals\/\{\{run\.id\}\}\.md["']/g,
          'path: ".pi-desktop/goals/{{run.id}}.md"',
        )
        .replaceAll("~/.pi/modes/", "~/.pi-desktop/modes/");
    },
    verifyAfter: (src) =>
      src.includes('path: ".pi-desktop/goals/{{run.id}}.md"') &&
      !src.includes("~/.pi/modes/"),
  },
  {
    id: "02.mode-prompts-plan",
    file: "packages/agent-runtime/src/mode-prompts.ts",
    transform(source) {
      return source.replace(
        /writes a new \.pi\/plan artifact/g,
        "writes a new .pi-desktop/plan artifact",
      );
    },
    verifyAfter: (src) => src.includes("writes a new .pi-desktop/plan artifact"),
  },
  {
    id: "02.sidecar-bundle-manifest",
    file: "packages/agent-runtime/scripts/bundle.mjs",
    transform(source) {
      if (source.includes('configDir: ".pi-desktop"')) return source;
      return source.replace(
        /JSON\.stringify\(\s*\{\s*type:\s*["']module["']\s*\}\s*,\s*null\s*,\s*2\s*\)/,
        'JSON.stringify({ type: "module", piConfig: { configDir: ".pi-desktop" } }, null, 2)',
      );
    },
    verifyAfter: (src) => src.includes('configDir: ".pi-desktop"'),
  },
];
