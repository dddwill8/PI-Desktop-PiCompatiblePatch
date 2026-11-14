#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import {
  DEFAULT_EXPORT_PATCH_PATH,
  DEFAULT_UPSTREAM_BRANCH,
  DEFAULT_UPSTREAM_CACHE_DIR,
  DEFAULT_UPSTREAM_REPO_URL,
} from "../src/config.mjs";
import { detectTargetStatus } from "../src/detector.mjs";
import { runPatchEngine } from "../src/engine.mjs";
import { ALL_PATCH_RULES } from "../src/rules/index.mjs";
import { verifyPatchedRepository } from "../src/verifier.mjs";

function parseArgs(argv) {
  const positional = [];
  const flags = {
    target: DEFAULT_UPSTREAM_CACHE_DIR,
    repo: DEFAULT_UPSTREAM_REPO_URL,
    branch: DEFAULT_UPSTREAM_BRANCH,
    out: DEFAULT_EXPORT_PATCH_PATH,
    dryRun: false,
    force: false,
    regenerateSdkPatch: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--target" && argv[i + 1]) {
      flags.target = resolve(argv[++i]);
    } else if (arg === "--repo" && argv[i + 1]) {
      flags.repo = argv[++i];
    } else if (arg === "--branch" && argv[i + 1]) {
      flags.branch = argv[++i];
    } else if (arg === "--out" && argv[i + 1]) {
      flags.out = resolve(argv[++i]);
    } else if (arg === "--dry-run") {
      flags.dryRun = true;
    } else if (arg === "--force") {
      flags.force = true;
    } else if (arg === "--regenerate-sdk-patch") {
      flags.regenerateSdkPatch = true;
    } else if (arg === "-h" || arg === "--help") {
      flags.help = true;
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
  sync-upstream   Shallow-clone or reset official vastsa/PI-Desktop into .upstream/PI-Desktop
  check           Detect whether target needs patching, is already patched, or was implemented upstream
  apply           Apply idempotent semantic isolation patch rules to target PI-Desktop checkout
  verify          Scan all production TS/JS/Rust sources in target to confirm 0 escaped ~/.pi or ~/.agents paths
  export-patch    Generate a clean standalone unified Git patch file (dist/pi-desktop-isolation.patch)

Options:
  --target <dir>          Target PI-Desktop repository path (default: .upstream/PI-Desktop)
  --repo <url>            Official upstream git URL (default: ${DEFAULT_UPSTREAM_REPO_URL})
  --branch <ref>          Upstream branch or tag to sync (default: ${DEFAULT_UPSTREAM_BRANCH})
  --out <file>            Output file for export-patch (default: dist/pi-desktop-isolation.patch)
  --dry-run               Preview rule outcomes without writing files
  --regenerate-sdk-patch  Use 'pnpm patch' + 'pnpm patch-commit' dynamically for new SDK versions
  --force                 Re-run rules even if target is detected as already patched
`);
}

function syncUpstream({ target, repo, branch }) {
  if (existsSync(resolve(target, ".git"))) {
    console.log(`[sync-upstream] Updating existing checkout at ${target} (${branch})...`);
    execFileSync("git", ["fetch", "--depth", "1", "origin", branch], {
      cwd: target,
      stdio: "inherit",
    });
    execFileSync("git", ["checkout", "-f", "FETCH_HEAD"], {
      cwd: target,
      stdio: "inherit",
    });
    execFileSync("git", ["clean", "-fd"], {
      cwd: target,
      stdio: "inherit",
    });
  } else {
    rmSync(target, { recursive: true, force: true });
    mkdirSync(dirname(target), { recursive: true });
    console.log(`[sync-upstream] Cloning ${repo} (${branch}) -> ${target}...`);
    execFileSync(
      "git",
      ["clone", "--depth", "1", "--branch", branch, repo, target],
      { stdio: "inherit" },
    );
  }
  const head = execFileSync("git", ["rev-parse", "--short", "HEAD"], {
    cwd: target,
    encoding: "utf8",
  }).trim();
  console.log(`[sync-upstream] Ready at commit ${head}`);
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

async function runExportPatch(flags) {
  const { skippedUpstream } = await runApply({ ...flags, dryRun: false });
  if (skippedUpstream) return;

  const verification = runVerify(flags.target);
  if (!verification.ok) {
    throw new Error("Refusing to export patch because post-patch verification failed.");
  }

  // Stage untracked overlay files with intent-to-add (`git add -N`) so `git diff` includes them cleanly
  execFileSync(
    "git",
    [
      "add",
      "-N",
      "packages/shared/src/pi-desktop-isolation.ts",
      "crates/host-core/src/pi_desktop_isolation.rs",
    ],
    { cwd: flags.target, stdio: "pipe" },
  );

  const diffBuffer = execFileSync("git", ["diff", "--binary", "HEAD"], {
    cwd: flags.target,
    maxBuffer: 64 * 1024 * 1024,
  });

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

main().catch((error) => {
  console.error(`[pi-desktop-patch] ERROR: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
