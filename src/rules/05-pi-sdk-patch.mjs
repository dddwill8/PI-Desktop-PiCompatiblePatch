import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const SDK_SENTINEL = '+export const CONFIG_DIR_NAME = ".pi-desktop";';

const SDK_150_ISOLATION_HUNKS = `diff --git a/dist/config.js b/dist/config.js
index 8566260a1..ebc9d9bfd 100644
--- a/dist/config.js
+++ b/dist/config.js
@@ -489,7 +489,7 @@ const piConfigName = pkg.piConfig?.name;
 export const PACKAGE_NAME = pkg.name || "@earendil-works/pi-coding-agent";
 export const APP_NAME = piConfigName || "pi";
 export const APP_TITLE = piConfigName ? APP_NAME : "π";
-export const CONFIG_DIR_NAME = pkg.piConfig?.configDir || ".pi";
+export const CONFIG_DIR_NAME = ".pi-desktop";
 export const VERSION = pkg.version || "0.0.0";
 // e.g., PI_CODING_AGENT_DIR or TAU_CODING_AGENT_DIR
 export const ENV_AGENT_DIR = \`\${APP_NAME.toUpperCase()}_CODING_AGENT_DIR\`;
@@ -508,7 +508,7 @@ export function getShareViewerUrl(gistId) {
 // =============================================================================
 /** Get the agent config directory (e.g., ~/.pi/agent/) */
 export function getAgentDir() {
-    const envDir = process.env[ENV_AGENT_DIR];
+    const envDir = process.env.PI_DESKTOP_AGENT_DIR || process.env[ENV_AGENT_DIR];
     if (envDir) {
         return expandTildePath(envDir);
     }
diff --git a/dist/core/package-manager.js b/dist/core/package-manager.js
index 2d4f4ea7c..03e69368c 100644
--- a/dist/core/package-manager.js
+++ b/dist/core/package-manager.js
@@ -294,7 +294,7 @@ function collectAncestorAgentsSkillDirs(startDir) {
     const gitRepoRoot = findGitRepoRoot(resolvedStartDir);
     let dir = resolvedStartDir;
     while (true) {
-        skillDirs.push(join(dir, ".agents", "skills"));
+        skillDirs.push(join(dir, ".pi-desktop", "agents", "skills"));
         if (gitRepoRoot && dir === gitRepoRoot) {
             break;
         }
@@ -2134,7 +2134,7 @@ export class DefaultPackageManager {
             prompts: join(projectBaseDir, "prompts"),
             themes: join(projectBaseDir, "themes"),
         };
-        const userAgentsSkillsDir = join(getHomeDir(), ".agents", "skills");
+        const userAgentsSkillsDir = process.env.PI_DESKTOP_AGENTS_DIR ? join(process.env.PI_DESKTOP_AGENTS_DIR, "skills") : join(getHomeDir(), ".pi-desktop", "agents", "skills");
         const projectTrusted = this.settingsManager.isProjectTrusted();
         const projectAgentsSkillDirs = projectTrusted
             ? collectAncestorAgentsSkillDirs(this.cwd).filter((dir) => !pathsEqual(dir, userAgentsSkillsDir))
diff --git a/dist/core/trust-manager.js b/dist/core/trust-manager.js
index 3aef414c4..6d1c91698 100644
--- a/dist/core/trust-manager.js
+++ b/dist/core/trust-manager.js
@@ -156,14 +156,14 @@ function withTrustFileLock(path, fn) {
  */
 export function hasTrustRequiringProjectResources(cwd) {
     const homeDir = canonicalizePath(resolvePath(process.env.HOME || homedir()));
-    const userAgentsSkillsDir = join(homeDir, ".agents", "skills");
+    const userAgentsSkillsDir = process.env.PI_DESKTOP_AGENTS_DIR ? join(canonicalizePath(resolvePath(process.env.PI_DESKTOP_AGENTS_DIR)), "skills") : join(homeDir, ".pi-desktop", "agents", "skills");
     let currentDir = canonicalizePath(resolvePath(cwd));
     const configDir = join(currentDir, CONFIG_DIR_NAME);
     if (TRUST_REQUIRING_PROJECT_CONFIG_RESOURCES.some((entry) => existsSync(join(configDir, entry)))) {
         return true;
     }
     while (true) {
-        const agentsSkillsDir = join(currentDir, ".agents", "skills");
+        const agentsSkillsDir = join(currentDir, ".pi-desktop", "agents", "skills");
         if (!pathsEqual(agentsSkillsDir, userAgentsSkillsDir) && existsSync(agentsSkillsDir)) {
             return true;
         }
diff --git a/package.json b/package.json
index 705be3d3d..04cb10491 100644
--- a/package.json
+++ b/package.json
@@ -4,7 +4,7 @@
 \t"description": "Coding agent CLI with read, bash, edit, write tools and session management",
 \t"type": "module",
 \t"piConfig": {
-\t\t"configDir": ".pi"
+\t\t"configDir": ".pi-desktop"
 \t},
 \t"bin": {
 \t\t"pi": "dist/bundle/cli.js"
`;

