#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  DEFAULT_EXPORT_PATCH_PATH,
  DEFAULT_UPSTREAM_BRANCH,
  DEFAULT_UPSTREAM_CACHE_DIR,
  DEFAULT_UPSTREAM_REPO_URL,
  OVERLAY_FILES,
} from "../src/config.mjs";
import { detectTargetStatus } from "../src/detector.mjs";
import { runPatchEngine } from "../src/engine.mjs";
import { ALL_PATCH_RULES } from "../src/rules/index.mjs";
import { verifyPatchedRepository } from "../src/verifier.mjs";

function requireOptionValue(arg, next, forbidLeadingDash = true) {
  if (next === undefined || (forbidLeadingDash && next.startsWith("-"))) {
    throw new Error(`Option ${arg} requires a valid value.`);
  }
  return next;
}

export function parseArgs(argv) {
  const positional = [];
  const flags = {
    target: DEFAULT_UPSTREAM_CACHE_DIR,
    repo: DEFAULT_UPSTREAM_REPO_URL,
    branch: DEFAULT_UPSTREAM_BRANCH,
    out: DEFAULT_EXPORT_PATCH_PATH,
    dryRun: false,
    force: false,
    regenerateSdkPatch: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--target") {
      flags.target = resolve(requireOptionValue(arg, argv[++i]));
    } else if (arg === "--repo") {
      flags.repo = requireOptionValue(arg, argv[++i]);
    } else if (arg === "--branch") {
      flags.branch = requireOptionValue(arg, argv[++i]);
    } else if (arg === "--out") {
      flags.out = resolve(requireOptionValue(arg, argv[++i]));
    } else if (arg === "--dry-run") {
      flags.dryRun = true;
    } else if (arg === "--force") {
      flags.force = true;
    } else if (arg === "--regenerate-sdk-patch") {
      flags.regenerateSdkPatch = true;
    } else if (arg === "-h" || arg === "--help") {
      flags.help = true;
    } else if (arg.startsWith("-")) {
      throw new Error(`Unknown option: ${arg}. Run with --help for usage.`);
    } else {
      positional.push(arg);
    }
  }

  return { command: positional[0] ?? "help", flags };
}

function printHelp() {
  console.log(`PI-Desktop <-> Pi CLI Isolation Patcher

Usage:
  node bin/pi-desktop-patch.mjs <command> [options]

Commands:
  sync-upstream   Shallow-clone or update official vastsa/PI-Desktop into .upstream/PI-Desktop
  check           Detect whether target needs patching, is already patched, or was implemented upstream
  apply           Apply idempotent semantic isolation patch rules to target PI-Desktop checkout
  verify          Scan all production TS/JS/Rust sources in target to confirm 0 escaped ~/.pi or ~/.agents paths
  export-patch    Generate a clean standalone unified Git patch file (dist/pi-desktop-isolation.patch)

Options:
  --target <dir>          Target PI-Desktop repository path (default: .upstream/PI-Desktop)
  --repo <url>            Official upstream git URL (default: ${DEFAULT_UPSTREAM_REPO_URL})
  --branch <ref>          Upstream branch or tag to sync (default: ${DEFAULT_UPSTREAM_BRANCH})
  --out <file>            Output file for export-patch (default: dist/pi-desktop-isolation.patch)
  --dry-run               Preview outcomes without modifying target files on disk
  --regenerate-sdk-patch  Use 'pnpm patch' + 'pnpm patch-commit' dynamically for new SDK versions
  --force                 Allow resetting custom --target in sync-upstream or forcing re-apply
`);
}

