/**
 * PI-Desktop <-> Pi CLI complete path isolation hub.
 *
 * Kept free of `node:*` imports so `@pi-desktop/shared` compiles cleanly in
 * browser/renderer bundles as well as Electron main, agent-runtime, and pi-host.
 */

export type DesktopIsolationEnv = Record<string, string | undefined>;

export const PI_DESKTOP_CONFIG_DIR_NAME = ".pi-desktop";
export const PI_DESKTOP_GLOBAL_INSTRUCTION_SOURCE = "~/.pi-desktop/agent/AGENTS.md";
export const PI_DESKTOP_GLOBAL_SKILLS_DISPLAY_PATH = "~/.pi-desktop/agents/skills";
export const PI_DESKTOP_GLOBAL_MCP_DISPLAY_PATH = "~/.pi-desktop/agents/servers";
export const PI_DESKTOP_GLOBAL_SUBAGENTS_DISPLAY_PATH = "~/.pi-desktop/agents/subagents";
export const PI_DESKTOP_PROJECT_AGENTS_REL_PATH = ".pi-desktop/agents";

function runtimeEnv(): DesktopIsolationEnv {
  const proc = (globalThis as { process?: { env?: DesktopIsolationEnv } }).process;
  return proc?.env ?? {};
}

function detectSeparator(base: string): "/" | "\\" {
  return base.includes("\\") ? "\\" : "/";
}

export function joinDesktopPath(base: string, ...segments: string[]): string {
  const sep = detectSeparator(base);
  let result = base
    .replace(/[\\/]+/g, sep)
    .replace(/[\\/]+$/, "");
  for (const raw of segments) {
    if (!raw) continue;
    const normalized = raw
      .replace(/^[\\/]+/, "")
      .replace(/[\\/]+$/, "")
      .replace(/[\\/]+/g, sep);
    if (!normalized) continue;
    result = result ? `${result}${sep}${normalized}` : normalized;
  }
  return result || base;
}

export function resolveDesktopDataDir(
  homeDir: string,
  env: DesktopIsolationEnv = runtimeEnv(),
): string {
  const configured = env.PI_DESKTOP_DATA_DIR?.trim();
  if (configured) return configured;
  return joinDesktopPath(homeDir, PI_DESKTOP_CONFIG_DIR_NAME);
}

export function resolveDesktopAgentDir(
  homeDir: string,
  env: DesktopIsolationEnv = runtimeEnv(),
): string {
  const explicitDesktop = env.PI_DESKTOP_AGENT_DIR?.trim();
  if (explicitDesktop) return explicitDesktop;
  return joinDesktopPath(resolveDesktopDataDir(homeDir, env), "agent");
}

export function resolveDesktopModesDir(
  homeDir: string,
  env: DesktopIsolationEnv = runtimeEnv(),
): string {
  const configured = env.PI_DESKTOP_MODES_DIR?.trim();
  if (configured) return configured;
  return joinDesktopPath(resolveDesktopDataDir(homeDir, env), "modes");
}

export function resolveDesktopAgentsCapabilityDir(
  homeDir: string,
  env: DesktopIsolationEnv = runtimeEnv(),
): string {
  const configured = env.PI_DESKTOP_AGENTS_DIR?.trim();
  if (configured) return configured;
  return joinDesktopPath(resolveDesktopDataDir(homeDir, env), "agents");
}

export function resolveDesktopGlobalInstructionPath(
  homeDir: string,
  env: DesktopIsolationEnv = runtimeEnv(),
): string {
  return joinDesktopPath(resolveDesktopAgentDir(homeDir, env), "AGENTS.md");
}

export function resolveDesktopWorkspaceConfigDir(workspaceRoot: string): string {
  return joinDesktopPath(workspaceRoot, PI_DESKTOP_CONFIG_DIR_NAME);
}

export function resolveDesktopProjectAgentsDir(projectRoot: string): string {
  return joinDesktopPath(projectRoot, PI_DESKTOP_CONFIG_DIR_NAME, "agents");
}

/**
 * Compute isolated child-process environment overrides from `dataDir`.
 * Honors explicit `PI_DESKTOP_*` overrides while always pinning `PI_CODING_AGENT_DIR`
 * to PI-Desktop's own agent directory so Pi CLI's shell env can never leak in.
 */
export function buildDesktopIsolationEnv(
  dataDir: string,
  overrideEnv?: DesktopIsolationEnv,
): Record<string, string> {
  const merged: DesktopIsolationEnv = { ...runtimeEnv(), ...(overrideEnv ?? {}) };
  const agentDir = merged.PI_DESKTOP_AGENT_DIR?.trim() || joinDesktopPath(dataDir, "agent");
  const agentsDir = merged.PI_DESKTOP_AGENTS_DIR?.trim() || joinDesktopPath(dataDir, "agents");
  const modesDir = merged.PI_DESKTOP_MODES_DIR?.trim() || joinDesktopPath(dataDir, "modes");
  return {
    PI_DESKTOP_DATA_DIR: dataDir,
    PI_DESKTOP_AGENT_DIR: agentDir,
    PI_CODING_AGENT_DIR: agentDir,
    PI_DESKTOP_AGENTS_DIR: agentsDir,
    PI_DESKTOP_MODES_DIR: modesDir,
  };
}

/**
 * Pin all process-level directory variables in-place to PI-Desktop's own data root.
 */
export function applyDesktopIsolationEnv(
  dataDir: string,
  env?: DesktopIsolationEnv,
): {
  dataDir: string;
  agentDir: string;
  agentsDir: string;
  modesDir: string;
} {
  const target = env ?? runtimeEnv();
  const isolated = buildDesktopIsolationEnv(dataDir, target);
  Object.assign(target, isolated);
  return {
    dataDir: isolated.PI_DESKTOP_DATA_DIR,
    agentDir: isolated.PI_DESKTOP_AGENT_DIR,
    agentsDir: isolated.PI_DESKTOP_AGENTS_DIR,
    modesDir: isolated.PI_DESKTOP_MODES_DIR,
  };
}
