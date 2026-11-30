import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

/**
 * Parse a `import { ... } from "@pi-desktop/shared"` specifier block and check
 * whether `symbol` is already bound directly as a runtime value (not `type X`
 * and not aliased `X as Y`).
 */
function hasDirectValueBinding(specifierBlock, symbol) {
  const parts = specifierBlock
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  for (const part of parts) {
    if (/^type\s+/.test(part)) continue;
    if (part === symbol) return true;
  }
  return false;
}

/**
 * Ensure named runtime value symbols are imported from `@pi-desktop/shared`.
 * Safely ignores `import type { ... }`, preserves inline `type Foo` specifiers
 * and aliases, never spans across preceding `import` blocks, and preserves EOLs.
 */
export function ensureSharedImports(source, symbols) {
  const eol = source.includes("\r\n") ? "\r\n" : "\n";
  let next = source.replace(/\r\n/g, "\n");
  const missing = [];

  const valueImportRegex =
    /^import\s*\{([^}]*)\}\s*from\s*["']@pi-desktop\/shared["'];?/m;

  for (const symbol of symbols) {
    const match = next.match(valueImportRegex);
    if (match) {
      const specifiers = match[1];
      if (!hasDirectValueBinding(specifiers, symbol)) {
        const existingItems = specifiers
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
        const isMultiline = specifiers.includes("\n");
        const allItems = [...existingItems, symbol];
        const updatedBody = isMultiline
          ? `\n  ${allItems.join(",\n  ")},\n`
          : ` ${allItems.join(", ")} `;
        next = next.replace(
          valueImportRegex,
          `import {${updatedBody}} from "@pi-desktop/shared";`,
        );
      }
    } else {
      missing.push(symbol);
    }
  }

  if (missing.length > 0) {
    const uniqueMissing = [...new Set(missing)];
    const importLine = `import { ${uniqueMissing.join(", ")} } from "@pi-desktop/shared";\n`;
    const firstImport = next.match(/^import\s/m);
    if (firstImport && firstImport.index !== undefined) {
      next =
        next.slice(0, firstImport.index) +
        importLine +
        next.slice(firstImport.index);
    } else {
      next = importLine + next;
    }
  }

  return eol === "\r\n" ? next.replace(/\n/g, "\r\n") : next;
}

function rollbackBackups(backups) {
  for (const [fullPath, snapshot] of backups.entries()) {
    try {
      if (snapshot.existed && snapshot.bytes !== null) {
        mkdirSync(dirname(fullPath), { recursive: true });
        writeFileSync(fullPath, snapshot.bytes);
      } else if (!snapshot.existed && existsSync(fullPath)) {
        rmSync(fullPath, { force: true });
      }
    } catch {
      // Best-effort rollback on catastrophic I/O error
    }
  }
}

/**
 * Apply one text transform. `rule.optional` skips a missing file instead of failing.
 */
function applyTextRule(targetRoot, rule, file, options, recordBackup) {
  const { dryRun = false } = options;
  const fullPath = join(targetRoot, file);
  if (!existsSync(fullPath)) {
    if (rule.optional) {
      return {
        id: rule.id,
        file,
        status: "skipped-missing",
        changed: false,
      };
    }
    throw new Error(
      `[Rule ${rule.id}] Required upstream file not found: ${file}`,
    );
  }

  const originalRaw = readFileSync(fullPath, "utf8");
  const hadCrlf = originalRaw.includes("\r\n");
  const originalLf = hadCrlf ? originalRaw.replace(/\r\n/g, "\n") : originalRaw;

  const transformed = rule.transform(originalLf, { targetRoot, options, file });
  if (typeof transformed !== "string") {
    throw new Error(`[Rule ${rule.id}] transform() must return a string for ${file}`);
  }

  const transformedLf = transformed.replace(/\r\n/g, "\n");
  if (rule.verifyAfter && !rule.verifyAfter(transformedLf, file)) {
    throw new Error(
      `[Rule ${rule.id}] Post-transform semantic anchor check failed on ${file}. Upstream code structure may have shifted.`,
    );
  }

  const changed = transformedLf !== originalLf;
  if (changed && !dryRun) {
    const outputText = hadCrlf ? transformedLf.replace(/\n/g, "\r\n") : transformedLf;
    recordBackup(fullPath);
    mkdirSync(dirname(fullPath), { recursive: true });
    writeFileSync(fullPath, outputText, "utf8");
  }

  return {
    id: rule.id,
    file,
    status: changed ? "patched" : "already-aligned",
    changed,
  };
}

/**
 * Execute an ordered list of idempotent semantic patch rules against `targetRoot`
 * with full transactional rollback if any rule fails.
 */
export async function runPatchEngine(targetRoot, rules, options = {}) {
  const { dryRun = false } = options;
  const results = [];
  const backups = new Map();

  const recordBackup = (fullPath) => {
    if (dryRun || backups.has(fullPath)) return;
    if (existsSync(fullPath)) {
      backups.set(fullPath, { existed: true, bytes: readFileSync(fullPath) });
    } else {
      backups.set(fullPath, { existed: false, bytes: null });
    }
  };

  try {
    for (const rule of rules) {
      if (Array.isArray(rule.overlays)) {
        let anyChanged = false;
        const touched = [];
        for (const item of rule.overlays) {
          const content = readFileSync(item.source, "utf8").replace(/\r\n/g, "\n");
          const dest = join(targetRoot, item.target);
          const current = existsSync(dest)
            ? readFileSync(dest, "utf8").replace(/\r\n/g, "\n")
            : null;
          const rawCurrent = existsSync(dest) ? readFileSync(dest, "utf8") : null;
          if (current !== content || rawCurrent !== content) {
            anyChanged = true;
            if (!dryRun) {
              recordBackup(dest);
              mkdirSync(dirname(dest), { recursive: true });
              writeFileSync(dest, content, "utf8");
            }
          }
          touched.push(item.target);
        }
        results.push({
          id: rule.id,
          description: rule.description,
          file: touched.join(", "),
          status: anyChanged ? "patched" : "already-aligned",
          changed: anyChanged,
        });
        continue;
      }

      if (typeof rule.customRun === "function") {
        const customOutcome = await rule.customRun(targetRoot, {
          dryRun,
          recordBackup,
          ...options,
        });
        results.push({
          id: rule.id,
          description: rule.description,
          ...customOutcome,
        });
        continue;
      }

      const files = Array.isArray(rule.files) ? rule.files : [rule.file];
      const fileResults = files.map((file) =>
        applyTextRule(targetRoot, rule, file, options, recordBackup),
      );
      if (files.length === 1) {
        results.push(fileResults[0]);
      } else {
        const changed = fileResults.some((result) => result.changed);
        const missing = fileResults.every((result) => result.status === "skipped-missing");
        results.push({
          id: rule.id,
          description: rule.description,
          file: fileResults.map((result) => result.file).join(", "),
          status: missing ? "skipped-missing" : changed ? "patched" : "already-aligned",
          changed,
        });
      }
    }
  } catch (error) {
    if (!dryRun && backups.size > 0) {
      rollbackBackups(backups);
    }
    throw error;
  }

  return results;
}
