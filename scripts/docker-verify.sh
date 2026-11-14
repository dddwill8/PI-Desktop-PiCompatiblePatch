#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

UPSTREAM_REPO="${UPSTREAM_REPO:-https://github.com/vastsa/PI-Desktop.git}"
UPSTREAM_REF="${UPSTREAM_REF:-main}"
UPSTREAM_REF_EXPLICIT=0
SEED_REPO=""
EXPORT_ONLY=0

while [[ $# -gt 0 ]]; do
  case "$1" in
    --seed-repo)
      SEED_REPO="$2"
      shift 2
      ;;
    --upstream-ref)
      UPSTREAM_REF="$2"
      UPSTREAM_REF_EXPLICIT=1
      shift 2
      ;;
    --export-only)
      EXPORT_ONLY=1
      shift
      ;;
    *)
      echo "Unknown option: $1" >&2
      exit 1
      ;;
  esac
done

mkdir -p "${REPO_ROOT}/dist"

DOCKER_IMAGE="pi-desktop-isolation-verifier:local"
echo "[docker-verify] Building/checking container image (${DOCKER_IMAGE})..."
docker build -t "${DOCKER_IMAGE}" -f "${REPO_ROOT}/docker/Dockerfile" "${REPO_ROOT}"

DOCKER_ARGS=(
  --rm
  -e UPSTREAM_REPO="${UPSTREAM_REPO}"
  -e UPSTREAM_REF="${UPSTREAM_REF}"
  -e UPSTREAM_REF_EXPLICIT="${UPSTREAM_REF_EXPLICIT}"
  -e EXPORT_ONLY="${EXPORT_ONLY}"
  -e HOST_UID="$(id -u)"
  -e HOST_GID="$(id -g)"
  -e COREPACK_ENABLE_DOWNLOAD_PROMPT="0"
  -e ELECTRON_SKIP_BINARY_DOWNLOAD="1"
  -e CARGO_TARGET_DIR="/cache/cargo-target"
  -v "${REPO_ROOT}:/patcher:ro"
  -v "${REPO_ROOT}/dist:/out"
  -v pi_patch_pnpm_store:/cache/pnpm-store
  -v pi_patch_cargo_registry:/usr/local/cargo/registry
  -v pi_patch_cargo_git:/usr/local/cargo/git
  -v pi_patch_cargo_target:/cache/cargo-target
)

if [[ -n "${SEED_REPO}" ]]; then
  DOCKER_ARGS+=(-v "${SEED_REPO}:/seed-upstream:ro")
fi

docker run "${DOCKER_ARGS[@]}" "${DOCKER_IMAGE}" bash -ec '
  set -euo pipefail
  echo "==> [1/6] Running patcher self-tests inside container..."
  node --test /patcher/test/patcher.test.mjs

  echo "==> [2/6] Preparing clean upstream PI-Desktop source in container..."
  rm -rf /work/PI-Desktop
  if [[ -d /seed-upstream/.git ]]; then
    git clone --quiet /seed-upstream /work/PI-Desktop
    if [[ "${UPSTREAM_REF_EXPLICIT}" == "1" ]]; then
      git -C /work/PI-Desktop checkout --quiet "${UPSTREAM_REF}"
    fi
  else
    git clone --depth 1 --branch "${UPSTREAM_REF}" "${UPSTREAM_REPO}" /work/PI-Desktop
  fi

  echo "==> [3/6] Applying isolation patch + verifying idempotency + exporting unified patch..."
  node /patcher/bin/pi-desktop-patch.mjs check --target /work/PI-Desktop
  node /patcher/bin/pi-desktop-patch.mjs apply --target /work/PI-Desktop
  SECOND_OUT="$(node /patcher/bin/pi-desktop-patch.mjs apply --target /work/PI-Desktop)"
  echo "${SECOND_OUT}"
  echo "${SECOND_OUT}" | grep -q "(0/"
  node /patcher/bin/pi-desktop-patch.mjs verify --target /work/PI-Desktop
  node /patcher/bin/pi-desktop-patch.mjs export-patch --target /work/PI-Desktop --out /out/pi-desktop-isolation.patch
  chown "${HOST_UID}:${HOST_GID}" /out/pi-desktop-isolation.patch 2>/dev/null || true

  # Verify exported standalone unified patch applies cleanly onto a pristine upstream checkout
  rm -rf /work/PI-Desktop-patch-check
  git -C /work/PI-Desktop worktree add --quiet --detach /work/PI-Desktop-patch-check HEAD
  git -C /work/PI-Desktop-patch-check apply --check /out/pi-desktop-isolation.patch
  git -C /work/PI-Desktop worktree remove --force /work/PI-Desktop-patch-check

  if [[ "${EXPORT_ONLY}" == "1" ]]; then
    echo "==> Export-only mode complete: dist/pi-desktop-isolation.patch"
    exit 0
  fi

  echo "==> [4/6] Installing workspace dependencies & validating Pi SDK patch_hash gates..."
  cd /work/PI-Desktop
  corepack prepare "$(node -p "require(\"./package.json\").packageManager.split(\"+\")[0]")" --activate
  pnpm config set store-dir /cache/pnpm-store
  pnpm install --frozen-lockfile --ignore-scripts
  pnpm check:pi-dependencies
  pnpm check:pi-patches

  echo "==> [5/6] Building JS/TS packages, typechecking, and running isolation-related unit tests..."
  pnpm --filter "!@pi-desktop/docs" -r --if-present build
  pnpm --filter @pi-desktop/shared typecheck
  pnpm --filter @pi-desktop/agent-runtime typecheck
  pnpm --filter @pi-desktop/host-runtime typecheck
  pnpm --filter @pi-desktop/desktop typecheck

  pnpm --filter @pi-desktop/shared test \
    src/mode-definition.test.ts \
    src/model-config-import.test.ts \
    src/protocol.test.ts
  pnpm --filter @pi-desktop/agent-runtime test \
    src/project-instructions.test.ts \
    src/custom-system-prompt.test.ts \
    src/prompt-templates.test.ts \
    src/extensions/discovery.test.ts \
    src/subagent-definitions.test.ts \
    src/mode-definitions.test.ts \
    src/mode-prompts.test.ts \
    src/modes/stage-brief.test.ts \
    src/native-pi-session.test.ts
  node --test \
    apps/desktop/test/development-profile.test.mjs \
    apps/desktop/test/model-config-import.test.mjs \
    apps/desktop/test/custom-system-prompt-launch.test.mjs \
    apps/desktop/test/extensions-page.test.mjs \
    apps/desktop/test/agent-capability-settings.test.mjs \
    apps/desktop/electron/test/agent-skill-scan.test.mjs

  echo "==> [6/6] Compiling Rust host-core & running isolation unit tests..."
  cargo test -p host-core --locked plans::
  cargo test -p host-core --locked user_skills::
  cargo test -p host-core --locked mcp_servers::
  cargo test -p host-core --locked agent_capabilities::
  cargo test -p host-core --locked config_sync::domains::

  echo "==> ALL CONTAINER VERIFICATION CHECKS PASSED!"
'
