<div align="center">

<img src="resources/icon.png" alt="Antigravity Git Merge 图标" width="84" />

# Antigravity Git Merge

**为 Antigravity IDE、VS Code、Cursor、Windsurf、Kiro、Trae、Qoder 及所有 VS Code 内核 AI IDE 打造的 WebStorm / JetBrains 风格三栏 Git 冲突合并插件。**

[English](./README.md) | 简体中文

[![Open VSX Version](https://img.shields.io/open-vsx/v/icjking/antigravity-git-merge?color=a60ee5&label=Open%20VSX)](https://open-vsx.org/extension/icjking/antigravity-git-merge)
[![License: MIT](https://img.shields.io/badge/License-MIT-3574F0.svg)](./LICENSE)
[![VS Code Engine](https://img.shields.io/badge/VS%20Code%20Engine-%5E1.90.0-blue.svg)](https://code.visualstudio.com/)
[![Offline VSIX](https://img.shields.io/badge/Package-100%25%20%E7%BA%AF%E7%A6%BB%E7%BA%BF%20VSIX-57965c.svg)](https://github.com/icjking/antigravity-git-merge)

</div>

---

## 适用编辑器（所有 VS Code 类型 IDE 通用）

本插件基于标准 VS Code Extension API（`engines.vscode: ^1.90.0`）开发，**不仅限于 Antigravity IDE，所有基于 VS Code 内核的主流 AI IDE 与衍生编辑器均可直接安装使用**：

| 分类 | 已适配 / 兼容编辑器 |
| :--- | :--- |
| **主流 AI 原生 IDE（VS Code 内核）** | **Antigravity IDE**（Google）、**Cursor**、**Windsurf**、**Kiro**（AWS）、**Trae / Trae CN**（字节跳动）、**Qoder / Qoder CN IDE**（阿里巴巴）、**CodeBuddy IDE**（腾讯云）、**Comate AI IDE**（百度文心快码）、**Void**、**PearAI** |
| **标准与开源 VS Code** | **Visual Studio Code（VS Code）**、**VS Code Insiders**、**VSCodium**、**Code - OSS**、**Positron** |
| **云端 / 浏览器 VS Code IDE** | **GitHub Codespaces**、**Gitpod**、**code-server**、**Eclipse Theia** |

> **与 AI Agent 协同使用**：如果你是在 VS Code、Cursor 等上述编辑器内配合 **OpenCode 扩展/终端**、**Claude Code**、**Cline**、**Roo Code** 或 **GitHub Copilot** 编码，完全可以在同一编辑器内无缝使用本插件解决 Git 冲突。
>
> **不直接适用（非 VS Code 内核）**：独立运行的 **OpenCode（终端 TUI / 独立 Desktop App）**、**Claude Code CLI**、**Zed** 以及 **JetBrains 全家桶**（WebStorm / IntelliJ IDEA 等本身已自带原生同款三栏合并器）不具备 VS Code 扩展宿主，无法直接安装 `.vsix` 插件。
>
> **100% 纯离线**：打包后的 `.vsix` 仅约 **600 KB**，零外部 CDN 脚本与字体依赖，在企业内网和受限网络环境下也可稳定运行。

---

## 界面预览

### Conflicts 冲突总览
1:1 还原 WebStorm Darcula 深色视觉：清晰展示当前合并分支方向、`Yours` / `Theirs` 状态、可折叠的 `Unresolved` / `Resolved` 分组、一键 `Resolve All Simple Conflicts` 与 `Accept and Finish` 收尾闭环。

![Conflicts 冲突总览](docs/images/conflicts.png)

### Merge Revisions 三栏合并编辑器
左（`Yours` 只读）— 中（`Result` 可编辑）— 右（`Theirs` 只读）并排布局，内置 CodeMirror 6 编辑器、随滚动实时重绘的 SVG 贝塞尔连接带、`>>` / `<<` / `×` 逐块合并控制、词级行内差异高亮、三栏锚点同步滚动与右侧概览标尺。

![Merge Revisions 三栏合并编辑器](docs/images/merge-revisions.png)

---

## 核心特性

- **真正的 Git 三阶段基准合并（`:1:` / `:2:` / `:3:`）**：直接从 Git 暂存区读取 `Base`、`Ours`、`Theirs` 三方内容，而不只是解析工作区 `<<<<<<<` 文本标记（若索引阶段缺失也会自动降级解析冲突标记）。
- **完整 Git 冲突处理闭环**：全面支持 `git merge`、`git rebase`、`git cherry-pick`、`git revert`、`git stash apply/pop`：
  - **Rebase 语义自动对齐**：在 `git rebase` 场景下自动对调阶段，确保左栏始终显示**你的提交（Yours）**、右栏始终显示**目标分支（Theirs）**，与 WebStorm 习惯完全一致。
  - **非交互一键收尾**：全部冲突解决后点击 `Accept and Finish`，自动完成 `rebase --continue`、`cherry-pick --continue`、`revert --continue` 或引导提交 Merge Commit，杜绝因唤起默认终端编辑器导致卡死。
- **高保真 WebStorm 三栏合并体验**：
  - 两侧缝隙通过 `requestAnimationFrame` 实时绘制平滑 **SVG 三次贝塞尔曲线色带**。
  - **双向叠加合并**：面对同一冲突块，先点 `>>` 应用左侧后，右侧 `<<` 仍可继续点击将右侧内容追加至左侧下方（先右后左同理），或点击 `×` 忽略对应侧。
  - 顶部工具栏完整提供：上/下一处变更与冲突导航（`F7` / `Shift+F7` / `Alt+↑↓`）、`Apply non-conflicting changes: Left | All | Right`、魔棒 `Resolve Simple Conflicts`、统一撤销/重做（`Cmd/Ctrl+Z`）、`Reset to Base`、实时变更/冲突计数，以及 `Ignore Whitespace` / `Soft Wraps` / `Show Line Numbers` / `Synchronize Scrolling` 设置。
  - 顶部支持点击 `Show Details` 查看双侧提交哈希/作者/时间/提交说明，支持行尾符差异标红提示与 `LF` / `CRLF` 一键切换。
- **绝不静默丢代码的安全底线**：
  - `Resolve Simple Conflicts` 与 `Resolve All Simple Conflicts` 严格仅处理非冲突改动、纯空白/换行差异以及忽略空白后双侧等价的块，绝不对真实语义冲突做猜测性覆盖。
  - 批量点击 `Resolve All Simple Conflicts` 时，仅自动解决并暂存剩余 0 冲突的文件；仍有真实冲突的文件保持工作区原样不动，留待人工合并。
- **已解决文件支持随时重开复核与重并**：在执行 `git add` / `git rm` 前自动保存三阶段 blob OID 快照至 `workspaceState`，即便关闭面板或重启 IDE，也可在 `Resolved` 分组中双击重新打开三栏合并页查看或修改重并。
- **防丢稿与外部修改校验**：编辑期间自动防抖持久化草稿（支持 `Cmd/Ctrl+S` 手动存草稿），误关标签页不丢进度；点击 `Save and Close` 写入磁盘后若被外部编辑器修改，重开时会通过 SHA-256 校验弹出选择框避免覆盖。
- **无损编码与特殊冲突处理**：全程使用原始 `Buffer` 读写，无损保留 UTF-8、UTF-8 BOM、UTF-16 LE/BE BOM 及企业旧项目常见的 GBK / GB18030 文件；完整兼容中文/空格路径、`UD`/`DU`/`DD` 删除冲突与二进制冲突选择弹窗。
- **多语言 Darcula 语法高亮**：内置 CodeMirror 6 高亮，原生覆盖 Vue、JS/JSX、TS/TSX、HTML、CSS/SCSS/Less、JSON、Markdown、XML、YAML、Python、Java、Go、Rust、SQL，并支持中文输入法（IME）流畅编辑。

---

## 安装方式

### 方式一：扩展商店直接搜索安装（Open VSX，最简便）

插件已上架 [Open VSX Registry](https://open-vsx.org/extension/icjking/antigravity-git-merge)，在 **Antigravity IDE、Cursor、Windsurf、Kiro、Trae、VSCodium** 等使用 Open VSX 的编辑器中可直接搜索安装：

1. 打开左侧 **扩展（Extensions）** 面板（Windows/Linux：`Ctrl+Shift+X`，macOS：`Cmd+Shift+X`）。
2. 搜索 **`Antigravity Git Merge`**（或 **`icjking.antigravity-git-merge`**）点击 **Install / 安装**。
3. 也可按 `Ctrl+P` / `Cmd+P` 打开快速命令栏输入：
   ```text
   ext install icjking.antigravity-git-merge
   ```

### 方式二：命令行安装离线 `.vsix`（适用于 VS Code / Qoder / 内网环境）

从 [GitHub Releases](https://github.com/icjking/antigravity-git-merge/releases) 或 [Open VSX](https://open-vsx.org/extension/icjking/antigravity-git-merge) 下载最新的 `antigravity-git-merge-*.vsix`（或按下方说明从源码构建），按你的操作系统与编辑器执行对应命令：

#### macOS / Linux

```bash
# Antigravity IDE (macOS)
"/Applications/Antigravity IDE.app/Contents/Resources/app/bin/antigravity-ide" --install-extension antigravity-git-merge-0.1.1.vsix

# Visual Studio Code / Cursor / Windsurf / Kiro / Trae
code --install-extension antigravity-git-merge-0.1.1.vsix
cursor --install-extension antigravity-git-merge-0.1.1.vsix
windsurf --install-extension antigravity-git-merge-0.1.1.vsix
kiro --install-extension antigravity-git-merge-0.1.1.vsix
trae --install-extension antigravity-git-merge-0.1.1.vsix

# Qoder / Qoder CN IDE (macOS)
"/Applications/Qoder.app/Contents/Resources/app/bin/qoder" --install-extension antigravity-git-merge-0.1.1.vsix
"/Applications/Qoder CN IDE.app/Contents/Resources/app/bin/qodercn" --install-extension antigravity-git-merge-0.1.1.vsix
```

#### Windows（PowerShell / CMD）

在 `antigravity-git-merge-0.1.1.vsix` 所在目录打开 **PowerShell**（或 **命令提示符 CMD**）：

```powershell
# Visual Studio Code / Cursor / Windsurf / Kiro / Trae（已配置环境变量 PATH 时）
code --install-extension .\antigravity-git-merge-0.1.1.vsix
cursor --install-extension .\antigravity-git-merge-0.1.1.vsix
windsurf --install-extension .\antigravity-git-merge-0.1.1.vsix
kiro --install-extension .\antigravity-git-merge-0.1.1.vsix
trae --install-extension .\antigravity-git-merge-0.1.1.vsix

# Antigravity IDE（PowerShell：未加入 PATH 时可直接调用安装目录下的 bin\*.cmd）
& "$env:LOCALAPPDATA\Programs\Antigravity IDE\bin\antigravity-ide.cmd" --install-extension .\antigravity-git-merge-0.1.1.vsix

# Qoder / Qoder CN IDE（PowerShell：如自定义了安装目录请替换为实际路径）
qoder --install-extension .\antigravity-git-merge-0.1.1.vsix
& "$env:LOCALAPPDATA\Programs\Qoder\bin\qoder.cmd" --install-extension .\antigravity-git-merge-0.1.1.vsix
& "$env:LOCALAPPDATA\Programs\Qoder CN IDE\bin\qodercn.cmd" --install-extension .\antigravity-git-merge-0.1.1.vsix
```

> **Windows CMD 提示**：在 `cmd.exe` 中去掉行首 `& ` 并将 `$env:LOCALAPPDATA` 改为 `%LOCALAPPDATA%` 即可（例如 `"%LOCALAPPDATA%\Programs\Antigravity IDE\bin\antigravity-ide.cmd" --install-extension antigravity-git-merge-0.1.1.vsix`）。如果 IDE 安装在自定义盘符（如 `D:\...`），可调用 `<IDE安装目录>\bin\*.cmd` 或直接使用下方 **方式三**。
>
> **Qoder / CodeBuddy / Comate 等第三方镜像商店提示**：部分使用自有扩展镜像源的编辑器（如 Qoder CN 默认使用阿里云灵码镜像源）可能无法即时搜到刚上架 Open VSX 的新插件。使用上方命令行，或通过下方「方式三：**从 VSIX 安装...**」直接导入本地 `.vsix` 包，可在包括 CodeBuddy IDE、Comate AI IDE、Void、PearAI 在内的所有 VS Code 内核编辑器中即装即用。

### 方式三：在任意 VS Code 类型 IDE 界面内图形化安装（Windows / macOS / Linux 通用）

1. 打开左侧 **扩展（Extensions）** 面板（Windows/Linux：`Ctrl+Shift+X`，macOS：`Cmd+Shift+X`）。
2. 点击扩展面板右上角的 **`...`**（视图和更多操作）菜单，选择 **从 VSIX 安装...（Install from VSIX...）** 并选中 `antigravity-git-merge-0.1.1.vsix`（也可直接将 `.vsix` 文件**拖拽**进扩展面板）。
3. 按 `Ctrl+Shift+P` / `Cmd+Shift+P` 输入 **`Reload Window`（重新加载窗口）** 完成加载。

---

## 使用说明与快捷键

### 打开入口
- **自动检测提醒**：当工作区 Git 仓库出现冲突时，左下角状态栏自动显示 **`N Conflicts`** 高亮徽章并弹出单次提示通知，点击即可打开 **Conflicts** 总览页。
- **源代码管理（SCM）**：点击 SCM 面板右上角的合并图标，或右键冲突文件选择 `Resolve with WebStorm-Style Merge` / `Accept Yours` / `Accept Theirs`。
- **编辑器标题栏**：当前打开的文件存在未合并冲突时，编辑器右上角自动出现快速合并按钮。
- **命令面板**：执行 `Antigravity Git Merge: Open Conflicts` 或 `Antigravity Git Merge: Resolve with WebStorm-Style Merge`。

### 三栏合并器快捷键

| 快捷键 | 功能 |
| :--- | :--- |
| `F7` / `Alt + ↓` | 下一处变更 |
| `Shift + F7` / `Alt + ↑` | 上一处变更 |
| `Alt + Shift + ↓` | 下一处冲突 |
| `Alt + Shift + ↑` | 上一处冲突 |
| `Cmd/Ctrl + Z` | 撤销（含合并块操作与手工编辑） |
| `Cmd/Ctrl + Shift + Z` / `Ctrl + Y` | 重做 |
| `Cmd/Ctrl + S` | 保存合并草稿 |
| `Cmd/Ctrl + F` | 当前栏内查找 |

### 可选配置项

- `antigravityGitMerge.autoAdvanceNextConflict`（默认 `false`）：点击 **Apply Changes** 后自动跳转到下一个未解决的冲突文件。

---

## 本地开发与从源码构建

环境要求：**Node.js >= 20**、**Git**。

```bash
git clone https://github.com/icjking/antigravity-git-merge.git
cd antigravity-git-merge
npm install

# 运行全部单元测试与真实 Git 场景集成测试
npm test

# TypeScript 类型检查（Extension Host + Webview）
npm run typecheck

# 构建生产产物（dist/extension.js 与 dist/webview/）
npm run build

# 打包离线 .vsix 安装包
npm run package
```

---

## 开源协议

[MIT](./LICENSE) © icjking
