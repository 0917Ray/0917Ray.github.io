---
layout: post
author_profile: false
title: "Antigravity CLI 使用速查"
description: "Antigravity CLI（agy）的日常用法、会话恢复、斜杠命令与执行模式。"
permalink: /posts/agy-reference/zh/
date: 2026-12-04 00:00:00 +0800
updated: 2026-12-04
tags: [Tools]
lang: zh-CN
translation_key: agy-reference
---

## 启动与恢复会话

在普通终端中执行以下命令，而不是在 `agy` 会话输入框中执行：

```bash
agy                        # 在当前目录启动交互会话
agy --add-dir /path/to/dir # 将额外目录加入当前工作区
agy -c                     # 继续最近一次会话（--continue）
agy -r CONVERSATION_ID     # 按 ID 恢复指定历史会话（--resume）
agy -i "Fix build errors"  # 执行初始提示词后继续保持交互
agy -p "Summarize diff"    # 非交互式执行单条提示词并退出
agy conversations list     # 查看已保存的会话及磁盘占用
agy update                 # 更新 CLI
agy --version              # 查看已安装的 CLI 版本
agy --help                 # 查看 CLI 选项与子命令
```

首次运行 `agy` 时会按屏幕提示完成登录认证。`-c`（`--continue`）会直接恢复最近一次会话，`-r`（`--resume` 或 `--conversation`）则需传入会话 ID。需要在终端清理或压缩本地历史记录时，可使用 `agy conversations clean` 或 `agy conversations compact`。在交互会话中连按两次 `Ctrl+D`（或输入 `/exit`）即可退出。

## 斜杠命令

在 `agy` 交互会话输入框中输入以下命令。输入 `/` 可打开命令菜单并自动补全当前版本支持的命令：

```text
/model                     # 在会话中切换当前模型
/plan                      # 在修改代码前进入规划模式
/goal                      # 围绕设定目标持续执行直至完成
/grill-me                  # 通过交互式提问对齐设计细节
/resume                    # 打开选择器以切换或恢复历史会话
/compact                   # 压缩并总结当前对话以释放上下文空间
/permissions               # 调整工具权限与审批规则
/skills                    # 查看已加载的技能
/mcp                       # 查看并管理 MCP 服务器
/learn                     # 将近期的修正或经验沉淀为可复用的规则或技能
/tasks                     # 查看正在运行的后台任务
/settings                  # 打开 CLI 设置界面（别名：/config）
/help                      # 查看可用命令与快捷键说明
```

`/resume` 默认筛选当前仓库下的历史会话；可直接附加 ID 前缀跳转（如 `/resume 5875af96`），也可使用 `/clear`（`/new`）开启新对话。当大段 diff 或命令输出占满上下文窗口时，可手动执行 `/compact`。

## 执行模式与配置

在输入框中按 **`Shift+Tab`** 可在不重启会话的情况下循环切换执行模式：

- **`default`**：在编辑文件和执行终端命令前均请求确认。
- **`accept-edits`**：自动批准工作区文件修改，执行终端命令前仍会询问。
- **`auto`**：自动批准工作区修改及沙箱内的安全命令。
- **`plan`**：在实际改动前先生成实现计划。

也可以在启动时直接指定执行模式与推理强度（`low`、`medium`、`high`、`xhigh`、`max`），或在普通终端中查看模型、配额与扩展：

```bash
agy --mode plan --effort high  # 以规划模式和高推理强度启动
agy models                     # 列出可用模型
agy usage                      # 查看账户配额使用情况
agy mcp list                   # 查看已配置的 MCP 服务器
agy plugin list                # 查看已安装的插件
```

CLI 的全局持久化配置保存在 `~/.gemini/antigravity-cli/settings.json`（单次会话可通过 `--settings` 临时覆盖）。项目级的规范与工作流会自动从仓库中的 `GEMINI.md`、`AGENTS.md` 以及 `.agents/skills/` 目录加载。

## 一个简单的工作流程

1. 在项目目录运行 `agy`。
2. 涉及多文件改动时先用 `/plan` 规划，或直接描述具体的小任务，例如：“新增一篇中英文速查文章，并检查本地网站构建结果。”
3. 检查生成的改动、产物（`/artifact`）以及构建输出。
4. 确认无误后提交或推送代码。后续修改可通过 `agy -c` 或 `/resume` 回到同一会话继续进行。

以上 CLI 示例依据已安装的 `agy 1.5.24` 核实。可用命令、模式和设置可能随版本变化。

延伸阅读：Google Antigravity 官方文档：[CLI 参考](https://antigravity.google/docs/cli/reference) · [CLI 最佳实践](https://antigravity.google/docs/cli/best-practices) · [快速上手](https://antigravity.google/docs/getting-started)。
