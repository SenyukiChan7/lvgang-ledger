# 绿港账目工具

Windows 便携版记账工具，Tauri 2 + Rust + SQLite + 原生 HTML/CSS/JS。

## 云构建

1. 推到 GitHub 的 `main` 分支，或在 Actions 页手动触发 `Build Windows Portable`。
2. 下载 artifact `lvgang-ledger-windows` 中的 `绿港账目工具.exe`。

## 本地开发（可选）

需要 Visual Studio C++ 生成工具 + Rust（MSVC toolchain）。
首次构建前先生成占位图标：

```powershell
New-Item -ItemType Directory -Force -Path src-tauri/icons | Out-Null
# 可复制 workflow 中的 PowerShell 片段生成 icon.ico