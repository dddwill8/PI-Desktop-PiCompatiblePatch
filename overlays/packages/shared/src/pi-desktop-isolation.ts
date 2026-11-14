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
  if (/^[A-Za-z]:\\/.test(base) || (base.includes("\\") && !base.includes("/"))) {
    return "\\";
  }
  return "/";
}

export function joinDesktopPath(base: string, ...segments: string[]): string {
  const sep = detectSeparator(base);
  let result = base.replace(/[\\/]+$/, "");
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
 * Pin all process-level directory variables to PI-Desktop's own data root so
 * child processes (`host-core`, `agent-sidecar`, and bundled `@earendil-works/pi-*`)
 * never fall back to `~/.pi` or `~/.agents` — even if the host shell sets
 * `PI_CODING_AGENT_DIR` for Pi CLI.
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
  target.PI_DESKTOP_DATA_DIR = dataDir;
  const agentDir = target.PI_DESKTOP_AGENT_DIR?.trim() || joinDesktopPath(dataDir, "agent");
  const agentsDir = target.PI_DESKTOP_AGENTS_DIR?.trim() || joinDesktopPath(dataDir, "agents");
  const modesDir = target.PI_DESKTOP_MODES_DIR?.trim() || joinDesktopPath(dataDir, "modes");
  target.PI_CODING_AGENT_DIR = agentDir;
  target.PI_DESKTOP_AGENTS_DIR = agentsDir;
  target.PI_DESKTOP_MODES_DIR = modesDir;
  return { dataDir, agentDir, agentsDir, modesDir };
}
