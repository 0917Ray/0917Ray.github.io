---
layout: post
title: "Command-line reference"
description: "A practical reference for tmux, everyday terminal commands, relay tasks, and remote GPUs with Google Colab CLI."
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

## Remote GPUs with Google Colab CLI

With the official [`google-colab-cli`](https://github.com/googlecolab/google-colab-cli), you can provision cloud Colab GPUs (`T4`, `L4`, `A100`, `H100`) and TPUs directly from a local laptop or headless Linux server terminal—no browser Notebook UI and no GCP VM quota approval required. The remote `/content` workspace provides ~200+ GB of disk space, high-speed network bandwidth, and preinstalled CUDA `PyTorch`, `torchvision`, `scipy`, `matplotlib`, and `tqdm`.

### Installation and authentication

Install the CLI in an isolated tool environment so it does not conflict with your project's Conda environment:

```bash
# Option A: Isolated install via uv (recommended)
uv tool install google-colab-cli

# Option B: Dedicated virtual environment
python3 -m venv ~/.colab-cli-venv
~/.colab-cli-venv/bin/pip install -U pip google-colab-cli
ln -sf ~/.colab-cli-venv/bin/colab ~/.local/bin/colab
```

Choose the authentication mode matching your machine:

- **Local machine (with browser)**: Uses OAuth2 by default. Running `colab whoami` opens the browser login flow once and caches credentials in your system keyring.
- **Headless Linux server (over SSH)**: Generate Application Default Credentials (ADC) via `gcloud` with the four scopes required by Colab, then pass `--auth=adc`:

```bash
gcloud auth application-default login --no-launch-browser \
  --scopes=openid,https://www.googleapis.com/auth/cloud-platform,https://www.googleapis.com/auth/userinfo.email,https://www.googleapis.com/auth/colaboratory

# Optional alias in ~/.bashrc so every colab command uses ADC automatically
echo "alias colab='colab --auth=adc'" >> ~/.bashrc && source ~/.bashrc
```

Verify your compute unit balance and active sessions before starting (when idle, `Usage rate` should be `0.00/hr` and `Active assignments` should be `0`):

```bash
colab whoami             # Show the authenticated Google account
colab usage              # Check compute unit balance and hourly burn rate
colab sessions           # List all active remote sessions
```

### Accelerators and core commands

- **GPUs (`--gpu`)**: `T4` (~1.3 units/hr, widest availability for debugging and standard evals), `L4` (~3–5 units/hr), `G4`, `A100` (~11–15 units/hr; combine with `--high-mem` for high-RAM runtimes), `H100` (~18+ units/hr).
- **TPUs (`--tpu`)**: `V5E1`, `V6E1`.

When a high-demand GPU is out of stock, `colab new` retries 3 times with exponential backoff (~70 seconds) before returning `HTTP 503`. Set `COLAB_CLI_ASSIGN_RETRIES=0` to fail fast in a few seconds when probing availability:

```bash
COLAB_CLI_ASSIGN_RETRIES=0 colab new -s exp1 --gpu L4
```

If it returns `503` immediately, switch to `--gpu T4` or `--gpu A100`.

| Purpose | Command |
| --- | --- |
| Check compute unit balance and burn rate | `colab usage` |
| List all active remote sessions | `colab sessions` |
| Show hardware specs and status of a session | `colab status -s exp1` |
| Provision a persistent GPU session (always name with `-s`) | `colab new -s exp1 --gpu T4` |
| List remote directory contents | `colab ls -s exp1 /content` |
| Upload a local file to `/content` | `colab upload -s exp1 ./code.tar.gz /content/code.tar.gz` |
| Download results from Colab to local machine | `colab download -s exp1 /content/results.tar.gz ./results.tar.gz` |
| Restart the remote Python kernel (keeps `/content` files) | `colab restart-kernel -s exp1` |
| **Stop and release a session (stops billing)** | **`colab stop -s exp1`** |
| **Force-stop all active sessions under your account** | **`colab stop --all`** |

**Billing warning**: A persistent session created with `colab new` **continues burning compute units every hour even while idle** until `colab stop` is executed. Always run `colab stop` right after downloading your outputs and verify `Usage rate: 0.00/hr` with `colab usage`.

### Three execution workflows

#### 1. Ephemeral single-script run (`colab run`)

Best for running a standalone Python script on a cloud GPU and collecting stdout. `colab run` automatically **provisions a runtime → forwards CLI arguments → tears down the VM on completion or error**:

```bash
# Pass --timeout 0 for long silent computations (default idle timeout is 30s without output)
colab run --gpu T4 --timeout 0 train.py --epochs 20 --lr 1e-4
```

#### 2. Multi-file repository workflow (`colab new` + `colab exec`)

For multi-directory research repositories, the fastest pattern is **upload a tiny code-only tarball → reuse Colab's preinstalled CUDA PyTorch and pull datasets over Google's fast network → tar and download `runs/` → immediately stop the VM**:

1. **Start a named GPU session**
   ```bash
   colab new -s exp1 --gpu T4
   colab status -s exp1
   ```
2. **Archive and upload source code only (excluding heavy local datasets and old `runs/`)**
   ```bash
   cd /path/to/project
   tar -czf /tmp/code.tar.gz \
     --exclude='.git' \
     --exclude='__pycache__' \
     --exclude='data/*' \
     --exclude='models/*' \
     --exclude='runs/*' \
     .
   colab upload -s exp1 /tmp/code.tar.gz /content/code.tar.gz
   ```
3. **Unpack code, install only lightweight missing packages, and prepare data remotely**
   ```bash
   colab exec -s exp1 --timeout 0 << 'PY'
   import subprocess

   def sh(cmd: str):
       print(f"+ {cmd}", flush=True)
       subprocess.run(cmd, shell=True, check=True)

   sh("mkdir -p /content/project && tar -xzf /content/code.tar.gz -C /content/project")
   sh("python3 -m pip install -q ftfy regex gdown pyarrow")
   sh("cd /content/project && python3 -m pip install -q --no-build-isolation --no-deps -e .")
   sh("cd /content/project && python3 scripts/prepare_data.py")
   PY
   ```
4. **Run the experiment on the remote GPU and archive outputs**
   ```bash
   colab exec -s exp1 --timeout 0 << 'PY'
   import subprocess
   subprocess.run(
       "cd /content/project && "
       "python3 scripts/run_eval.py --config configs/exp.yaml --devices cuda:0 && "
       "tar -czf /content/results.tar.gz runs reports",
       shell=True,
       check=True,
   )
   PY
   ```
5. **Download results locally and immediately release the GPU**
   ```bash
   colab download -s exp1 /content/results.tar.gz /tmp/results.tar.gz
   tar -xzvf /tmp/results.tar.gz -C /path/to/project

   colab stop -s exp1
   colab usage              # Confirm Usage rate is back to 0.00/hr
   ```

#### 3. Interactive remote shell (`colab ssh`)

To debug interactively in a real Bash shell inside `/content`, use `colab ssh`. Note that Colab's SSH endpoint requires an **`ed25519` or `ecdsa` SSH key** (legacy `id_rsa` keys are rejected):

```bash
# Generate an ed25519 key once if you do not already have one
[ -f ~/.ssh/id_ed25519 ] || ssh-keygen -t ed25519 -f ~/.ssh/id_ed25519 -N ""

colab ssh -s exp1 -- nvidia-smi   # Run a single shell command remotely
colab ssh -s exp1                 # Open an interactive Bash shell in /content
```

Exiting `colab ssh` (`exit`) **only closes the shell connection and does not stop the VM**; run `colab stop -s exp1` when finished.

### Ephemeral storage and credential refresh

- **Disk does not persist across sessions**: Stopping a session (`colab stop`) or hitting Colab's maximum session lifetime (typically up to 24 hours) wipes `/content`. Always `colab download` your results before stopping; to reuse large dataset archives across sessions, mount Google Drive to `/content/drive` with `colab drivemount -s exp1` in an interactive terminal.
- **Refreshing expired headless credentials**: If a headless server later returns `401` or `403`, re-run the `gcloud auth application-default login --no-launch-browser --scopes=...` command above to refresh your ADC token.