function sha256Hex(bufferOrString) {
  return createHash("sha256").update(bufferOrString).digest("hex");
}

function replaceRequired(source, regex, replacement, label) {
  if (!regex.test(source)) {
    throw new Error(`[SDK patch] Failed to locate semantic anchor for ${label}`);
  }
  return source.replace(regex, replacement);
}

function applySemanticTransformsToUnpackedSdk(sdkRoot) {
  const pkgFile = join(sdkRoot, "package.json");
  if (!existsSync(pkgFile)) {
    throw new Error(`[SDK patch] Missing package.json in unpacked SDK: ${sdkRoot}`);
  }
  const pkgBefore = readFileSync(pkgFile, "utf8");
  const pkgAfter = pkgBefore.includes('".pi-desktop"')
    ? pkgBefore
    : replaceRequired(pkgBefore, /"configDir"\s*:\s*"\.pi"/, '"configDir": ".pi-desktop"', "package.json configDir");
  writeFileSync(pkgFile, pkgAfter, "utf8");

  const cfgFile = join(sdkRoot, "dist/config.js");
  if (!existsSync(cfgFile)) {
    throw new Error(`[SDK patch] Missing dist/config.js in unpacked SDK: ${sdkRoot}`);
  }
  let cfg = readFileSync(cfgFile, "utf8");
  cfg = replaceRequired(
    cfg,
    /export\s+const\s+CONFIG_DIR_NAME\s*=\s*[^;]+;/,
    'export const CONFIG_DIR_NAME = ".pi-desktop";',
    "dist/config.js CONFIG_DIR_NAME",
  );
  if (!cfg.includes("process.env.PI_DESKTOP_AGENT_DIR")) {
    cfg = replaceRequired(
      cfg,
      /const\s+envDir\s*=\s*process\.env\[ENV_AGENT_DIR\];/,
      "const envDir = process.env.PI_DESKTOP_AGENT_DIR || process.env[ENV_AGENT_DIR];",
      "dist/config.js getAgentDir()",
    );
  }
  writeFileSync(cfgFile, cfg, "utf8");

  const pmFile = join(sdkRoot, "dist/core/package-manager.js");
  if (!existsSync(pmFile)) {
    throw new Error(`[SDK patch] Missing dist/core/package-manager.js in unpacked SDK: ${sdkRoot}`);
  }
  let pm = readFileSync(pmFile, "utf8");
  if (!pm.includes('join(dir, ".pi-desktop", "agents", "skills")')) {
    pm = replaceRequired(
      pm,
      /skillDirs\.push\(\s*join\(\s*dir\s*,\s*["']\.agents["']\s*,\s*["']skills["']\s*\)\s*\);/g,
      'skillDirs.push(join(dir, ".pi-desktop", "agents", "skills"));',
      "dist/core/package-manager.js ancestor skills",
    );
  }
  if (!pm.includes("PI_DESKTOP_AGENTS_DIR")) {
    pm = replaceRequired(
      pm,
      /const\s+userAgentsSkillsDir\s*=\s*join\(\s*getHomeDir\(\)\s*,\s*["']\.agents["']\s*,\s*["']skills["']\s*\);/g,
      'const userAgentsSkillsDir = process.env.PI_DESKTOP_AGENTS_DIR ? join(process.env.PI_DESKTOP_AGENTS_DIR, "skills") : join(getHomeDir(), ".pi-desktop", "agents", "skills");',
      "dist/core/package-manager.js userAgentsSkillsDir",
    );
  }
  writeFileSync(pmFile, pm, "utf8");

  const tmFile = join(sdkRoot, "dist/core/trust-manager.js");
  if (!existsSync(tmFile)) {
    throw new Error(`[SDK patch] Missing dist/core/trust-manager.js in unpacked SDK: ${sdkRoot}`);
  }
  let tm = readFileSync(tmFile, "utf8");
  if (!tm.includes("PI_DESKTOP_AGENTS_DIR")) {
    tm = replaceRequired(
      tm,
      /const\s+userAgentsSkillsDir\s*=\s*join\(\s*homeDir\s*,\s*["']\.agents["']\s*,\s*["']skills["']\s*\);/g,
      'const userAgentsSkillsDir = process.env.PI_DESKTOP_AGENTS_DIR ? join(canonicalizePath(resolvePath(process.env.PI_DESKTOP_AGENTS_DIR)), "skills") : join(homeDir, ".pi-desktop", "agents", "skills");',
      "dist/core/trust-manager.js userAgentsSkillsDir",
    );
  }
  if (!tm.includes('join(currentDir, ".pi-desktop", "agents", "skills")')) {
    tm = replaceRequired(
      tm,
      /const\s+agentsSkillsDir\s*=\s*join\(\s*currentDir\s*,\s*["']\.agents["']\s*,\s*["']skills["']\s*\);/g,
      'const agentsSkillsDir = join(currentDir, ".pi-desktop", "agents", "skills");',
      "dist/core/trust-manager.js agentsSkillsDir",
    );
  }
  writeFileSync(tmFile, tm, "utf8");
}

function stripYamlCommentAndQuotes(raw) {
  return raw
    .replace(/\s+#.*$/, "")
    .trim()
    .replace(/^['"]|['"]$/g, "");
}

export const piSdkPatchRules = [
  {
    id: "05.pi-coding-agent-sdk-patch",
    description:
      "Isolate @earendil-works/pi-coding-agent CONFIG_DIR_NAME (.pi -> .pi-desktop) and .agents skill scanning, updating pnpm-lock.yaml patch_hash",
    customRun(targetRoot, { dryRun, regenerateSdkPatch = false, recordBackup }) {
      const wsYamlPath = join(targetRoot, "pnpm-workspace.yaml");
      if (!existsSync(wsYamlPath)) {
        return {
          file: "pnpm-workspace.yaml",
          status: "skipped-missing",
          changed: false,
        };
      }

      const wsText = readFileSync(wsYamlPath, "utf8");
      const match = wsText.match(
        /['"]?(@(?:earendil-works|mariozechner)\/pi-coding-agent)@([^'":\s]+)['"]?\s*:\s*([^\r\n]+)/,
      );
      if (!match) {
        return {
          file: "pnpm-workspace.yaml",
          status: "skipped-no-pi-coding-agent",
          changed: false,
        };
      }

      const [, pkgName, version, patchRelPathRaw] = match;
      const patchRelPath = stripYamlCommentAndQuotes(patchRelPathRaw);
      const patchFullPath = join(targetRoot, patchRelPath);
      if (!existsSync(patchFullPath)) {
        throw new Error(`Mapped SDK patch file missing: ${patchRelPath}`);
      }

      const lockPath = join(targetRoot, "pnpm-lock.yaml");
      const hasLockfile = existsSync(lockPath);

      const currentPatchRawBuf = readFileSync(patchFullPath);
      const currentPatchLf = currentPatchRawBuf.toString("utf8").replace(/\r\n/g, "\n");
      const currentPatchLfBuf = Buffer.from(currentPatchLf, "utf8");
      const currentHashLf = sha256Hex(currentPatchLfBuf);
      const currentHashRaw = sha256Hex(currentPatchRawBuf);

      if (!regenerateSdkPatch && currentPatchLf.includes(SDK_SENTINEL)) {
        if (hasLockfile) {
          const lockText = readFileSync(lockPath, "utf8");
          if (!lockText.includes(currentHashLf)) {
            throw new Error(
              `[Rule 05.pi-coding-agent-sdk-patch] ${patchRelPath} already contains .pi-desktop hunks, but pnpm-lock.yaml does not contain its SHA-256 patch_hash (${currentHashLf}). Pass --regenerate-sdk-patch or restore clean upstream files.`,
            );
          }
          if (currentHashRaw !== currentHashLf && !dryRun) {
            recordBackup?.(patchFullPath);
            writeFileSync(patchFullPath, currentPatchLfBuf);
            return {
              file: `${patchRelPath}, pnpm-lock.yaml`,
              status: "patched",
              changed: true,
            };
          }
        }
        return {
          file: `${patchRelPath}, pnpm-lock.yaml`,
          status: "already-aligned",
          changed: false,
        };
      }

      if (dryRun) {
        return {
          file: `${patchRelPath}, pnpm-lock.yaml`,
          status: "patched",
          changed: true,
        };
      }

      if (version === "1.5.0" && !regenerateSdkPatch) {
        const separator = currentPatchLf.endsWith("\n") ? "" : "\n";
        const nextPatchLf = `${currentPatchLf}${separator}${SDK_150_ISOLATION_HUNKS}`;
        const nextPatchBuf = Buffer.from(nextPatchLf, "utf8");
        const newHash = sha256Hex(nextPatchBuf);

        if (hasLockfile) {
          const lockText = readFileSync(lockPath, "utf8");
          const matchedOldHash = lockText.includes(currentHashLf)
            ? currentHashLf
            : lockText.includes(currentHashRaw)
              ? currentHashRaw
              : null;
          if (!matchedOldHash && !lockText.includes(newHash)) {
            throw new Error(
              `[Rule 05.pi-coding-agent-sdk-patch] Could not find expected patch_hash (${currentHashLf}) in pnpm-lock.yaml.`,
            );
          }
          if (matchedOldHash) {
            recordBackup?.(lockPath);
            writeFileSync(lockPath, lockText.replaceAll(matchedOldHash, newHash), "utf8");
          }
        }

        recordBackup?.(patchFullPath);
        writeFileSync(patchFullPath, nextPatchBuf);

        return {
          file: `${patchRelPath}, pnpm-lock.yaml`,
          status: "patched",
          changed: true,
        };
      }

      // Dynamic version-agnostic path for future SDK versions via `pnpm patch` + `pnpm patch-commit`
      recordBackup?.(patchFullPath);
      recordBackup?.(wsYamlPath);
      if (hasLockfile) recordBackup?.(lockPath);

      const parentTmp = mkdtempSync(join(tmpdir(), "pi-sdk-patch-"));
      const editDir = join(parentTmp, "edit");
      try {
        try {
          execFileSync(
            "pnpm",
            ["patch", `${pkgName}@${version}`, "--edit-dir", editDir],
            { cwd: targetRoot, stdio: "pipe" },
          );
          applySemanticTransformsToUnpackedSdk(editDir);
          execFileSync("pnpm", ["patch-commit", editDir], {
            cwd: targetRoot,
            stdio: "pipe",
          });
        } catch (err) {
          const stderr = err?.stderr ? String(err.stderr).trim() : "";
          throw new Error(
            `[Rule 05.pi-coding-agent-sdk-patch] Dynamic pnpm patch failed: ${err.message}${stderr ? `\n${stderr}` : ""}`,
          );
        }

        const updatedPatch = readFileSync(patchFullPath, "utf8");
        if (!updatedPatch.includes(SDK_SENTINEL)) {
          throw new Error(
            `[Rule 05.pi-coding-agent-sdk-patch] Dynamic pnpm patch-commit did not produce ${SDK_SENTINEL} in ${patchRelPath}.`,
          );
        }
      } finally {
        rmSync(parentTmp, { recursive: true, force: true });
      }

      return {
        file: `${patchRelPath}, pnpm-lock.yaml`,
        status: "patched",
        changed: true,
      };
    },
  },
];