function syncUpstream({ target, repo, branch, force }) {
  const resolvedTarget = resolve(target);
  const isDefaultCache = resolvedTarget === resolve(DEFAULT_UPSTREAM_CACHE_DIR);
  const gitDir = join(resolvedTarget, ".git");

  if (existsSync(gitDir)) {
    if (!isDefaultCache && !force) {
      const dirty = execFileSync("git", ["status", "--porcelain"], {
        cwd: resolvedTarget,
        encoding: "utf8",
      }).trim();
      if (dirty) {
        throw new Error(
          `Refusing to overwrite dirty git checkout at ${resolvedTarget}. Pass --force or use the default .upstream/PI-Desktop cache.`,
        );
      }
    }

    console.log(`[sync-upstream] Updating existing checkout at ${resolvedTarget} (${branch})...`);
    execFileSync("git", ["remote", "set-url", "origin", repo], {
      cwd: resolvedTarget,
      stdio: "pipe",
    });

    const isShallow = existsSync(join(gitDir, "shallow"));
    const fetchArgs = isShallow
      ? ["fetch", "--depth", "1", "origin", "--", branch]
      : ["fetch", "origin", "--", branch];
    execFileSync("git", fetchArgs, {
      cwd: resolvedTarget,
      stdio: "inherit",
    });
    execFileSync("git", ["checkout", "-f", "FETCH_HEAD"], {
      cwd: resolvedTarget,
      stdio: "inherit",
    });
    if (isDefaultCache || force) {
      execFileSync("git", ["clean", "-fd"], {
        cwd: resolvedTarget,
        stdio: "inherit",
      });
    }
  } else {
    if (existsSync(resolvedTarget) && !isDefaultCache && !force) {
      throw new Error(
        `Target directory ${resolvedTarget} already exists and is not a git repository. Pass --force to replace it.`,
      );
    }

    mkdirSync(dirname(resolvedTarget), { recursive: true });
    const stagingDir = `${resolvedTarget}.clone-${process.pid}-${Date.now()}`;
    rmSync(stagingDir, { recursive: true, force: true });
    console.log(`[sync-upstream] Cloning ${repo} (${branch}) -> ${resolvedTarget}...`);
    try {
      execFileSync(
        "git",
        ["clone", "--depth", "1", "--branch", branch, "--", repo, stagingDir],
        { stdio: "inherit" },
      );
      rmSync(resolvedTarget, { recursive: true, force: true });
      renameSync(stagingDir, resolvedTarget);
    } catch (err) {
      rmSync(stagingDir, { recursive: true, force: true });
      throw err;
    }
  }

  const head = execFileSync("git", ["rev-parse", "--short", "HEAD"], {
    cwd: resolvedTarget,
    encoding: "utf8",
  }).trim();
  console.log(`[sync-upstream] Ready at commit ${head}`);
}

function collectManagedPaths(targetRoot) {
  const paths = new Set();
  for (const overlay of OVERLAY_FILES) {
    paths.add(overlay.target);
  }
  for (const rule of ALL_PATCH_RULES) {
    for (const file of rule.files ?? [rule.file]) {
      if (file && existsSync(join(targetRoot, file))) {
        paths.add(file);
      }
    }
  }
  for (const extra of ["pnpm-lock.yaml", "pnpm-workspace.yaml"]) {
    if (existsSync(join(targetRoot, extra))) {
      paths.add(extra);
    }
  }
  const patchesDir = join(targetRoot, "patches");
  if (existsSync(patchesDir)) {
    paths.add("patches");
  }
  return [...paths];
}

async function runApply(flags) {
  const detection = detectTargetStatus(flags.target);
  if (detection.status === "invalid-target") {
    throw new Error(detection.reason);
  }
  if (detection.status === "implemented-upstream" && !flags.force) {
    console.log(`[apply] SKIP: ${detection.reason}`);
    return { skippedUpstream: true, results: [] };
  }

  const results = await runPatchEngine(flags.target, ALL_PATCH_RULES, {
    dryRun: flags.dryRun,
    regenerateSdkPatch: flags.regenerateSdkPatch,
  });

  const changedCount = results.filter((r) => r.changed).length;
  for (const item of results) {
    console.log(`  [${item.status.padEnd(16)}] ${item.id} -> ${item.file}`);
  }
  console.log(
    `[apply] Completed (${changedCount}/${results.length} rules modified files${flags.dryRun ? ", dry-run" : ""}).`,
  );
  return { skippedUpstream: false, results };
}

function runVerify(target) {
  const report = verifyPatchedRepository(target);
  if (!report.ok) {
    console.error(
      `[verify] FAILED: Found ${report.violations.length} unisolated path reference(s) across ${report.scannedFiles} scanned production files:`,
    );
    for (const v of report.violations) {
      console.error(`  - ${v.file}:${v.line} [${v.rule}]\n      ${v.snippet}`);
    }
    process.exitCode = 1;
    return report;
  }
  console.log(
    `[verify] PASSED: Scanned ${report.scannedFiles} production source files (TS/TSX/JS/Rust) + SDK patches — 0 escaped ~/.pi or ~/.agents references.`,
  );
  return report;
}

