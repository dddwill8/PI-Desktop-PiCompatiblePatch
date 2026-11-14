import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join, relative } from "node:path";

const PRODUCTION_ROOTS = ["apps", "packages", "crates"];
const SOURCE_EXTENSIONS = new Set([".ts", ".tsx", ".js", ".mjs", ".rs"]);
const IGNORED_DIRS = new Set([
  "node_modules",
  "dist",
  "dist-bundle",
  "out",
  ".git",
  "test",
  "tests",
  "__tests__",
  "capture",
]);

function shouldSkipDir(relPath, entry) {
  if (IGNORED_DIRS.has(entry)) return true;
  const normalized = relPath.replace(/\\/g, "/");
  if (normalized === "apps/docs") return true;
  if (entry === "target" && (normalized === "target" || normalized === "crates/target")) {
    return true;
  }
  return false;
}

function isTestFile(relPath) {
  const normalized = relPath.replace(/\\/g, "/");
  if (normalized.startsWith("apps/docs/")) return true;
  if (/\/(test|tests|__tests__|capture)\//.test(normalized)) return true;
  if (/\.(test|spec|e2e)\.(ts|tsx|js|mjs)$/.test(normalized)) return true;
  if (/(?:^|\/|_)tests?\.rs$/.test(normalized)) return true;
  return false;
}

/**
 * Check if `source` at `pos` opens a Rust raw string (`r"..."`, `r#"..."#`, `br#"..."#`).
 * Returns `{ prefixLen, hashes }` or `null`.
 */
function matchRustRawStringOpen(source, pos) {
  let cursor = pos;
  if (source[cursor] === "b" && source[cursor + 1] === "r") {
    cursor += 2;
  } else if (source[cursor] === "r") {
    const prev = pos > 0 ? source[pos - 1] : "";
    if (/[A-Za-z0-9_]/.test(prev)) return null;
    cursor += 1;
  } else {
    return null;
  }

  let hashes = 0;
  while (source[cursor] === "#") {
    hashes += 1;
    cursor += 1;
  }
  if (source[cursor] !== '"') return null;
  return { prefixLen: cursor - pos + 1, hashes };
}

/**
 * Strip `//` line comments and `/* ... * /` block comments while preserving
 * string/template/raw-string literals and exact line numbers.
 */
export function stripCommentsPreservingLines(source, ext = "") {
  let out = "";
  let i = 0;
  const len = source.length;
  let state = "code"; // code | single | double | backtick | rustRaw | lineComment | blockComment
  let rawHashes = 0;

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
      if (ext === ".rs" || ext === "") {
        const rawOpen = matchRustRawStringOpen(source, i);
        if (rawOpen) {
          state = "rustRaw";
          rawHashes = rawOpen.hashes;
          out += source.slice(i, i + rawOpen.prefixLen);
          i += rawOpen.prefixLen;
          continue;
        }
      }
      if (ch === "'") {
        // Avoid treating Rust lifetime `'a` / `'static` as a character/string literal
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
        out += ch === "\r" ? "\r" : " ";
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
      out += ch === "\n" || ch === "\r" ? ch : " ";
      i += 1;
      continue;
    }

    if (state === "rustRaw") {
      if (ch === '"') {
        let matched = true;
        for (let h = 0; h < rawHashes; h += 1) {
          if (source[i + 1 + h] !== "#") {
            matched = false;
            break;
          }
        }
        if (matched) {
          const closeLen = 1 + rawHashes;
          out += source.slice(i, i + closeLen);
          i += closeLen;
          state = "code";
          continue;
        }
      }
      out += ch;
      i += 1;
      continue;
    }

    // Standard string / template literal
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
    name: "Unisolated `~/.pi` or `.pi/` path reference",
    regex: /(?:~[\\/]|^|["'`\s\\/])\.pi(?:[\\/]|["'`])/,
  },
  {
    name: "Exact `.agents` directory segment literal",
    regex: /["'`]\.agents["'`]/,
  },
  {
    name: "Unisolated `~/.agents` or `.agents/` path reference",
    regex: /(?:~[\\/]|^|["'`\s\\/}])\.agents(?:[\\/]|["'`])/,
  },
];

function walkSourceFiles(rootDir, currentRel = "", acc = []) {
  const fullDir = currentRel ? join(rootDir, currentRel) : rootDir;
  if (!existsSync(fullDir)) return acc;

  for (const entry of readdirSync(fullDir)) {
    const relPath = currentRel ? `${currentRel}/${entry}` : entry;
    if (shouldSkipDir(relPath, entry)) continue;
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

function stripYamlCommentAndQuotes(raw) {
  return raw
    .replace(/\s+#.*$/, "")
    .trim()
    .replace(/^['"]|['"]$/g, "");
}

function auditSdkPatchFile(patchRel, patchText, violations) {
  const requiredHunkMarkers = [
    {
      marker: '+export const CONFIG_DIR_NAME = ".pi-desktop";',
      rule: "SDK patch missing CONFIG_DIR_NAME = .pi-desktop in dist/config.js",
    },
    {
      marker: "process.env.PI_DESKTOP_AGENT_DIR || process.env[ENV_AGENT_DIR]",
      rule: "SDK patch missing PI_DESKTOP_AGENT_DIR override in getAgentDir()",
    },
    {
      marker: 'join(dir, ".pi-desktop", "agents", "skills")',
      rule: "SDK patch missing .pi-desktop/agents/skills in package-manager.js",
    },
    {
      marker: 'join(currentDir, ".pi-desktop", "agents", "skills")',
      rule: "SDK patch missing .pi-desktop/agents/skills in trust-manager.js",
    },
  ];

  for (const req of requiredHunkMarkers) {
    if (!patchText.includes(req.marker)) {
      violations.push({
        file: patchRel,
        line: 1,
        rule: req.rule,
        snippet: req.marker,
      });
    }
  }

  const lines = patchText.replace(/\r\n/g, "\n").split("\n");
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (!line.startsWith("+") || line.startsWith("+++")) continue;
    const addedCode = stripCommentsPreservingLines(line.slice(1), ".js");
    for (const pattern of FORBIDDEN_PATTERNS) {
      if (pattern.regex.test(addedCode)) {
        violations.push({
          file: patchRel,
          line: i + 1,
          rule: `SDK patch added unisolated path (${pattern.name})`,
          snippet: line.trim(),
        });
      }
    }
  }
}

export function verifyPatchedRepository(targetRoot, options = {}) {
  const { skipHubAndSdkSentinelCheck = false } = options;
  const violations = [];
  let scannedFiles = 0;

  // 1. Verify isolation hubs exist and are non-empty
  if (!skipHubAndSdkSentinelCheck) {
    for (const requiredFile of [
      "packages/shared/src/pi-desktop-isolation.ts",
      "crates/host-core/src/pi_desktop_isolation.rs",
    ]) {
      const hubFull = join(targetRoot, requiredFile);
      if (!existsSync(hubFull) || statSync(hubFull).size === 0) {
        violations.push({
          file: requiredFile,
          line: 1,
          rule: "Missing or empty isolation hub overlay",
          snippet: requiredFile,
        });
      }
    }

    // 2. Verify SDK patch carries complete .pi-desktop isolation hunks & zero added leaks
    const wsYaml = join(targetRoot, "pnpm-workspace.yaml");
    if (existsSync(wsYaml)) {
      const wsContent = readFileSync(wsYaml, "utf8");
      const m = wsContent.match(
        /['"]?@(?:earendil-works|mariozechner)\/pi-coding-agent@[^'":\s]+['"]?\s*:\s*([^\r\n]+)/,
      );
      if (m) {
        const patchRel = stripYamlCommentAndQuotes(m[1]);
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
          auditSdkPatchFile(patchRel, patchText, violations);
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
      const stripped = stripCommentsPreservingLines(raw, extname(relFile));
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
