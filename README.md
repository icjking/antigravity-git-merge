<div align="center">

<img src="resources/icon.png" alt="Antigravity Git Merge Icon" width="84" />

# Antigravity Git Merge

**WebStorm / JetBrains-style 3-way Git merge conflict resolver for Antigravity IDE, VS Code, Cursor, Windsurf, Kiro, Trae, Qoder, and all VS Code-compatible AI IDEs.**

English | [简体中文](./README.zh-CN.md)

[![Open VSX Version](https://img.shields.io/open-vsx/v/icjking/antigravity-git-merge?color=a60ee5&label=Open%20VSX)](https://open-vsx.org/extension/icjking/antigravity-git-merge)
[![License: MIT](https://img.shields.io/badge/License-MIT-3574F0.svg)](./LICENSE)
[![VS Code Engine](https://img.shields.io/badge/VS%20Code%20Engine-%5E1.90.0-blue.svg)](https://code.visualstudio.com/)
[![Offline VSIX](https://img.shields.io/badge/Package-100%25%20Offline%20VSIX-57965c.svg)](https://github.com/icjking/antigravity-git-merge)

</div>

---

## Compatible Editors (All VS Code-Based IDEs)

Built on the standard VS Code Extension API (`engines.vscode: ^1.90.0`), **Antigravity Git Merge** works seamlessly across **all VS Code-compatible editors and AI-native VS Code forks**:

| Category | Supported Editors / IDEs |
| :--- | :--- |
| **AI-Native VS Code IDEs** | **Antigravity IDE** (Google), **Cursor**, **Windsurf**, **Kiro** (AWS), **Trae / Trae CN** (ByteDance), **Qoder / Qoder CN IDE** (Alibaba), **CodeBuddy IDE** (Tencent), **Comate AI IDE** (Baidu), **Void**, **PearAI** |
| **Standard & Open-Source VS Code** | **Visual Studio Code (VS Code)**, **VS Code Insiders**, **VSCodium**, **Code - OSS**, **Positron** |
| **Cloud / Browser VS Code IDEs** | **GitHub Codespaces**, **Gitpod**, **code-server**, **Eclipse Theia** |

> **Works alongside AI Agent extensions & CLIs**: If you use **OpenCode**, **Claude Code**, **Cline**, **Roo Code**, or **GitHub Copilot** inside VS Code or any VS Code-based IDE above, this extension runs side-by-side in the same editor to resolve Git conflicts.
>
> **Not applicable (non-VS Code host)**: Standalone non-VS Code apps — such as **OpenCode Desktop / TUI**, **Claude Code CLI**, **Zed**, and **JetBrains IDEs** (WebStorm / IntelliJ IDEA already ship with the native 3-way merge tool) — do not run `.vsix` extensions directly.
>
> **100% Offline**: No external runtime dependencies, no CDN requests — the packaged `.vsix` (~600 KB) is completely self-contained and works in air-gapped or enterprise intranet environments.

---

## Screenshots

### Conflicts Overview
JetBrains Darcula-styled conflict manager showing branch direction, `Yours` / `Theirs` change statuses, collapsible `Unresolved` / `Resolved` groups, one-click `Resolve All Simple Conflicts`, and `Accept and Finish`.

![Conflicts Overview](docs/images/conflicts.png)

### 3-Way Merge Revisions Editor
Side-by-side **Left (`Yours`) — Center (`Result`, editable) — Right (`Theirs`)** CodeMirror 6 panes with live SVG Bezier connectors, `>>` / `<<` / `×` per-hunk actions, word-level diff highlights, synchronized scrolling, and overview ruler.

![3-Way Merge Revisions Editor](docs/images/merge-revisions.png)

---

## Key Features

- **True 3-Way Git Stage Merge (`:1:` / `:2:` / `:3:`)**: Reads `Base`, `Ours`, and `Theirs` directly from the Git index rather than relying solely on `<<<<<<<` working-tree markers (with automatic marker-parsing fallback when index stages are unavailable).
- **Full Git Conflict Lifecycle**: Supports `git merge`, `git rebase`, `git cherry-pick`, `git revert`, and `git stash apply/pop`:
  - **Automatic Rebase Semantics**: Automatically aligns `:3:` as **Yours** (Left) and `:2:` as **Theirs** (Right) during `git rebase`, just like WebStorm.
  - **Non-Interactive Finish**: `Accept and Finish` triggers `rebase --continue`, `cherry-pick --continue`, `revert --continue`, or guides merge commit completion without editor hangs.
- **WebStorm-Style 3-Pane Merge Revisions**:
  - Live `requestAnimationFrame`-synced **SVG cubic Bezier ribbon connectors** bridging Left↔Center and Center↔Right.
  - **Bidirectional Conflict Stacking**: Apply Left (`>>`) then Right (`<<`) — or Right then Left — to append both sides cleanly, or dismiss (`×`) either side.
  - Top toolbar: Previous/Next Change & Conflict navigation (`F7` / `Shift+F7` / `Alt+↑↓`), `Apply non-conflicting changes: Left | All | Right`, Magic Wand (`Resolve Simple Conflicts`), unified `Undo`/`Redo` (`Cmd/Ctrl+Z`), `Reset to Base`, live `changes / conflicts` counter, and `Ignore Whitespace` / `Soft Wraps` / `Show Line Numbers` / `Synchronize Scrolling` settings.
  - Commit metadata `Show Details` strip and clickable `LF` / `CRLF` line-ending control.
- **Zero Silent Code Loss**:
  - `Resolve Simple Conflicts` and `Resolve All Simple Conflicts` only resolve non-conflicting hunks, whitespace/EOL-only diffs, and whitespace-equivalent edits — real semantic conflicts are always kept for manual review.
  - Files with remaining real conflicts are left untouched on disk during batch `Resolve All Simple Conflicts`.
- **Re-Inspect & Re-Merge Resolved Files**: Captures pre-stage blob OID snapshots before `git add` / `git rm`, allowing you to reopen any file in the `Resolved` group even after closing panels or reloading the IDE.
- **Auto-Draft Protection & External Edit Detection**: Auto-saves unsaved progress into `workspaceState` (`Cmd/Ctrl+S` manual draft save), and detects external disk changes after `Save and Close` via SHA-256 verification.
- **Lossless Encoding & EOL Preservation**: Preserves UTF-8, UTF-8 BOM, UTF-16 LE/BE BOM, and legacy GBK/GB18030 files via raw `Buffer` I/O, handles Unicode/space file paths cleanly, and handles `UD`/`DU`/`DD` modify/delete and binary conflicts safely.
- **Multi-Language Darcula Syntax Highlighting**: Built-in CodeMirror 6 highlighting for Vue, JS/JSX, TS/TSX, HTML, CSS/SCSS/Less, JSON, Markdown, XML, YAML, Python, Java, Go, Rust, and SQL.

---

## Installation

### Option 1: Install from Open VSX Registry (Easiest)

Available directly on the [Open VSX Registry](https://open-vsx.org/extension/icjking/antigravity-git-merge) for **Antigravity IDE, Cursor, Windsurf, Kiro, Trae, VSCodium**, and other Open VSX-backed editors:

1. Open the **Extensions** sidebar (`Ctrl+Shift+X` / `Cmd+Shift+X`).
2. Search for **`Antigravity Git Merge`** (or **`icjking.antigravity-git-merge`**) and click **Install**.
3. Or open Quick Open (`Ctrl+P` / `Cmd+P`) and run:
   ```text
   ext install icjking.antigravity-git-merge
   ```

### Option 2: Install Offline `.vsix` via CLI (Recommended for VS Code / Qoder / Intranet)

Download the latest `antigravity-git-merge-*.vsix` from [GitHub Releases](https://github.com/icjking/antigravity-git-merge/releases) or [Open VSX](https://open-vsx.org/extension/icjking/antigravity-git-merge) (or build from source below), then install it into your preferred VS Code-compatible IDE:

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

#### Windows (PowerShell / CMD)

Open **PowerShell** (or **Command Prompt**) in the folder containing `antigravity-git-merge-0.1.1.vsix`:

```powershell
# Visual Studio Code / Cursor / Windsurf / Kiro / Trae (when CLI is in PATH)
code --install-extension .\antigravity-git-merge-0.1.1.vsix
cursor --install-extension .\antigravity-git-merge-0.1.1.vsix
windsurf --install-extension .\antigravity-git-merge-0.1.1.vsix
kiro --install-extension .\antigravity-git-merge-0.1.1.vsix
trae --install-extension .\antigravity-git-merge-0.1.1.vsix

# Antigravity IDE (PowerShell — if CLI is not in PATH, invoke the bin\*.cmd launcher directly)
& "$env:LOCALAPPDATA\Programs\Antigravity IDE\bin\antigravity-ide.cmd" --install-extension .\antigravity-git-merge-0.1.1.vsix

# Qoder / Qoder CN IDE (PowerShell — adjust path if installed to a custom directory)
qoder --install-extension .\antigravity-git-merge-0.1.1.vsix
& "$env:LOCALAPPDATA\Programs\Qoder\bin\qoder.cmd" --install-extension .\antigravity-git-merge-0.1.1.vsix
& "$env:LOCALAPPDATA\Programs\Qoder CN IDE\bin\qodercn.cmd" --install-extension .\antigravity-git-merge-0.1.1.vsix
```

> **Windows CMD tip**: In `cmd.exe`, omit the leading `& ` and replace `$env:LOCALAPPDATA` with `%LOCALAPPDATA%` (e.g. `"%LOCALAPPDATA%\Programs\Antigravity IDE\bin\antigravity-ide.cmd" --install-extension antigravity-git-merge-0.1.1.vsix`). If you installed an IDE to a custom folder (e.g. `D:\...`), locate `<IDE Install Dir>\bin\*.cmd` or simply use **Option 3** below.
>
> **Note for Qoder / CodeBuddy / Comate & custom marketplace forks**: Editors that use third-party extension marketplace mirrors (for example, Qoder CN's default Alibaba Lingma mirror) may not immediately index newly published Open VSX extensions. Installing directly from the offline `.vsix` package via CLI or **Install from VSIX...** (Option 3 below) works immediately across all VS Code-based IDEs (including CodeBuddy IDE, Comate AI IDE, Void, PearAI, etc.) without waiting for mirror sync.

### Option 3: Install from `.vsix` via IDE UI (Windows / macOS / Linux Universal)

1. Open the **Extensions** sidebar (`Ctrl+Shift+X` on Windows/Linux, `Cmd+Shift+X` on macOS).
2. Click the **`...`** (Views and More Actions) menu at the top right, choose **Install from VSIX...**, and select `antigravity-git-merge-0.1.1.vsix` (or simply **drag and drop** the `.vsix` file into the Extensions sidebar).
3. Reload the window (`Ctrl+Shift+P` / `Cmd+Shift+P` → `Developer: Reload Window`).

---

## Usage & Shortcuts

### How to Open
- **Auto-Detection**: When a repository enters a conflict state, a **`N Conflicts`** badge appears on the bottom-left status bar along with a single non-intrusive toast notification.
- **Source Control (SCM)**: Click the merge icon in the SCM view title bar, or right-click any conflicted file → `Resolve with WebStorm-Style Merge` / `Accept Yours` / `Accept Theirs`.
- **Editor Title Bar**: When viewing a conflicted file, click the merge icon in the top-right editor toolbar.
- **Command Palette**: Run `Antigravity Git Merge: Open Conflicts` or `Antigravity Git Merge: Resolve with WebStorm-Style Merge`.

### Keyboard Shortcuts (Inside Merge Revisions)

| Shortcut | Action |
| :--- | :--- |
| `F7` / `Alt + ↓` | Next Change |
| `Shift + F7` / `Alt + ↑` | Previous Change |
| `Alt + Shift + ↓` | Next Conflict |
| `Alt + Shift + ↑` | Previous Conflict |
| `Cmd/Ctrl + Z` | Undo (hunk actions & manual edits) |
| `Cmd/Ctrl + Shift + Z` / `Ctrl + Y` | Redo |
| `Cmd/Ctrl + S` | Save merge draft |
| `Cmd/Ctrl + F` | Find in active pane |

### Settings

- `antigravityGitMerge.autoAdvanceNextConflict` (default: `false`): Automatically open the next unresolved conflict file after clicking **Apply Changes**.

---

## Development & Building from Source

Requires **Node.js >= 20** and **Git**.

```bash
git clone https://github.com/icjking/antigravity-git-merge.git
cd antigravity-git-merge
npm install

# Run unit & real-Git integration tests
npm test

# Type-check both Extension Host & Webview
npm run typecheck

# Build production bundles (dist/extension.js & dist/webview/)
npm run build

# Package offline .vsix
npm run package
```

---

## License

[MIT](./LICENSE) © icjking