function generatePatchBufferWithTempIndex(repoDir) {
  const realGitDirRaw = execFileSync("git", ["rev-parse", "--git-dir"], {
    cwd: repoDir,
    encoding: "utf8",
  }).trim();
  const realGitDir = resolve(repoDir, realGitDirRaw);
  const realIndex = join(realGitDir, "index");

  const tempDir = mkdtempSync(join(tmpdir(), "pi-patch-idx-"));
  const tempIndex = join(tempDir, "index");
  try {
    if (existsSync(realIndex)) {
      copyFileSync(realIndex, tempIndex);
    }
    const gitEnv = { ...process.env, GIT_INDEX_FILE: tempIndex };
    const overlayTargets = OVERLAY_FILES.map((item) => item.target);
    execFileSync("git", ["add", "-N", "--", ...overlayTargets], {
      cwd: repoDir,
      env: gitEnv,
      stdio: "pipe",
    });

    const managedPaths = collectManagedPaths(repoDir);
    return execFileSync("git", ["diff", "--binary", "HEAD", "--", ...managedPaths], {
      cwd: repoDir,
      env: gitEnv,
      maxBuffer: 64 * 1024 * 1024,
    });
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
}

async function runExportPatch(flags) {
  const resolvedTarget = resolve(flags.target);
  if (!existsSync(join(resolvedTarget, ".git"))) {
    throw new Error(
      `Target ${resolvedTarget} is not a git repository; export-patch requires a git checkout.`,
    );
  }

  if (flags.dryRun) {
    const tempParent = mkdtempSync(join(tmpdir(), "pi-export-dryrun-"));
    const worktreeDir = join(tempParent, "wt");
    try {
      execFileSync(
        "git",
        ["worktree", "add", "--quiet", "--detach", worktreeDir, "HEAD"],
        { cwd: resolvedTarget, stdio: "pipe" },
      );
      const { skippedUpstream } = await runApply({
        ...flags,
        target: worktreeDir,
        dryRun: false,
      });
      if (skippedUpstream) {
        throw new Error(
          "Upstream already implements .pi-desktop isolation natively; no patch to export (pass --force to override).",
        );
      }
      const verification = verifyPatchedRepository(worktreeDir);
      if (!verification.ok) {
        throw new Error("Refusing to export patch because post-patch verification failed.");
      }
      const diffBuffer = generatePatchBufferWithTempIndex(worktreeDir);
      console.log(
        `[export-patch] Dry-run succeeded (${diffBuffer.length} bytes would be written to ${flags.out}).`,
      );
      return;
    } finally {
      try {
        execFileSync("git", ["worktree", "remove", "--force", worktreeDir], {
          cwd: resolvedTarget,
          stdio: "pipe",
        });
      } catch {
        // Ignore cleanup errors
      }
      rmSync(tempParent, { recursive: true, force: true });
    }
  }

  const { skippedUpstream } = await runApply({ ...flags, dryRun: false });
  if (skippedUpstream) {
    throw new Error(
      "Upstream already implements .pi-desktop isolation natively; no patch to export (pass --force to override).",
    );
  }

  const verification = runVerify(resolvedTarget);
  if (!verification.ok) {
    throw new Error("Refusing to export patch because post-patch verification failed.");
  }

  const diffBuffer = generatePatchBufferWithTempIndex(resolvedTarget);
  mkdirSync(dirname(flags.out), { recursive: true });
  writeFileSync(flags.out, diffBuffer);
  console.log(
    `[export-patch] Wrote standalone unified patch (${diffBuffer.length} bytes) -> ${flags.out}`,
  );
}

async function main() {
  const { command, flags } = parseArgs(process.argv.slice(2));
  if (flags.help || command === "help") {
    printHelp();
    return;
  }

  switch (command) {
    case "sync-upstream":
      syncUpstream(flags);
      break;
    case "check": {
      const info = detectTargetStatus(flags.target);
      console.log(JSON.stringify(info, null, 2));
      if (info.status === "invalid-target") process.exitCode = 1;
      break;
    }
    case "apply":
      await runApply(flags);
      break;
    case "verify":
      runVerify(flags.target);
      break;
    case "export-patch":
      await runExportPatch(flags);
      break;
    default:
      throw new Error(`Unknown command: ${command}. Run with --help for usage.`);
  }
}

const isDirectExecution =
  process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));

if (isDirectExecution) {
  main().catch((error) => {
    console.error(
      `[pi-desktop-patch] ERROR: ${error instanceof Error ? error.message : String(error)}`,
    );
    process.exit(1);
  });
}
