import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { detectTargetStatus } from "../src/detector.mjs";
import { ensureSharedImports, runPatchEngine } from "../src/engine.mjs";
import { ALL_PATCH_RULES } from "../src/rules/index.mjs";
import { stripCommentsPreservingLines, verifyPatchedRepository } from "../src/verifier.mjs";

function writeFixture(root, relPath, content) {
  const full = join(root, relPath);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, content, "utf8");
}

function createSyntheticUpstreamTree() {
  const root = mkdtempSync(join(tmpdir(), "pi-desktop-patcher-test-"));
  writeFixture(root, "package.json", '{"name":"pi-desktop"}\n');
  writeFixture(root, "apps/desktop/package.json", '{"name":"@pi-desktop/desktop"}\n');
  writeFixture(root, "packages/shared/src/index.ts", 'export * from "./protocol.js";\n');
  writeFixture(
    root,
    "crates/host-core/src/main.rs",
    "mod plans;\nfn main() {}\n",
  );
  writeFixture(
    root,
    "apps/desktop/electron/main/index.ts",
    'import { IPC } from "@pi-desktop/shared";\nconst dataDir = "/tmp/d";\nprocess.env.PI_DESKTOP_DATA_DIR = dataDir;\n',
  );
  writeFixture(
    root,
    "packages/host-runtime/src/host-process.ts",
    'const env = {\n  PI_DESKTOP_DATA_DIR: options.dataDir,\n};\n',
  );
  writeFixture(
    root,
    "packages/agent-runtime/src/project-instructions.ts",
    [
      'import { homedir } from "node:os";',
      'import { join } from "node:path";',
      'const GLOBAL_INSTRUCTION_PATH = join(homedir(), ".pi", "agent", "AGENTS.md");',
      'const GLOBAL_INSTRUCTION_SOURCE = "~/.pi/agent/AGENTS.md";',
      "export function globalInstructionPath(): string {",
      "  return GLOBAL_INSTRUCTION_PATH;",
      "}",
      "export async function loadInstructionChain(w?: string, p?: string, globalPath = GLOBAL_INSTRUCTION_PATH) {",
      "  return { globalPath, source: GLOBAL_INSTRUCTION_SOURCE };",
      "}",
      "",
    ].join("\n"),
  );
  writeFixture(
    root,
    "packages/agent-runtime/src/custom-system-prompt.ts",
    [
      "// Historical note: pi CLI used ~/.pi/agent/SYSTEM.md",
      'import { homedir } from "node:os";',
      'import { join } from "node:path";',
      "export function customSystemPromptDirs(workspaceRoot: string | null | undefined) {",
      "  return {",
      '    ...(workspaceRoot?.trim() ? { project: join(workspaceRoot.trim(), ".pi") } : {}),',
      '    global: join(homedir(), ".pi", "agent"),',
      "  };",
      "}",
      "",
    ].join("\n"),
  );
  writeFixture(
    root,
    "packages/agent-runtime/src/prompt-templates.ts",
    [
      'import { homedir } from "node:os";',
      'import { join } from "node:path";',
      "export function composerTemplateDirs(workspaceRoot: string | null | undefined) {",
      "  return {",
      '    ...(workspaceRoot ? { project: join(workspaceRoot, ".pi", "prompts") } : {}),',
      '    user: join(homedir(), ".pi", "agent", "prompts"),',
      "  };",
      "}",
      "",
    ].join("\n"),
  );
  writeFixture(
    root,
    "packages/agent-runtime/src/extensions/discovery.ts",
    [
      'import { join } from "node:path";',
      "export function discoverTrustedExtensions(input: any) {",
      '  if (input.projectPath) return join(input.projectPath, ".pi", "extensions");',
      "  return input.agentDir;",
      "}",
      "",
    ].join("\n"),
  );
  writeFixture(
    root,
    "packages/agent-runtime/src/subagent-definitions.ts",
    [
      'import { homedir } from "node:os";',
      'import { join } from "node:path";',
      "export function subagentDefinitionDir(_workspaceRoot: string): string {",
      '  return join(homedir(), ".agents", "subagents");',
      "}",
      "",
    ].join("\n"),
  );
  writeFixture(
    root,
    "packages/agent-runtime/src/native-pi-session.ts",
    [
      'import { homedir } from "node:os";',
      'import { join, resolve } from "node:path";',
      "export function nativePiService(options: any = {}) {",
      '  const agentDir = resolve(options.agentDir ?? join(homedir(), ".pi", "agent"));',
      "  return agentDir;",
      "}",
      "",
    ].join("\n"),
  );
  writeFixture(
    root,
    "packages/agent-runtime/src/mode-definitions.ts",
    'export const GOAL = `path: ".pi/goals/{{run.id}}.md"`;\n',
  );
  writeFixture(
    root,
    "packages/agent-runtime/src/mode-prompts.ts",
    'export const PLAN = "the host writes a new .pi/plan artifact and opens the review.";\n',
  );
  writeFixture(
    root,
    "packages/agent-runtime/scripts/bundle.mjs",
    'export const pkg = JSON.stringify({ type: "module" }, null, 2);\n',
  );
  writeFixture(
    root,
    "apps/desktop/electron/main/runtime/mode-catalog.ts",
    [
      'import { homedir } from "node:os";',
      'import { join } from "node:path";',
      "export function modeDefinitionsDir(): string {",
      '  return join(homedir(), ".pi", "modes");',
      "}",
      "",
    ].join("\n"),
  );
  writeFixture(
    root,
    "apps/desktop/electron/main/importers/model-config.ts",
    [
      'import path from "node:path";',
      "async function scanPi(home: string, env: any) {",
      '  const agentDir = path.join(home, ".pi", "agent");',
      '  const fallbackDir = path.join(home, ".pi");',
      "  return [agentDir, fallbackDir];",
      "}",
      "",
    ].join("\n"),
  );
  writeFixture(
    root,
    "apps/desktop/electron/main/importers/agent-skill-scan.ts",
    [
      'import path from "node:path";',
      "function piUserDir(home: string, env: NodeJS.ProcessEnv): string {",
      '  return path.join(home, ".agents", "skills");',
      "}",
      "export function scan(opts: any) {",
      '  return path.join(opts.projectPath, ".agents", "skills");',
      "}",
      "",
    ].join("\n"),
  );
  writeFixture(
    root,
    "apps/desktop/src/components/settings/AgentSkillsPage.tsx",
    'const GLOBAL_SKILLS_PATH = "~/.agents/skills";\nconst p = "<project-root>/.agents/skills";\n',
  );
  writeFixture(
    root,
    "apps/desktop/src/components/settings/AgentMcpPage.tsx",
    'const GLOBAL_MCP_PATH = "~/.agents/servers";\nconst p = "<project-root>/.agents/servers";\n',
  );
  writeFixture(
    root,
    "apps/desktop/src/components/settings/AgentSubagentsPage.tsx",
    'const GLOBAL_SUBAGENTS_PATH = "~/.agents/subagents";\n',
  );
  writeFixture(
    root,
    "crates/host-core/src/config_sync/domains_capture.rs",
    [
      "fn global_instruction_path() -> Option<PathBuf> {",
      '    dirs::home_dir().map(|home| home.join(".pi").join("agent").join("AGENTS.md"))',
      "}",
      "",
    ].join("\n"),
  );
  writeFixture(
    root,
    "crates/host-core/src/plans/artifact.rs",
    [
      "fn f() {",
      '    let pi = root.join(".pi");',
      '    let relative_path = format!(".pi/{kind}/{filename}");',
      '    let ok = components[0] != Component::Normal(".pi".as_ref());',
      '    let path = root.join(".pi").join(kind).join(filename);',
      "}",
      "",
    ].join("\n"),
  );
  writeFixture(
    root,
    "crates/host-core/src/agent_capabilities.rs",
    [
      'pub const AGENTS_DIR: &str = ".agents";',
      "pub fn global_agents_dir() -> PathBuf {",
      '    dirs::home_dir().unwrap().join(AGENTS_DIR)',
      "}",
      "pub fn capability_dir(path: &str, leaf: &str) -> Result<PathBuf> {",
      "    Ok(PathBuf::from(path).join(AGENTS_DIR).join(leaf))",
      "}",
      "",
    ].join("\n"),
  );
  writeFixture(
    root,
    "pnpm-workspace.yaml",
    "patchedDependencies:\n  '@earendil-works/pi-coding-agent@1.5.0': patches/@earendil-works__pi-coding-agent@1.5.0.patch\n",
  );
  writeFixture(
    root,
    "patches/@earendil-works__pi-coding-agent@1.5.0.patch",
    "diff --git a/dist/core/agent-session.js b/dist/core/agent-session.js\n",
  );
  return root;
}

