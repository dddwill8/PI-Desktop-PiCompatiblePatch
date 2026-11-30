# PI-Desktop-PiCompatiblePatch

将 **PI-Desktop** 与终端版 **Pi CLI (`pi`)** 彻底物理隔离的**独立语义补丁引擎与验证套件**。

本仓库不保存庞大的 `PI-Desktop` fork 源码，仅维护高内聚的隔离中枢文件、抗上游更新的幂等语义规则、全仓零逃逸守门审计器（`verifier`）以及零宿主机污染的 Docker 验证环境与 GitHub Actions 云端打包流水线。

---

## 核心解决的问题

上游 `vastsa/PI-Desktop` 默认与 `pi` CLI 混用 `~/.pi`、`~/.agents` 与项目内 `.pi` 目录。打入本补丁后，**PI-Desktop 所有全局与项目级配置 100% 收归专属 `.pi-desktop` 体系**，实现 `pi` 与 `pi-desktop` 在同一台机器、同一个代码仓库下完全独立共存，互不读取、互不污染：

| 配置 / 资产类别 | 上游默认路径（耦合 `pi`） | 补丁后路径（专属 `pi-desktop`） |
| --- | --- | --- |
| **全局说明 `AGENTS.md`** | `~/.pi/agent/AGENTS.md` | `~/.pi-desktop/agent/AGENTS.md`（跟随 `dataDir`） |
| **全局系统提示词** | `~/.pi/agent/{SYSTEM,APPEND_SYSTEM}.md` | `~/.pi-desktop/agent/{SYSTEM,APPEND_SYSTEM}.md` |
| **项目级系统提示词** | `<workspace>/.pi/{SYSTEM,APPEND_SYSTEM}.md` | `<workspace>/.pi-desktop/{SYSTEM,APPEND_SYSTEM}.md` |
| **全局 / 项目提示模板** | `~/.pi/agent/prompts/*.md`<br>`<workspace>/.pi/prompts/*.md` | `~/.pi-desktop/agent/prompts/*.md`<br>`<workspace>/.pi-desktop/prompts/*.md` |
| **自定义模式 `modes/`** | `~/.pi/modes/<name>/mode.md` | `~/.pi-desktop/modes/<name>/mode.md` |
| **Plan / Goal / Mode 产物** | `<workspace>/.pi/{plan,goal,goals,runs}/...` | `<workspace>/.pi-desktop/{plan,goal,goals,runs}/...` |
| **Agent 核心配置与原生会话** (`settings.json`, `auth.json`, `models.json`, `models-store.json`, `sessions/`, `extensions/`, `trust.json`, `bin/`, `mcp.json`) | `~/.pi/agent/*` | `~/.pi-desktop/agent/*`（含进程级 `PI_DESKTOP_AGENT_DIR` 与 `PI_CODING_AGENT_DIR` 强制绑定，免疫宿主机 `.zshrc` 环境变量串扰） |
| **项目级扩展与设置** | `<workspace>/.pi/{extensions,settings.json,...}` | `<workspace>/.pi-desktop/{extensions,settings.json,...}` |
| **全局 / 项目 Skills、MCP、Subagents** | `~/.agents/{skills,servers,subagents}`<br>`<workspace>/.agents/{skills,servers}` | `~/.pi-desktop/agents/{skills,servers,subagents}`<br>`<workspace>/.pi-desktop/agents/{skills,servers}` |
| **设置页手动扫描导入器** | `~/.pi/agent/*`、`~/.pi/*`、`~/.agents/skills` | `~/.pi-desktop/agent/*`、`~/.pi-desktop/agents/skills` |

> **注**：开发构建（`PI_DESKTOP_DEV=1` 或未打包运行）与自定义存储卷迁移下，上述后端与运行时路径均自动跟随权威 `dataDir`（如 `~/.pi-desktop-dev/agent/*`）。

---

## 为什么能抗上游更新？

