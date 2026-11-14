import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

/**
 * Helper to ensure a named symbol is imported from `@pi-desktop/shared` in a TS/JS module.
 * Works whether `@pi-desktop/shared` is already imported (single-line or multi-line,
 * value or `import type`) or not yet imported at all.
 */
export function ensureSharedImports(source, symbols) {
  let next = source;
  const missing = [];

  for (const symbol of symbols) {
    const valueImportRegex =
      /import\s*\{([^}]*)\}\s*from\s*["']@pi-desktop\/shared["'];?/;
    const match = next.match(valueImportRegex);
    if (match) {
      const specifiers = match[1];
      const alreadyPresent = new RegExp(`\\b${symbol}\\b`).test(specifiers);
      if (!alreadyPresent) {
        const trimmed = specifiers.trim();
        const isMultiline = specifiers.includes("\n");
        const updatedBody = isMultiline
          ? `\n  ${symbol},\n  ${trimmed.replace(/,\s*$/, "")},\n`
          : ` ${trimmed ? `${trimmed}, ` : ""}${symbol} `;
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
    const importLine = `import { ${missing.join(", ")} } from "@pi-desktop/shared";\n`;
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

  return next;
}

/**
 * Execute an ordered list of idempotent semantic patch rules against `targetRoot`.
 */
export async function runPatchEngine(targetRoot, rules, options = {}) {
  const { dryRun = false } = options;
  const results = [];

  for (const rule of rules) {
    if (typeof rule.customRun === "function") {
      const customOutcome = await rule.customRun(targetRoot, { dryRun, ...options });
      results.push({
        id: rule.id,
        description: rule.description,
        ...customOutcome,
      });
      continue;
    }

    const fullPath = join(targetRoot, rule.file);
    if (!existsSync(fullPath)) {
      if (rule.optional) {
        results.push({
          id: rule.id,
          file: rule.file,
          status: "skipped-missing",
          changed: false,
        });
        continue;
      }
      throw new Error(
        `[Rule ${rule.id}] Required upstream file not found: ${rule.file}`,
      );
    }

    const original = readFileSync(fullPath, "utf8");
    const transformed = rule.transform(original, { targetRoot, options });

    if (typeof transformed !== "string") {
      throw new Error(`[Rule ${rule.id}] transform() must return a string for ${rule.file}`);
    }

    if (rule.verifyAfter && !rule.verifyAfter(transformed)) {
      throw new Error(
        `[Rule ${rule.id}] Post-transform semantic anchor check failed on ${rule.file}. Upstream code structure may have shifted.`,
      );
    }

    const changed = transformed !== original;
    if (changed && !dryRun) {
      mkdirSync(dirname(fullPath), { recursive: true });
      writeFileSync(fullPath, transformed, "utf8");
    }

    results.push({
      id: rule.id,
      file: rule.file,
      status: changed ? "patched" : "already-aligned",
      changed,
    });
  }

  return results;
}
