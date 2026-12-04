---
layout: post
title: "Antigravity CLI reference"
description: "Everyday Antigravity CLI (agy) usage, session recovery, slash commands, permissions, skills, and execution modes."
permalink: /posts/agy-reference/
date: 2026-12-04 00:00:00 +0800
updated: 2026-12-04
tags: [Tools]
lang: en
translation_key: agy-reference
---

## Start and resume

Run these commands in your terminal, outside an active `agy` session:

```bash
agy                        # Start an interactive session in the current directory
agy --add-dir /path/to/dir # Add an extra directory to the workspace
agy -c                     # Continue the most recent conversation (--continue)
agy -r CONVERSATION_ID     # Resume a specific conversation by ID (--resume)
agy -i "Fix build errors"  # Run an initial prompt and stay interactive
agy -p "Summarize diff"    # Run a single prompt non-interactively and exit
agy conversations list     # List saved conversations and disk usage
agy update                 # Update the CLI
agy --version              # Check the installed CLI version
agy --help                 # Show CLI flags and subcommands
```

On first run, `agy` prompts you to sign in interactively. `-c` (`--continue`) reopens the latest session immediately, whereas `-r` (`--resume` or `--conversation`) takes a conversation ID. To clean up or shrink stored history from the terminal, use `agy conversations clean` or `agy conversations compact`. Press `Ctrl+D` twice (or type `/exit`) to leave an interactive session.

## Slash commands

Type these inside the interactive `agy` prompt. Type `/` to open the command menu and autocomplete commands available in your installed version:

```text
/model                     # Switch the active model mid-session
/plan                      # Enter planning mode before editing code
/goal                      # Work thoroughly until a defined objective is met
/grill-me                  # Align on design decisions through interactive Q&A
/resume                    # Open the picker to switch or resume a session
/compact                   # Summarize conversation history to free up context
/permissions               # Adjust tool permissions and approval rules
/skills                    # Browse available skills
/mcp                       # Inspect and manage MCP servers
/learn                     # Save a reusable rule or skill from recent work
/tasks                     # View active background tasks
/settings                  # Open CLI settings (alias: /config)
/help                      # Show available commands and keyboard shortcuts
```

`/resume` scopes history to the current repository; pass an ID prefix (such as `/resume 5875af96`) to jump directly, or use `/clear` (`/new`) to start a fresh thread. Run `/compact` when large diffs or command logs fill up the context window.

The permission command is **`/permissions`**, with a final `s` (not `/permission`).

## Permissions and sandbox

Run `/permissions` inside an interactive session to inspect and edit **Allow**, **Ask**, and **Deny** rule tabs (press `A` to add a new rule). Rules follow the `action(target)` format—such as `command(...)`, `read_file(...)`, `write_file(...)`, `read_url(...)`, or `mcp(...)`—and are evaluated in strict **`Deny > Ask > Allow`** order across all execution modes.

You can also control sandbox isolation and approval behavior when launching `agy` from the terminal:

```bash
agy --sandbox                      # Isolate shell commands in the OS terminal sandbox
agy --mode accept-edits            # Auto-approve workspace file edits, ask before commands
agy --dangerously-skip-permissions # Auto-approve all tool calls (isolated/CI use only)
```

With `--sandbox` (or `"enableTerminalSandbox": true`), shell commands can access the workspace and temporary directories while sensitive paths (such as `~/.ssh` or `.env`) and outbound network requests are blocked unless approved. `--dangerously-skip-permissions` bypasses both prompts and sandbox boundaries—reserve it for disposable containers or automated CI environments.

To persist rules across sessions, configure `~/.gemini/antigravity-cli/settings.json`:

```json
{
  "enableTerminalSandbox": true,
  "permissions": {
    "allow": ["command(git status)", "command(bundle exec jekyll build)"],
    "ask": ["command(git push *)"],
    "deny": ["command(rm -rf *)"]
  }
}
```

## Using and triggering skills

Skills are modular workflow instructions (`SKILL.md`) discovered from your repository's `.agents/skills/<name>/SKILL.md` (highest priority), global `~/.gemini/config/skills/<name>/SKILL.md`, and enabled plugins. Type `/skills` to inspect which skills are loaded in the current session.

There are two ways to trigger a skill:

- **Explicit slash command (`/<skill-name>`)**: Every loaded skill registers its frontmatter `name` as a slash command with `/` autocomplete. Skill slash commands also expand in non-interactive print mode (unless `--disable-slash-commands` is passed).
- **Automatic matching**: To save context tokens, `agy` loads only each skill's `name` and `description` up front (progressive disclosure). When your prompt matches a skill's `description`—or mentions the skill by name—the agent reads the full `SKILL.md` automatically.

```text
/skills                              # List all loaded skills in the session
/code-review Check the staged diff   # Force-invoke a skill interactively
```

From a regular terminal, you can also invoke a skill directly in print mode:

```bash
agy -p "/code-review Check HEAD~1"   # Run a skill non-interactively
```

Each skill requires a `SKILL.md` file with `name` and `description` frontmatter (or run `/learn` in a session to capture one from recent work):

```markdown
---
name: code-review
description: Review staged git changes for bugs and style regressions.
---
```

## Execution modes and configuration

Press **`Shift+Tab`** inside the prompt box to cycle execution modes without restarting:

- **`default`**: Prompts before file edits and shell commands.
- **`accept-edits`**: Approves workspace file edits automatically, while still prompting for shell commands.
- **`auto`**: Approves workspace edits and sandbox-safe commands automatically.
- **`plan`**: Drafts an implementation plan before making changes.

You can also set the mode or reasoning effort (`low`, `medium`, `high`, `xhigh`, `max`) at launch, and inspect models, quota, or extensions from a regular terminal:

```bash
agy --mode plan --effort high  # Launch in plan mode with high reasoning effort
agy models                     # List available models
agy usage                      # Show account quota usage
agy mcp list                   # List configured MCP servers
agy plugin list                # List installed plugins
```

Persistent CLI settings live in `~/.gemini/antigravity-cli/settings.json` (use `--settings` for one-off session overrides). Project-level guidance and workflows are discovered automatically from `GEMINI.md`, `AGENTS.md`, and `.agents/skills/`.

## A simple workflow

1. Run `agy` from the project directory.
2. Use `/plan` for multi-file tasks, or describe a small, concrete change directly: “Add a bilingual reference post and check the local site build.”
3. Review the proposed diffs, artifacts (`/artifact`), and build output.
4. Commit or push when ready. Use `agy -c` or `/resume` for follow-up changes.

CLI examples were checked against the installed `agy 1.5.24`. Available commands, modes, and settings can vary by version.

Official Google Antigravity documentation for further reading: [CLI reference](https://antigravity.google/docs/cli/reference) · [Permissions](https://antigravity.google/docs/permissions) · [Skills](https://antigravity.google/docs/skills) · [Terminal sandbox](https://antigravity.google/docs/sandbox).
