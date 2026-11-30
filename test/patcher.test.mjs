import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { parseArgs } from "../bin/pi-desktop-patch.mjs";
import { detectTargetStatus } from "../src/detector.mjs";
import { ensureSharedImports, runPatchEngine } from "../src/engine.mjs";
import { ALL_PATCH_RULES } from "../src/rules/index.mjs";
import { stripCommentsPreservingLines, verifyPatchedRepository } from "../src/verifier.mjs";
const CLI_BIN = fileURLToPath(new URL("../bin/pi-desktop-patch.mjs", import.meta.url));

function writeFixture(root, relPath, content) {
  const full = join(root, relPath);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, content, "utf8");
}

function sha256(text) {
  return createHash("sha256").update(Buffer.from(text, "utf8")).digest("hex");
}

function createSyntheticUpstreamTree(sdkVersion = "1.5.0") {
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
    'const env = {\n  ...stripProxyEnv(process.env),\n  PI_DESKTOP_DATA_DIR: options.dataDir,\n  ...(options.env ?? {}),\n};\n',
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
      "    dirs::home_dir().unwrap().join(AGENTS_DIR)",
      "}",
      "pub fn capability_dir(path: &str, leaf: &str) -> Result<PathBuf> {",
      "    Ok(PathBuf::from(path).join(AGENTS_DIR).join(leaf))",
      "}",
      "",
    ].join("\n"),
  );
  const initialPatch = "diff --git a/dist/core/agent-session.js b/dist/core/agent-session.js\n";
  const initialHash = sha256(initialPatch);
  writeFixture(
    root,
    "pnpm-workspace.yaml",
    `patchedDependencies:\n  '@earendil-works/pi-coding-agent@${sdkVersion}': patches/@earendil-works__pi-coding-agent@${sdkVersion}.patch # sdk patch\n`,
  );
  writeFixture(
    root,
    `patches/@earendil-works__pi-coding-agent@${sdkVersion}.patch`,
    initialPatch,
  );
  writeFixture(
    root,
    "pnpm-lock.yaml",
    `lockfileVersion: '9.0'\npatchedDependencies:\n  '@earendil-works/pi-coding-agent@${sdkVersion}':\n    hash: ${initialHash}\n`,
  );
  return { root, initialHash };
}

