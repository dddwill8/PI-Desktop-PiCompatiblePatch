import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Inspect a target PI-Desktop repository before applying patches:
 * - `"invalid-target"`: not a recognizable PI-Desktop source checkout
 * - `"already-patched"`: this patcher's isolation hub is already present
 * - `"implemented-upstream"`: upstream PI-Desktop has natively decoupled from `~/.pi`
 * - `"needs-patch"`: upstream still references `~/.pi` / `~/.agents` and requires patching
 */
export function detectTargetStatus(targetRoot) {
  const pkgPath = join(targetRoot, "package.json");
  const desktopPkgPath = join(targetRoot, "apps/desktop/package.json");
  if (!existsSync(pkgPath) || !existsSync(desktopPkgPath)) {
    return {
      status: "invalid-target",
      reason: `Directory ${targetRoot} is not a valid PI-Desktop repository checkout.`,
    };
  }

  const tsHubPath = join(targetRoot, "packages/shared/src/pi-desktop-isolation.ts");
  const rsHubPath = join(targetRoot, "crates/host-core/src/pi_desktop_isolation.rs");
  if (existsSync(tsHubPath) && existsSync(rsHubPath)) {
    return {
      status: "already-patched",
      reason: "PI-Desktop isolation hub overlays are already installed in target tree.",
    };
  }

  const probeFiles = [
    {
      path: "packages/agent-runtime/src/project-instructions.ts",
      legacyPattern: /\.pi["'`\\/].*AGENTS\.md|join\([^)]*["']\.pi["']\s*,\s*["']agent["']/,
    },
    {
      path: "packages/agent-runtime/src/custom-system-prompt.ts",
      legacyPattern: /join\([^)]*["']\.pi["']/,
    },
    {
      path: "packages/agent-runtime/src/prompt-templates.ts",
      legacyPattern: /join\([^)]*["']\.pi["']/,
    },
    {
      path: "apps/desktop/electron/main/runtime/mode-catalog.ts",
      legacyPattern: /join\([^)]*["']\.pi["']\s*,\s*["']modes["']/,
    },
    {
      path: "crates/host-core/src/config_sync/domains_capture.rs",
      legacyPattern: /\.join\("\.pi"\)/,
    },
  ];

  const existingProbes = probeFiles.filter((probe) =>
    existsSync(join(targetRoot, probe.path)),
  );
  const remainingLegacy = existingProbes.filter((probe) => {
    const content = readFileSync(join(targetRoot, probe.path), "utf8");
    return probe.legacyPattern.test(content);
  });

  if (existingProbes.length >= 3 && remainingLegacy.length === 0) {
    return {
      status: "implemented-upstream",
      reason:
        "Upstream PI-Desktop has natively migrated core config paths away from ~/.pi; skipping patch.",
    };
  }

  return {
    status: "needs-patch",
    reason: `Found ${remainingLegacy.length}/${existingProbes.length} core modules still coupled to ~/.pi.`,
    coupledModules: remainingLegacy.map((item) => item.path),
  };
}