1. **零冲突 Overlay 隔离中枢**：核心路径计算逻辑位于独立新增文件 `overlays/packages/shared/src/pi-desktop-isolation.ts` 与 `overlays/crates/host-core/src/pi_desktop_isolation.rs`，与上游既有文件零命名重叠。
2. **基于语义锚点的幂等变换 + 事务级原子回滚**：`src/rules/*` 基于函数签名和语义表达式做幂等替换，兼容 LF/CRLF；若任一规则因上游重构未能命中锚点，引擎会自动回滚全部已改文件与 Overlay，绝不留下半成品目录。
3. **严谨的上游已实现自动熔断（`detector`）**：仅当官方核心模块已原生具备 `.pi-desktop` 标记且全仓扫描确认 `0` 处 `.pi`/`.agents` 逃逸时才自动跳过，避免因代码微调产生假阳性漏打。
4. **SDK 依赖补丁与 `pnpm-lock.yaml` 自动对齐**：自动向 `@earendil-works/pi-coding-agent` 补丁注入 `CONFIG_DIR_NAME = ".pi-desktop"`、`PI_DESKTOP_AGENT_DIR` 及 `.pi-desktop/agents/skills`，强制归一化 LF 并同步校验/替换 `pnpm-lock.yaml` 中的 SHA-256 `patch_hash`（若上游升级 SDK 版本，支持 `--regenerate-sdk-patch` 调用 `pnpm patch-commit` 动态重生成）。
5. **全仓零逃逸守门审计器（`verifier`）**：支持剥离 TS/JS/Rust 注释（含 Rust `r#"..."#` 原始字符串）及审计 SDK `.patch` 新增行，扫描全仓生产代码，一旦上游新版本新增未隔离路径立即精确定位到 `文件:行号`。

---

## 使用方式

### 方式一：本地 Docker 容器零干扰全链路验证 & 导出补丁（推荐，0 污染宿主机）

无需在本机安装 Node 24、Rust、pnpm 或拉取 `node_modules`，所有克隆、打补丁、依赖校验、TypeScript 编译、前端/Runtime 单测与 Rust `cargo test` 均运行在隔离容器与命名缓存卷中：

```bash
# 验证官方 v0.24.0-beta.7，并在 ./dist/pi-desktop-isolation.patch 导出标准补丁
bash ./scripts/docker-verify.sh --upstream-ref v0.24.0-beta.7

# 仅应用补丁、执行零逃逸审计并校验导出 .patch（跳过耗时的全量编译）
bash ./scripts/docker-verify.sh --upstream-ref v0.24.0-beta.7 --export-only
```

### 方式二：GitHub Actions 云端一键打包客户端（无需本机编译打包）

1. 将本仓库推送到你的 GitHub 仓库；
2. 打开 GitHub **Actions → Build Isolated PI-Desktop Release → Run workflow**；
3. 默认构建官方预览版 `v0.24.0-beta.7`，也可输入其他官方分支或版本号（如 `main`），并勾选目标平台（`build_macos_arm64` / `build_macos_x64` / `build_windows` / `build_linux` / `build_linux_arm64`）。
4. 构建完成后直接在 Workflow Artifacts 中下载完全隔离的客户端安装包（`.dmg` / `.exe` / `.AppImage` / `.deb`）。

### 方式三：命令行直接操作本地官方仓库目录

本工具仅依赖 Node.js 内置模块（`>= 20`，零第三方 npm 依赖）：

```bash
# 1. 运行补丁器自身单测
node --test ./test/patcher.test.mjs

# 2. 拉取官方 v0.24.0-beta.7 到 .upstream/PI-Desktop（已被 .gitignore 忽略）
node ./bin/pi-desktop-patch.mjs sync-upstream --branch v0.24.0-beta.7

# 3. 检查目标仓库状态 -> 应用补丁 -> 全仓零逃逸审计 -> 导出标准 git patch（不污染真实 .git/index）
node ./bin/pi-desktop-patch.mjs check
node ./bin/pi-desktop-patch.mjs apply
node ./bin/pi-desktop-patch.mjs verify
node ./bin/pi-desktop-patch.mjs export-patch

# 也可通过 --target 指定任意外部官方 PI-Desktop 源码目录
node ./bin/pi-desktop-patch.mjs apply --target /path/to/PI-Desktop
node ./bin/pi-desktop-patch.mjs verify --target /path/to/PI-Desktop
```

---

## 目录结构

```text
├── bin/pi-desktop-patch.mjs      # CLI 入口（sync-upstream / check / apply / verify / export-patch）
├── overlays/                     # 独立新增的 TS 与 Rust 路径隔离中枢文件（0 冲突）
├── src/
│   ├── config.mjs                # 默认仓库地址与覆盖清单
│   ├── detector.mjs              # 上游状态探针与原生实现自动熔断器
│   ├── engine.mjs                # 幂等语义规则执行引擎（含事务级原子回滚与 CRLF 兼容）
│   ├── rules/                    # 分层语义补丁规则（01~06）
│   └── verifier.mjs              # 生产代码与 SDK 补丁全仓零逃逸静态审计器
├── docker/Dockerfile             # Node 24 + Corepack + Rust 容器验证镜像
├── docker-compose.yml            # 容器运行与隔离缓存卷编排
├── scripts/docker-verify.sh      # 一键容器化全套验证与补丁导出脚本
├── .github/workflows/            # 定时兼容性巡检 + 云端多平台安装包编译工作流
└── test/patcher.test.mjs         # 补丁引擎完整单测套件
```
