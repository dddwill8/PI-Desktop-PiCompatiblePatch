import { isolationCoreRules } from "./01-isolation-core.mjs";
import { agentRuntimeRules } from "./02-agent-runtime.mjs";
import { desktopAndUiRules } from "./03-desktop-and-ui.mjs";
import { rustHostCoreRules } from "./04-rust-host-core.mjs";
import { piSdkPatchRules } from "./05-pi-sdk-patch.mjs";
import { upstreamTestRules } from "./06-upstream-tests.mjs";

export const ALL_PATCH_RULES = [
  ...isolationCoreRules,
  ...agentRuntimeRules,
  ...desktopAndUiRules,
  ...rustHostCoreRules,
  ...piSdkPatchRules,
  ...upstreamTestRules,
];