test("patcher applies cleanly, passes zero-escape verification, and is idempotent", async () => {
  const root = createSyntheticUpstreamTree();
  try {
    assert.equal(detectTargetStatus(root).status, "needs-patch");

    // Pre-patch verification must fail due to ~/.pi and ~/.agents couplings
    const beforeVerify = verifyPatchedRepository(root);
    assert.equal(beforeVerify.ok, false);
    assert.ok(beforeVerify.violations.length >= 10);

    // First apply
    const firstRun = await runPatchEngine(root, ALL_PATCH_RULES);
    assert.ok(firstRun.filter((r) => r.changed).length >= 18);
    assert.equal(detectTargetStatus(root).status, "already-patched");

    // Post-patch verification must pass with 0 violations
    const afterVerify = verifyPatchedRepository(root);
    assert.equal(afterVerify.ok, true, JSON.stringify(afterVerify.violations, null, 2));

    // Second apply must be a 100% idempotent no-op
    const secondRun = await runPatchEngine(root, ALL_PATCH_RULES);
    assert.equal(secondRun.filter((r) => r.changed).length, 0);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("detector circuit-breaks when upstream natively implements .pi-desktop", () => {
  const root = mkdtempSync(join(tmpdir(), "pi-desktop-upstream-native-"));
  try {
    writeFixture(root, "package.json", '{"name":"pi-desktop"}\n');
    writeFixture(root, "apps/desktop/package.json", '{"name":"@pi-desktop/desktop"}\n');
    writeFixture(
      root,
      "packages/agent-runtime/src/project-instructions.ts",
      'const p = "~/.pi-desktop/agent/AGENTS.md";\n',
    );
    writeFixture(
      root,
      "packages/agent-runtime/src/custom-system-prompt.ts",
      'const p = ".pi-desktop";\n',
    );
    writeFixture(
      root,
      "packages/agent-runtime/src/prompt-templates.ts",
      'const p = ".pi-desktop/prompts";\n',
    );
    writeFixture(
      root,
      "apps/desktop/electron/main/runtime/mode-catalog.ts",
      'const p = ".pi-desktop/modes";\n',
    );
    const status = detectTargetStatus(root);
    assert.equal(status.status, "implemented-upstream");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("comment stripper preserves string literals while ignoring historical comments", () => {
  const sample = [
    '// Previously loaded from "~/.pi/agent/AGENTS.md"',
    "/* Legacy ~/.agents/skills note */",
    'const live = "~/.pi-desktop/agent/AGENTS.md";',
  ].join("\n");
  const stripped = stripCommentsPreservingLines(sample);
  assert.ok(!stripped.includes("~/.pi/agent/AGENTS.md"));
  assert.ok(!stripped.includes("~/.agents/skills"));
  assert.ok(stripped.includes("~/.pi-desktop/agent/AGENTS.md"));
});

test("ensureSharedImports never spans across preceding import blocks", () => {
  const input = [
    'import { createHash } from "node:crypto";',
    'import { readFile } from "node:fs/promises";',
    'import {',
    '  type Mode,',
    '  IPC,',
    '} from "@pi-desktop/shared";',
  ].join("\n");
  const output = ensureSharedImports(input, ["resolveDesktopAgentDir"]);
  assert.ok(output.includes('import { createHash } from "node:crypto";'));
  assert.ok(output.includes('import { readFile } from "node:fs/promises";'));
  assert.ok(output.includes("resolveDesktopAgentDir"));
  assert.ok(output.includes("IPC"));
});
