import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { OVERLAY_FILES } from "../config.mjs";
import { ensureSharedImports } from "../engine.mjs";

export const isolationCoreRules = [
  {
    id: "01.overlays",
    description: "Install zero-conflict TypeScript & Rust isolation hub overlays",
    customRun(targetRoot, { dryRun }) {
      let anyChanged = false;
      const touched = [];
      for (const item of OVERLAY_FILES) {
        const content = readFileSync(item.source, "utf8");
        const dest = join(targetRoot, item.target);
        const current = existsSync(dest) ? readFileSync(dest, "utf8") : null;
        if (current !== content) {
          anyChanged = true;
          if (!dryRun) {
            mkdirSync(dirname(dest), { recursive: true });
            writeFileSync(dest, content, "utf8");
          }
        }
        touched.push(item.target);
      }
      return {
        file: touched.join(", "),
        status: anyChanged ? "patched" : "already-aligned",
        changed: anyChanged,
      };
    },
  },
  {
    id: "01.shared-index",
    file: "packages/shared/src/index.ts",
    transform(source) {
      if (source.includes("./pi-desktop-isolation.js")) return source;
      const trimmed = source.replace(/\s*$/, "");
      return `${trimmed}\nexport * from "./pi-desktop-isolation.js";\n`;
    },
    verifyAfter: (src) => src.includes("./pi-desktop-isolation.js"),
  },
  {
    id: "01.rust-main-mod",
    file: "crates/host-core/src/main.rs",
    transform(source) {
      if (/\bmod\s+pi_desktop_isolation\s*;/.test(source)) return source;
      if (/\bmod\s+plans\s*;/.test(source)) {
        return source.replace(/\bmod\s+plans\s*;/, "mod pi_desktop_isolation;\nmod plans;");
      }
      return `mod pi_desktop_isolation;\n${source}`;
    },
    verifyAfter: (src) => /\bmod\s+pi_desktop_isolation\s*;/.test(src),
  },
  {
    id: "01.electron-main-env",
    file: "apps/desktop/electron/main/index.ts",
    transform(source) {
      let next = ensureSharedImports(source, ["applyDesktopIsolationEnv"]);
      if (!next.includes("applyDesktopIsolationEnv(dataDir)")) {
        next = next.replace(
          /process\.env\.PI_DESKTOP_DATA_DIR\s*=\s*dataDir\s*;/,
          "applyDesktopIsolationEnv(dataDir);",
        );
      }
      return next;
    },
    verifyAfter: (src) => src.includes("applyDesktopIsolationEnv(dataDir)"),
  },
  {
    id: "01.host-process-env",
    file: "packages/host-runtime/src/host-process.ts",
    transform(source) {
      let next = ensureSharedImports(source, ["applyDesktopIsolationEnv"]);
      if (!next.includes("PI_CODING_AGENT_DIR:")) {
        next = next.replace(
          /PI_DESKTOP_DATA_DIR:\s*options\.dataDir\s*,/,
          [
            "PI_DESKTOP_DATA_DIR: options.dataDir,",
            "        PI_CODING_AGENT_DIR: applyDesktopIsolationEnv(options.dataDir, { ...process.env }).agentDir,",
            "        PI_DESKTOP_AGENTS_DIR: applyDesktopIsolationEnv(options.dataDir, { ...process.env }).agentsDir,",
            "        PI_DESKTOP_MODES_DIR: applyDesktopIsolationEnv(options.dataDir, { ...process.env }).modesDir,",
          ].join("\n"),
        );
      }
      return next;
    },
    verifyAfter: (src) => src.includes("PI_CODING_AGENT_DIR:"),
  },
  {
    id: "01.remote-pi-host-env",
    file: "apps/pi-host/src/app.ts",
    optional: true,
    transform(source) {
      let next = ensureSharedImports(source, ["applyDesktopIsolationEnv"]);
      if (!next.includes("applyDesktopIsolationEnv(config.dataDir)")) {
        next = next.replace(
          /(await\s+mkdir\(\s*config\.dataDir\s*,[^;]+;\s*)/,
          "$1applyDesktopIsolationEnv(config.dataDir);\n  ",
        );
      }
      return next;
    },
    verifyAfter: (src) => src.includes("applyDesktopIsolationEnv(config.dataDir)"),
  },
];
