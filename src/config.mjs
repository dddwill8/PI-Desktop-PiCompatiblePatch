import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const PATCHER_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const OVERLAYS_ROOT = join(PATCHER_ROOT, "overlays");
export const DEFAULT_UPSTREAM_REPO_URL = "https://github.com/vastsa/PI-Desktop.git";
export const DEFAULT_UPSTREAM_BRANCH = "main";
export const DEFAULT_UPSTREAM_CACHE_DIR = join(PATCHER_ROOT, ".upstream", "PI-Desktop");
export const DEFAULT_EXPORT_PATCH_PATH = join(PATCHER_ROOT, "dist", "pi-desktop-isolation.patch");

export const OVERLAY_FILES = [
  {
    source: join(OVERLAYS_ROOT, "packages/shared/src/pi-desktop-isolation.ts"),
    target: "packages/shared/src/pi-desktop-isolation.ts",
  },
  {
    source: join(OVERLAYS_ROOT, "crates/host-core/src/pi_desktop_isolation.rs"),
    target: "crates/host-core/src/pi_desktop_isolation.rs",
  },
];
