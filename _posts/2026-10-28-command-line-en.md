---
layout: post
title: "Command-line reference"
description: "A short reference for tmux, everyday terminal commands, and relay tasks."
permalink: /posts/command-line/
redirect_from:
  - /wiki/command-line/
date: 2026-10-28 00:00:00 +0800
updated: 2026-12-25
tags: [Tools]
lang: en
translation_key: command-line
---

## Basic tmux usage

Keep a terminal session running after disconnecting from SSH. Run these commands on the server:

```bash
tmux new -s train        # Create a session named train
tmux ls                  # List sessions
tmux attach -t train     # Reattach to the session
tmux kill-session -t train  # Delete the session named train
```

Replace `train` with the session name shown by `tmux ls`. Deleting a session closes all its windows and panes and terminates the tasks running inside them.

With the default bindings, press **Ctrl+b**, release both keys, then press:

| Key | Action |
| --- | --- |
| `d` | Detach and leave the task running |
| `c` | Create a new window |
| `n` / `p` | Next / previous window |
| `%` / `"` | Split left–right / top–bottom |
| Arrow keys | Switch panes |

Use `exit` to close the current shell; detach with `Ctrl+b`, then `d` when you want to keep it running.

## Everyday terminal commands

### GPU monitoring

```bash
watch -n 1 nvidia-smi    # Refresh GPU status every second (Ctrl+C to stop)
```

Requires an NVIDIA GPU and driver.

### Conda environments

```bash
conda env list           # List Conda environments
conda activate myenv     # Activate an environment (replace myenv)
conda deactivate         # Leave the current environment
```

Assumes Conda is installed and initialized in your shell.

### Files and navigation

```bash
pwd                      # Show the current directory
ls -lah                  # List files, including hidden files
cd /path/to/project      # Change directory
cd ..                    # Go up one directory
```

### Scripts and logs

```bash
python train.py          # Run a Python script
tail -f train.log        # Follow a log file (Ctrl+C to stop)
```

### Processes

```bash
ps -u "$USER" -f         # List your processes and their PIDs
ps -ww -fp PID           # Show the user and full command line for a PID
pgrep -af 'train.py'     # Find processes matching the script name
top                      # Monitor processes (P: CPU, M: memory, q: quit)
htop                     # Interactive monitor (F3: search, F6: sort, F10: quit)
kill PID                 # Request termination (replace PID with the process ID)
kill -9 PID              # Force termination only if normal kill does not work
```

Replace `PID` with the process ID (for example, from `nvidia-smi` or `top`). `-ww` prevents long arguments from being truncated; use `ps -ww -p PID -o args=` to print only the command line, or `tr '\0' ' ' < /proc/PID/cmdline; echo` on Linux.

In `top`, use uppercase `P` or `M` (Shift+p / Shift+m). In `htop`, use the arrow keys to select a process; `F9` opens the signal menu. `htop` may need to be installed first.

Check the PID and command before using `kill`. Forced termination skips cleanup.

## Chaining and relay tasks

Start the next experiment automatically once a previous job finishes or a GPU becomes free. Always run these commands **inside a `tmux` session** (after changing into the project directory and activating the right Conda environment), then detach with `Ctrl+b`, `d`—if you run a waiting command in a plain SSH shell and disconnect, the waiting shell terminates before the next task starts.

### Queue tasks before starting

When none of the tasks have started yet, chain them upfront:

```bash
python train.py && python eval.py        # Run eval.py only if train.py succeeds (exit 0)
python exp1.py; python exp2.py           # Run exp2.py even if exp1.py fails
bash run_queue.sh > queue.log 2>&1       # Run a batch script and save all output
```

Use `&&` for dependent stages (such as training followed by evaluation) and `;` for independent sweeps or seeds so one failed run does not stop the rest of the queue. Avoid editing a running `.sh` script in place: Bash reads scripts incrementally by byte offset, so modifying an active script file mid-run can corrupt later lines.

### Relay after an already-running PID

If the first job is already running and you did not chain a second command when launching it, open a new `tmux` window or pane and wait on its `PID`:

```bash
# Linux (GNU tail): block until any PID exits, then launch the next job
tail --pid=PID -f /dev/null && python train_next.py

# Portable polling (Linux and macOS): check every 30 seconds whether PID still exists
while ps -p PID >/dev/null 2>&1; do sleep 30; done && python train_next.py
```

Verify `PID` first with `nvidia-smi`, `pgrep -af`, or `ps -ww -fp PID`. The shell built-in `wait PID` only works for background child jobs started by the **same** shell; `tail --pid` and `while ps -p` work across separate `tmux` panes, SSH sessions, or another user's process. Note that both methods detect when `PID` **exits**, whether it succeeded or crashed—if the next stage requires an output checkpoint, check for the file first:

```bash
tail --pid=PID -f /dev/null && [ -f outputs/final.pt ] && python eval.py
```

### Relay when a GPU becomes free

When an upstream job spawns multiple worker processes, or you want to start as soon as a specific GPU's used memory (for example, GPU `0`) drops below a threshold such as `1000` MiB:

```bash
while [ "$(nvidia-smi -i 0 --query-gpu=memory.used --format=csv,noheader,nounits || echo 999999)" -gt 1000 ]; do
  sleep 60
done && CUDA_VISIBLE_DEVICES=0 python train.py
```

Replace `0` in `-i 0` and `CUDA_VISIBLE_DEVICES=0` with the target GPU index. If an upstream script briefly frees VRAM between stages (for example, between training and evaluation), waiting on its parent `PID` is safer; on shared lab servers, coordinate with teammates before queuing on an occupied GPU.
