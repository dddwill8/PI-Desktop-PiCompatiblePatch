import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join, relative } from "node:path";

const PRODUCTION_ROOTS = ["apps", "packages", "crates"];
const SOURCE_EXTENSIONS = new Set([".ts", ".tsx", ".js", ".mjs", ".rs"]);
const IGNORED_DIRS = new Set([
  "node_modules",
  "dist",
  "dist-bundle",
  "out",
  "target",
  ".git",
  "test",
  "tests",
  "capture",
  "docs",
]);

function isTestFile(relPath) {
  const normalized = relPath.replace(/\\/g, "/");
  if (normalized.startsWith("apps/docs/")) return true;
  if (/\/(test|tests|__tests__|capture)\//.test(normalized)) return true;
  if (/\.(test|spec|e2e)\.(ts|tsx|js|mjs)$/.test(normalized)) return true;
  if (/(?:^|\/|_)tests?\.rs$/.test(normalized)) return true;
  return false;
}

/**
 * Strip `//` line comments and `/* ... * /` block comments while preserving
 * string/template literals and line breaks (so line numbers stay exact).
 */
export function stripCommentsPreservingLines(source) {
  let out = "";
  let i = 0;
  const len = source.length;
  let state = "code"; // code | single | double | backtick | lineComment | blockComment

  while (i < len) {
    const ch = source[i];
    const next = source[i + 1];

    if (state === "code") {
      if (ch === "/" && next === "/") {
        state = "lineComment";
        out += "  ";
        i += 2;
        continue;
      }
      if (ch === "/" && next === "*") {
        state = "blockComment";
        out += "  ";
        i += 2;
        continue;
      }
      if (ch === "'") {
        // Avoid treating Rust lifetime `'a` / `'static` as a string literal
        if (/[A-Za-z_]/.test(next || "") && source[i + 2] !== "'") {
          out += ch;
          i += 1;
          continue;
        }
        state = "single";
      } else if (ch === '"') {
        state = "double";
      } else if (ch === "`") {
        state = "backtick";
      }
      out += ch;
      i += 1;
      continue;
    }

    if (state === "lineComment") {
      if (ch === "\n") {
        state = "code";
        out += "\n";
      } else {
        out += " ";
      }
      i += 1;
      continue;
    }

    if (state === "blockComment") {
      if (ch === "*" && next === "/") {
        state = "code";
        out += "  ";
        i += 2;
        continue;
      }
      out += ch === "\n" ? "\n" : " ";
      i += 1;
      continue;
    }

    // Inside string literal
    if (ch === "\\" && i + 1 < len) {
      out += ch + source[i + 1];
      i += 2;
      continue;
    }
    if (
      (state === "single" && ch === "'") ||
      (state === "double" && ch === '"') ||
      (state === "backtick" && ch === "`")
    ) {
      state = "code";
    }
    out += ch;
    i += 1;
  }

  return out;
}

const FORBIDDEN_PATTERNS = [
  {
    name: "Exact `.pi` directory segment literal",
    regex: /["'`]\.pi["'`]/,
  },
  {
    name: "Legacy `~/.pi/` or `.pi/` path reference",
    regex: /(?:~\/|^|["'`\\/])\.pi\/(?:agent|modes|prompts|extensions|plan|goal|goals|runs|sessions|settings\.json|SYSTEM\.md|APPEND_SYSTEM\.md)\b/,
  },
  {
    name: "Unisolated `.agents` directory segment literal",
    regex: /["'`]\.agents["'`]/,
  },
  {
    name: "Unisolated `~/.agents/` or `/.agents/` path reference",
    regex: /(?:~|["'`])\/?\.agents\/(?:skills|servers|subagents)\b/,
  },
];

function walkSourceFiles(rootDir, currentRel = "", acc = []) {
  const fullDir = currentRel ? join(rootDir, currentRel) : rootDir;
  if (!existsSync(fullDir)) return acc;

  for (const entry of readdirSync(fullDir)) {
    if (IGNORED_DIRS.has(entry)) continue;
    const relPath = currentRel ? `${currentRel}/${entry}` : entry;
    const fullPath = join(rootDir, relPath);
    const st = statSync(fullPath);
    if (st.isDirectory()) {
      walkSourceFiles(rootDir, relPath, acc);
    } else if (st.isFile() && SOURCE_EXTENSIONS.has(extname(entry))) {
      if (!isTestFile(relPath)) {
        acc.push(relPath);
      }
    }
  }
  return acc;
}

export function verifyPatchedRepository(targetRoot) {
  const violations = [];
  let scannedFiles = 0;

  // 1. Verify isolation hubs exist
  for (const requiredFile of [
    "packages/shared/src/pi-desktop-isolation.ts",
    "crates/host-core/src/pi_desktop_isolation.rs",
  ]) {
    if (!existsSync(join(targetRoot, requiredFile))) {
      violations.push({
        file: requiredFile,
        line: 1,
        rule: "Missing isolation hub overlay",
        snippet: requiredFile,
      });
    }
  }

  // 2. Verify SDK patch carries .pi-desktop configDir
  const wsYaml = join(targetRoot, "pnpm-workspace.yaml");
  if (existsSync(wsYaml)) {
    const wsContent = readFileSync(wsYaml, "utf8");
    const m = wsContent.match(
      /['"]?@(?:earendil-works|mariozechner)\/pi-coding-agent@[^'":\s]+['"]?\s*:\s*([^\r\n]+)/,
    );
    if (m) {
      const patchRel = m[1].trim();
      const patchPath = join(targetRoot, patchRel);
      if (!existsSync(patchPath)) {
        violations.push({
          file: patchRel,
          line: 1,
          rule: "Missing pi-coding-agent patch file",
          snippet: patchRel,
        });
      } else {
        const patchText = readFileSync(patchPath, "utf8");
        if (!patchText.includes('+export const CONFIG_DIR_NAME = ".pi-desktop";')) {
          violations.push({
            file: patchRel,
            line: 1,
            rule: "SDK patch missing CONFIG_DIR_NAME = .pi-desktop",
            snippet: "dist/config.js hunk absent",
          });
        }
      }
    }
  }

  // 3. Scan all production TS/TSX/JS/MJS/RS files for escaped .pi / .agents references
  for (const prodRoot of PRODUCTION_ROOTS) {
    const files = walkSourceFiles(targetRoot, prodRoot);
    for (const relFile of files) {
      scannedFiles += 1;
      const raw = readFileSync(join(targetRoot, relFile), "utf8");
      const stripped = stripCommentsPreservingLines(raw);
      const lines = stripped.split("\n");
      const rawLines = raw.split("\n");

      for (let idx = 0; idx < lines.length; idx += 1) {
        const line = lines[idx];
        for (const pattern of FORBIDDEN_PATTERNS) {
          if (pattern.regex.test(line)) {
            violations.push({
              file: relative(targetRoot, join(targetRoot, relFile)),
              line: idx + 1,
              rule: pattern.name,
              snippet: rawLines[idx].trim(),
            });
          }
        }
      }
    }
  }

  return {
    ok: violations.length === 0,
    scannedFiles,
    violations,
  };
}
