# Changelog

All notable changes to **Antigravity Git Merge** will be documented in this file.

## [0.1.1] - 2026-12-29

### Documentation & Packaging
- Added **Open VSX Registry** badge and direct marketplace search/install instructions (`ext install icjking.antigravity-git-merge`) to both `README.md` and `README.zh-CN.md`.
- Added **Windows (PowerShell / CMD)** CLI installation commands and universal drag-and-drop `.vsix` installation steps alongside macOS/Linux instructions.
- Expanded the compatibility matrix to cover mainstream VS Code-based AI IDEs (**Antigravity IDE**, **Cursor**, **Windsurf**, **Kiro**, **Trae / Trae CN**, **Qoder / Qoder CN IDE**, **CodeBuddy IDE**, **Comate AI IDE**, **Void**, **PearAI**) as well as clarifying interoperability with **OpenCode** / **Claude Code** / **Cline** / **Roo Code**.
- Updated extension metadata keywords (`kiro`, `trae`, `qoder`, `codebuddy`, `comate`) and generalized the VSIX packaging output script.

## [0.1.0] - 2026-12-28

### Added
- Initial open-source release of **Antigravity Git Merge**.
- WebStorm Darcula-styled **Conflicts Overview** panel with `Unresolved` / `Resolved` groups, `Yours` / `Theirs` statuses, `Resolve All Simple Conflicts`, and `Accept and Finish`.
- 3-pane **Merge Revisions** editor (CodeMirror 6) with live SVG Bezier ribbon connectors, `>>` / `<<` / `×` per-hunk controls, bidirectional conflict stacking, word-level diff highlights, synchronized scrolling, and overview ruler.
- True Git 3-stage (`:1:` / `:2:` / `:3:`) diff engine with automatic `git rebase` stage alignment, non-interactive `--continue` completion, pre-stage blob OID snapshots for reopening resolved files, auto-draft recovery, and lossless UTF-8/BOM/UTF-16/GB18030 & LF/CRLF preservation.
