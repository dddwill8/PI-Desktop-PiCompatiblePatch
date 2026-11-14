import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { verifyPatchedRepository } from "./verifier.mjs";

function isNonEmptyFile(filePath) {
  return existsSync(filePath) && statSync(filePath).size > 0;
}

/**
 * Inspect a target PI-Desktop repository before applying patches:
 * - `"invalid-target"`: not a recognizable PI-Desktop source checkout
 * - `"already-patched"`: isolation hubs are installed AND full repo verification passes
 * - `"implemented-upstream"`: upstream natively migrated all `.pi` & `.agents` paths to `.pi-desktop`
 * - `"needs-patch"`: repository has unisolated `.pi` / `.agents` paths or incomplete patch state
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
  const hasBothHubs = isNonEmptyFile(tsHubPath) && isNonEmptyFile(rsHubPath);

  if (hasBothHubs) {
    const verification = verifyPatchedRepository(targetRoot);
    if (verification.ok) {
      return {
        status: "already-patched",
        reason: "PI-Desktop isolation hub overlays are installed and zero-escape verification passed.",
      };
    }
    return {
      status: "needs-patch",
      reason: `Isolation hubs exist, but ${verification.violations.length} unisolated reference(s) remain (partial patch or upstream update).`,
      violationsCount: verification.violations.length,
    };
  }

  // Check whether upstream natively implemented full `.pi-desktop` isolation:
  // Requires positive `.pi-desktop` markers in core runtime/host modules AND zero `.pi`/`.agents` leaks across the repo.
  const nativeMarkers = [
    {
      path: "packages/agent-runtime/src/project-instructions.ts",
      positive: /\.pi-desktop/,
    },
    {
      path: "packages/agent-runtime/src/custom-system-prompt.ts",
      positive: /\.pi-desktop/,
    },
    {
      path: "crates/host-core/src/config_sync/domains_capture.rs",
      positive: /\.pi-desktop/,
    },
    {
      path: "crates/host-core/src/agent_capabilities.rs",
      positive: /\.pi-desktop/,
    },
  ];

  const existingMarkers = nativeMarkers.filter((m) =>
    existsSync(join(targetRoot, m.path)),
  );
  const positivelyMigrated = existingMarkers.filter((m) =>
    m.positive.test(readFileSync(join(targetRoot, m.path), "utf8")),
  );

  const sourceScan = verifyPatchedRepository(targetRoot, {
    skipHubAndSdkSentinelCheck: true,
  });

  if (
    existingMarkers.length >= 3 &&
    positivelyMigrated.length === existingMarkers.length &&
    sourceScan.ok
  ) {
    return {
      status: "implemented-upstream",
      reason:
        "Upstream PI-Desktop has natively migrated all `.pi` and `.agents` paths to `.pi-desktop` with 0 leaks; skipping patch.",
    };
  }

  const violatedFiles = [...new Set(sourceScan.violations.map((v) => v.file))];
  return {
    status: "needs-patch",
    reason: `Found ${sourceScan.violations.length} unisolated ~/.pi or ~/.agents reference(s) across ${violatedFiles.length} production file(s).`,
    coupledModules: violatedFiles.slice(0, 15),
  };
}
