import { OVERLAY_FILES } from "../config.mjs";
import { ensureSharedImports } from "../engine.mjs";

export const isolationCoreRules = [
  {
    id: "01.overlays",
    description: "Install zero-conflict TypeScript & Rust isolation hub overlays",
    overlays: OVERLAY_FILES,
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
          /(process\.env\.PI_DESKTOP_DATA_DIR\s*=\s*dataDir\s*;)/,
          "$1\napplyDesktopIsolationEnv(dataDir);",
        );
      }
      return next;
    },
    verifyAfter: (src) =>
      src.includes("process.env.PI_DESKTOP_DATA_DIR = dataDir;") &&
      src.includes("applyDesktopIsolationEnv(dataDir)"),
  },
  {
    id: "01.host-process-env",
    file: "packages/host-runtime/src/host-process.ts",
    transform(source) {
      let next = ensureSharedImports(source, ["buildDesktopIsolationEnv"]);
      if (!next.includes("buildDesktopIsolationEnv(options.dataDir")) {
        if (/\.\.\.\(options\.env\s*\?\?\s*\{\}\)/.test(next)) {
          next = next.replace(
            /(\.\.\.\(options\.env\s*\?\?\s*\{\}\)\s*,?)/,
            "$1\n        ...buildDesktopIsolationEnv(options.dataDir, options.env),",
          );
        } else {
          next = next.replace(
            /(PI_DESKTOP_DATA_DIR:\s*options\.dataDir\s*,)/,
            "$1\n  ...buildDesktopIsolationEnv(options.dataDir),",
          );
        }
      }
      return next;
    },
    verifyAfter: (src) => src.includes("buildDesktopIsolationEnv(options.dataDir"),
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