for (const sdkVersion of ["1.5.0", "1.5.2"]) {
  test(`patcher applies SDK ${sdkVersion}, updates the lock hash, verifies, and is idempotent`, async () => {
    const { root, initialHash } = createSyntheticUpstreamTree(sdkVersion);
    try {
      assert.equal(detectTargetStatus(root).status, "needs-patch");

      const beforeVerify = verifyPatchedRepository(root);
      assert.equal(beforeVerify.ok, false);
      assert.ok(beforeVerify.violations.length >= 14);

      const firstRun = await runPatchEngine(root, ALL_PATCH_RULES);
      assert.equal(firstRun.filter((r) => r.changed).length, 24);
      assert.equal(detectTargetStatus(root).status, "already-patched");

      // Preserves `process.env.PI_DESKTOP_DATA_DIR = dataDir;` for upstream development-profile.test.mjs
      const mainIndex = readFileSync(join(root, "apps/desktop/electron/main/index.ts"), "utf8");
      assert.match(mainIndex, /process\.env\.PI_DESKTOP_DATA_DIR = dataDir;/);
      assert.match(mainIndex, /applyDesktopIsolationEnv\(dataDir\);/);

      // Updates pnpm-lock.yaml SHA-256 patch_hash to match the LF-normalized patch file
      const updatedPatch = readFileSync(
        join(root, `patches/@earendil-works__pi-coding-agent@${sdkVersion}.patch`),
        "utf8",
      );
      const updatedLock = readFileSync(join(root, "pnpm-lock.yaml"), "utf8");
      const expectedHash = sha256(updatedPatch);
      assert.notEqual(expectedHash, initialHash);
      assert.ok(updatedLock.includes(expectedHash));
      assert.ok(!updatedLock.includes(initialHash));

      const afterVerify = verifyPatchedRepository(root);
      assert.equal(afterVerify.ok, true, JSON.stringify(afterVerify.violations, null, 2));

      const secondRun = await runPatchEngine(root, ALL_PATCH_RULES);
      assert.equal(secondRun.filter((r) => r.changed).length, 0);

      if (sdkVersion === "1.5.2") {
        const firstHintHunk = updatedPatch.indexOf("diff --git a/dist/cli/auth-command.js ");
        assert.ok(firstHintHunk > 0);
        assert.match(updatedPatch, /^\+Credentials are stored in \$\{getAuthPath\(\)\}\.$/m);
        assert.equal(updatedPatch.match(/^\+.*or \$\{CONFIG_DIR_NAME\}\/mcp\.json\./gm)?.length, 3);

        const previousPatch = updatedPatch.slice(0, firstHintHunk);
        const patchPath = `patches/@earendil-works__pi-coding-agent@${sdkVersion}.patch`;
        writeFixture(root, patchPath, previousPatch);
        writeFixture(root, "pnpm-lock.yaml", updatedLock.replaceAll(expectedHash, sha256(previousPatch)));
        const upgrade = await runPatchEngine(root, ALL_PATCH_RULES);
        assert.deepEqual(upgrade.filter((rule) => rule.changed).map((rule) => rule.id), [
          "05.pi-coding-agent-sdk-patch",
        ]);
        assert.equal(readFileSync(join(root, patchPath), "utf8"), updatedPatch);
        assert.equal(readFileSync(join(root, "pnpm-lock.yaml"), "utf8"), updatedLock);
      }
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
}

test("engine atomically rolls back overlays and earlier files when a later rule fails", async () => {
  const { root } = createSyntheticUpstreamTree();
  try {
    // Corrupt one later file so its verifyAfter fails
    writeFixture(
      root,
      "crates/host-core/src/agent_capabilities.rs",
      "// Completely unexpected upstream rewrite without expected signatures\n",
    );
    const indexBefore = readFileSync(join(root, "packages/shared/src/index.ts"), "utf8");

    await assert.rejects(
      () => runPatchEngine(root, ALL_PATCH_RULES),
      /Post-transform semantic anchor check failed/,
    );

    // Overlays must be removed and earlier modified files must be restored
    assert.equal(
      existsSync(join(root, "packages/shared/src/pi-desktop-isolation.ts")),
      false,
    );
    assert.equal(
      existsSync(join(root, "crates/host-core/src/pi_desktop_isolation.rs")),
      false,
    );
    assert.equal(
      readFileSync(join(root, "packages/shared/src/index.ts"), "utf8"),
      indexBefore,
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("detector requires both positive .pi-desktop migration and zero leaks before circuit-breaking", () => {
  const root = mkdtempSync(join(tmpdir(), "pi-desktop-upstream-native-"));
  try {
    writeFixture(root, "package.json", '{"name":"pi-desktop"}\n');
    writeFixture(root, "apps/desktop/package.json", '{"name":"@pi-desktop/desktop"}\n');

    // Case 1: Refactored variable still leaking `.pi` -> MUST NOT circuit-break as implemented-upstream
    writeFixture(
      root,
      "packages/agent-runtime/src/project-instructions.ts",
      'const dir = ".pi";\nexport const p = join(home, dir, "agent", "AGENTS.md");\n',
    );
    writeFixture(
      root,
      "packages/agent-runtime/src/custom-system-prompt.ts",
      'export const p = ".pi-desktop";\n',
    );
    writeFixture(
      root,
      "crates/host-core/src/config_sync/domains_capture.rs",
      'pub const P: &str = ".pi-desktop";\n',
    );
    writeFixture(
      root,
      "crates/host-core/src/agent_capabilities.rs",
      'pub const P: &str = ".pi-desktop/agents";\n',
    );
    assert.equal(detectTargetStatus(root).status, "needs-patch");

    // Case 2: Genuine full `.pi-desktop` migration with zero `.pi`/`.agents` leaks -> circuit-breaks
    writeFixture(
      root,
      "packages/agent-runtime/src/project-instructions.ts",
      'export const p = "~/.pi-desktop/agent/AGENTS.md";\n',
    );
    assert.equal(detectTargetStatus(root).status, "implemented-upstream");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("verifier catches space-prefixed .pi/plan, format!(\".pi/{kind}\"), SDK patch leaks, and Rust raw strings", () => {
  const rustSample = [
    'const JSON_FIXTURE: &str = r#"{"quote": "inner"}"#; // trailing comment with "~/.pi/agent"',
    'const LEAK_PROMPT: &str = "host writes a new .pi/plan artifact";',
    'const LEAK_FMT: &str = ".pi/{kind}/{filename}";',
  ].join("\n");

  const stripped = stripCommentsPreservingLines(rustSample, ".rs");
  assert.ok(!stripped.includes("~/.pi/agent"), "comment after Rust raw string must be stripped");
  assert.ok(stripped.includes("writes a new .pi/plan artifact"));

  const root = mkdtempSync(join(tmpdir(), "pi-verifier-edge-"));
  try {
    writeFixture(root, "packages/shared/src/pi-desktop-isolation.ts", "export const X = 1;\n");
    writeFixture(root, "crates/host-core/src/pi_desktop_isolation.rs", "pub const X: u8 = 1;\n");
    writeFixture(root, "crates/host-core/src/sample.rs", rustSample);

    const report = verifyPatchedRepository(root);
    assert.equal(report.ok, false);
    assert.equal(report.violations.length, 2);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("ensureSharedImports handles import type, inline type specifiers, aliases, and CRLF", () => {
  const input = [
    'import { createHash } from "node:crypto";',
    'import type { resolveDesktopAgentDir } from "@pi-desktop/shared";',
    "import {",
    "  type Mode,",
    "  resolveDesktopModesDir as otherName,",
    "  IPC,",
    '} from "@pi-desktop/shared";',
  ].join("\r\n");

  const output = ensureSharedImports(input, [
    "resolveDesktopAgentDir",
    "resolveDesktopModesDir",
  ]);

  assert.ok(output.includes("\r\n") && !output.includes(";\nimport"));
  assert.ok(output.includes('import { createHash } from "node:crypto";'));
  assert.ok(output.includes("type Mode,"));
  assert.ok(output.includes("resolveDesktopModesDir as otherName,"));
  // Both symbols must be added as direct value bindings into the value import block
  const valueBlock = output.match(/^import\s*\{([^}]*)\}\s*from\s*"@pi-desktop\/shared";/m);
  assert.ok(valueBlock);
  const parts = valueBlock[1].split(",").map((s) => s.trim()).filter(Boolean);
  assert.ok(parts.includes("resolveDesktopAgentDir"));
  assert.ok(parts.includes("resolveDesktopModesDir"));
});

test("CLI parseArgs rejects missing option values and export-patch leaves real git index clean", () => {
  assert.throws(() => parseArgs(["apply", "--target", "--dry-run"]), /requires a valid value/);
  assert.throws(() => parseArgs(["apply", "--unknown-flag"]), /Unknown option/);

  const { root } = createSyntheticUpstreamTree();
  const outPatch = join(mkdtempSync(join(tmpdir(), "pi-patch-out-")), "out.patch");
  try {
    const localePaths = ["en", "zh-CN"].map((locale) => `packages/i18n/src/locales/${locale}/index.ts`);
    for (const path of localePaths) {
      writeFixture(root, path, 'export const modeLocation = "~/.pi/modes/example";\n');
    }
    execFileSync("git", ["init", "-q"], { cwd: root });
    execFileSync("git", ["config", "user.email", "test@example.com"], { cwd: root });
    execFileSync("git", ["config", "user.name", "Test"], { cwd: root });
    execFileSync("git", ["add", "."], { cwd: root });
    execFileSync("git", ["commit", "-q", "-m", "init"], { cwd: root });

    // Create an unrelated untracked file to ensure export-patch neither stages nor includes it
    writeFixture(root, "UNRELATED_LOCAL_NOTE.txt", "keep me out of patch\n");

    // Dry-run export-patch must leave working tree and index completely untouched
    execFileSync(
      process.execPath,
      [CLI_BIN, "export-patch", "--target", root, "--out", outPatch, "--dry-run"],
      { stdio: "pipe" },
    );
    assert.equal(existsSync(outPatch), false);
    assert.equal(existsSync(join(root, "packages/shared/src/pi-desktop-isolation.ts")), false);

    // Real export-patch writes valid patch without leaving intent-to-add (`A `) entries in `.git/index`
    execFileSync(
      process.execPath,
      [CLI_BIN, "export-patch", "--target", root, "--out", outPatch],
      { stdio: "pipe" },
    );
    assert.equal(existsSync(outPatch), true);
    const patchContent = readFileSync(outPatch, "utf8");
    assert.ok(patchContent.includes("packages/shared/src/pi-desktop-isolation.ts"));
    for (const path of localePaths) {
      assert.ok(patchContent.includes(`diff --git a/${path} b/${path}`), `Missing exported change for ${path}`);
    }
    assert.ok(!patchContent.includes("UNRELATED_LOCAL_NOTE.txt"));

    // Verify `.git/index` has zero staged / intent-to-add changes (`git diff --cached --name-only` is empty)
    const cachedChanged = execFileSync("git", ["diff", "--cached", "--name-only"], {
      cwd: root,
      encoding: "utf8",
    }).trim();
    assert.equal(cachedChanged, "");
    const statusLines = execFileSync("git", ["status", "--porcelain"], {
      cwd: root,
      encoding: "utf8",
    });
    assert.ok(
      statusLines.includes("?? packages/shared/src/pi-desktop-isolation.ts"),
      `Expected overlay to remain untracked in real index, got:\n${statusLines}`,
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
    rmSync(dirname(outPatch), { recursive: true, force: true });
  }
});

test("sync-upstream refuses to wipe non-git or dirty custom target without --force", () => {
  const nonGitDir = mkdtempSync(join(tmpdir(), "pi-sync-nongit-"));
  const dirtyGitDir = mkdtempSync(join(tmpdir(), "pi-sync-dirtygit-"));
  try {
    writeFixture(nonGitDir, "precious.txt", "do not delete\n");
    assert.throws(
      () =>
        execFileSync(
          process.execPath,
          [CLI_BIN, "sync-upstream", "--target", nonGitDir],
          { stdio: "pipe" },
        ),
      (err) => String(err.stderr).includes("already exists and is not a git repository"),
    );
    assert.equal(existsSync(join(nonGitDir, "precious.txt")), true);

    execFileSync("git", ["init", "-q"], { cwd: dirtyGitDir });
    writeFixture(dirtyGitDir, "local-work.txt", "uncommitted\n");
    assert.throws(
      () =>
        execFileSync(
          process.execPath,
          [CLI_BIN, "sync-upstream", "--target", dirtyGitDir],
          { stdio: "pipe" },
        ),
      (err) => String(err.stderr).includes("Refusing to overwrite dirty git checkout"),
    );
    assert.equal(existsSync(join(dirtyGitDir, "local-work.txt")), true);
  } finally {
    rmSync(nonGitDir, { recursive: true, force: true });
    rmSync(dirtyGitDir, { recursive: true, force: true });
  }
});
