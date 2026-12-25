---
layout: post
author_profile: false
title: "命令行速查"
description: "tmux、日常终端命令、挂接力任务与 Google Colab CLI 远程调卡速查。"
permalink: /posts/command-line/zh/
date: 2026-10-28 00:00:00 +0800
updated: 2026-12-25
tags: [Tools]
lang: zh-CN
translation_key: command-line
---

## tmux 基本用法

使用 tmux 在 SSH 断开后保留终端会话。在服务器上执行以下命令：

```bash
tmux new -s train        # 创建名为 train 的会话
tmux ls                  # 列出会话
tmux attach -t train     # 恢复会话
tmux kill-session -t train  # 删除名为 train 的会话
```

将 `train` 替换为 `tmux ls` 中显示的会话名称。删除会话会关闭其中的所有窗口和窗格，并终止其中运行的任务。

使用默认快捷键时，先按 **Ctrl+b**，松开两个键，再按：

| 按键 | 用途 |
| --- | --- |
| `d` | 离开会话，任务继续运行 |
| `c` | 创建新窗口 |
| `n` / `p` | 下一个 / 上一个窗口 |
| `%` / `"` | 左右分屏 / 上下分屏 |
| 方向键 | 切换窗格 |

`exit` 会关闭当前 shell；要保留任务，请按 `Ctrl+b`，松开后再按 `d` 离开会话。

## 日常终端命令

### GPU 监控

```bash
watch -n 1 nvidia-smi    # 每秒刷新 GPU 状态（Ctrl+C 退出）
```

需要 NVIDIA GPU 和可用的驱动。

### Conda 环境

```bash
conda env list           # 列出 Conda 环境
conda activate myenv     # 激活环境（替换 myenv）
conda deactivate         # 退出当前环境
```

使用前需安装 Conda，并在当前 shell 中完成初始化。

### 文件与目录

```bash
pwd                      # 显示当前目录
ls -lah                  # 列出文件，包含隐藏文件
cd /path/to/project      # 切换目录
cd ..                    # 回到上一级目录
```

### 脚本与日志

```bash
python train.py          # 运行 Python 脚本
tail -f train.log        # 持续查看日志（Ctrl+C 退出）
```

### 进程管理

```bash
ps -u "$USER" -f         # 查看自己的进程及 PID
ps -ww -fp PID           # 查看指定 PID 的所属用户与完整命令行
pgrep -af 'train.py'     # 按脚本名称查找进程
top                      # 查看进程（P：CPU，M：内存，q：退出）
htop                     # 交互式进程查看（F3：搜索，F6：排序，F10：退出）
kill PID                 # 请求终止进程（将 PID 替换为进程编号）
kill -9 PID              # 仅在普通 kill 无效时强制终止
```

将 `PID` 替换为具体进程编号（例如从 `nvidia-smi` 或 `top` 中看到的编号）。`-ww` 用于避免长参数被截断；若只需输出命令行本身，可用 `ps -ww -p PID -o args=`，在 Linux 上也可用 `tr '\0' ' ' < /proc/PID/cmdline; echo`。

在 `top` 中使用大写 `P` 或 `M`（Shift+p / Shift+m）。在 `htop` 中用方向键选择进程，按 `F9` 打开发送信号菜单。`htop` 可能需要额外安装。

使用 `kill` 前先核对 PID 和对应命令。强制终止会跳过程序的清理步骤。

## 挂接力任务

让下一个实验在前一个任务结束或 GPU 空出后自动接续启动。以下命令均应在 **`tmux` 会话中**执行（先 `cd` 到项目目录并激活所需 Conda 环境），启动等待后再按 `Ctrl+b`、`d` 放到后台；若在普通 SSH 窗口中挂起等待，断开连接后等待本身也会被终止。

### 启动前串联多个任务

任务尚未开始时，直接在一条命令或脚本中排好执行顺序：

```bash
python train.py && python eval.py        # 仅在前一个任务成功（退出码 0）时继续
python exp1.py; python exp2.py           # 无论前一个成功或报错，跑完都继续下一个
bash run_queue.sh > queue.log 2>&1       # 批量执行队列脚本并保存完整日志
```

有前后依赖（如先训练后评测）用 `&&`；多组互不依赖的消融或随机种子实验用 `;`，避免某一组报错中断整晚队列。若使用 `.sh` 队列脚本，运行期间不要直接修改正在执行的脚本文件（Bash 按字节偏移逐行读取，中途改写容易导致后续命令错位）。

### 等已运行的任务（指定 PID）结束后接力

当第一个任务已经在运行、启动时忘了加 `&&` 时，可在 `tmux` 的新窗口或新窗格中监听它的 `PID`，等其退出后立即启动下一个任务：

```bash
# Linux 推荐（GNU tail）：阻塞等待任意 PID 退出后立即接力
tail --pid=PID -f /dev/null && python train_next.py

# 通用轮询（Linux / macOS 均可用）：每 30 秒检查一次 PID 是否仍在运行
while ps -p PID >/dev/null 2>&1; do sleep 30; done && python train_next.py
```

先用 `nvidia-smi`、`pgrep -af` 或 `ps -ww -fp PID` 核对目标 `PID`。Shell 内置的 `wait PID` 只能等待**当前终端自己启动**的后台子进程；跨 `tmux` 窗格、跨 SSH 会话或等待其他进程释放资源时，应使用上面两种方式。注意这两种方式只检测 `PID` **已退出**（不区分正常完成还是报错崩溃）；若下一阶段依赖上一阶段产出的权重文件，可加上文件存在性检查：

```bash
tail --pid=PID -f /dev/null && [ -f outputs/final.pt ] && python eval.py
```

### 等指定 GPU 显存空闲后接力

如果前序任务包含多个子进程，或只想等某张显卡（如 `0` 号卡）已用显存降到阈值（如 `1000` MiB）以下再自动启动：

```bash
while [ "$(nvidia-smi -i 0 --query-gpu=memory.used --format=csv,noheader,nounits || echo 999999)" -gt 1000 ]; do
  sleep 60
done && CUDA_VISIBLE_DEVICES=0 python train.py
```

将 `-i 0` 和 `CUDA_VISIBLE_DEVICES=0` 中的 `0` 替换为目标卡号。若前序脚本在阶段切换（如训练切评测）之间有短暂释放显存的空窗，优先按其主进程 `PID` 接力更稳妥；多人共用服务器时请先与同组同学确认排卡安排。

## Google Colab CLI 远程 GPU 调卡

通过官方 [`google-colab-cli`](https://github.com/googlecolab/google-colab-cli)，无需打开浏览器 Notebook，也无需申请 GCP 虚拟机配额，即可直接从本地电脑或无界面 Linux 服务器终端按需拉起云端 Colab GPU（`T4` / `L4` / `A100` / `H100`）运行实验。远端默认工作目录 `/content` 提供约 200+ GB 可用空间与高速网络带宽，并已预装好 GPU 版 `PyTorch`、`torchvision`、`scipy`、`matplotlib`、`tqdm` 等常用科学计算库。

### 安装与登录认证

建议将 CLI 安装在独立工具环境中，避免污染具体科研项目的 Conda 环境：

```bash
# 方式 A：使用 uv 独立安装（推荐）
uv tool install google-colab-cli

# 方式 B：使用独立虚拟环境安装
python3 -m venv ~/.colab-cli-venv
~/.colab-cli-venv/bin/pip install -U pip google-colab-cli
ln -sf ~/.colab-cli-venv/bin/colab ~/.local/bin/colab
```

根据终端所在机器选择认证方式：

- **本地电脑（有浏览器）**：默认使用 OAuth2，首次执行 `colab whoami` 时按提示在浏览器完成授权，凭据会缓存在系统钥匙串中。
- **远程 Linux 服务器（无图形界面 SSH）**：使用 Google Cloud SDK 生成包含 `colaboratory` 权限的 ADC 凭据，并在调用时指定 `--auth=adc`：

```bash
gcloud auth application-default login --no-launch-browser \
  --scopes=openid,https://www.googleapis.com/auth/cloud-platform,https://www.googleapis.com/auth/userinfo.email,https://www.googleapis.com/auth/colaboratory

# 写入 ~/.bashrc 后即可直接使用 colab 命令
echo "alias colab='colab --auth=adc'" >> ~/.bashrc && source ~/.bashrc
```

使用前先自检账号余额与活跃会话（闲置状态下应显示 `Usage rate: 0.00/hr`、`Active assignments: 0`）：

```bash
colab whoami             # 查看当前授权账号
colab usage              # 查看剩余计算单元与每小时实时扣费率
colab sessions           # 查看名下所有活跃云端会话
```

### 卡型选择与核心管理命令

- **GPU（`--gpu`）**：`T4`（约 1.3 单元/小时，库存最充足，适合调试与常规评测）、`L4`（约 3~5 单元/小时）、`G4`、`A100`（约 11~15 单元/小时，可加 `--high-mem` 申请高内存机型）、`H100`（约 18+ 单元/小时）。
- **TPU（`--tpu`）**：`V5E1`、`V6E1`。

热门卡型在高峰期缺货时，`colab new` 默认会指数退避重试 3 次（约等待 70 秒）后才返回 `HTTP 503`。若想在几秒内快速探测某张卡是否有货，可临时关闭自动重试：

```bash
COLAB_CLI_ASSIGN_RETRIES=0 colab new -s exp1 --gpu L4
```

若秒报 `503`，直接换用 `--gpu T4` 或 `--gpu A100` 即可。

| 用途 | 命令 |
| --- | --- |
| 查看余额与每小时扣费率 | `colab usage` |
| 查看所有远端活跃会话 | `colab sessions` |
| 查看会话硬件规格与状态 | `colab status -s exp1` |
| 创建持久 GPU 会话（建议固定加 `-s` 命名） | `colab new -s exp1 --gpu T4` |
| 查看远端目录内容 | `colab ls -s exp1 /content` |
| 上传本地文件到远端 `/content` | `colab upload -s exp1 ./code.tar.gz /content/code.tar.gz` |
| 从远端下载结果文件回本地 | `colab download -s exp1 /content/results.tar.gz ./results.tar.gz` |
| 重启远端 Python 内核（保留 `/content` 磁盘文件） | `colab restart-kernel -s exp1` |
| **停止并释放指定会话（停止扣计算单元）** | **`colab stop -s exp1`** |
| **一键强制关停名下所有活跃会话** | **`colab stop --all`** |

**扣费提醒**：`colab new` 创建的会话只要未执行 `colab stop`，**即使空闲也会按小时持续消耗计算单元**。每次实验结束拉回结果后，务必执行 `colab stop` 并用 `colab usage` 确认扣费率归零（`Usage rate: 0.00/hr`）。

### 三种常用运行模式

#### 1. 单脚本即开即算即销毁（`colab run`）

适合把单个独立 Python 脚本丢上云端 GPU 跑完直接拿输出。`colab run` 会自动完成**开卡 → 透传参数运行 → 结束或报错后自动销毁释放机器**：

```bash
# 长时间无打印输出的任务务必加 --timeout 0（默认静默 30 秒会判定空闲超时）
colab run --gpu T4 --timeout 0 train.py --epochs 20 --lr 1e-4
```

#### 2. 多文件仓库标准五步流（`colab new` + `colab exec`）

对于包含多个子目录的完整实验仓库，推荐 **“本地只传几 MB 纯代码骨架 → 云端复用预装 PyTorch 并高速拉数据 → 打包拉回 `runs/` → 立即销卡”**：

1. **拉起持久 GPU 会话**
   ```bash
   colab new -s exp1 --gpu T4
   colab status -s exp1
   ```
2. **排除本地大体积数据与历史输出，仅打包上传代码骨架**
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
3. **在远端解压代码、补装轻量依赖并准备数据**（直接复用云端已有的 CUDA PyTorch，无需重装数 GB 底座）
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
4. **在远端 GPU 上运行实验并打包结果目录**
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
5. **拉回实验产物并立即关停释放 GPU**
   ```bash
   colab download -s exp1 /content/results.tar.gz /tmp/results.tar.gz
   tar -xzvf /tmp/results.tar.gz -C /path/to/project

   colab stop -s exp1
   colab usage              # 确认 Usage rate 回到 0.00/hr
   ```

#### 3. 直连远端交互式终端（`colab ssh`）

需要像登录普通 Linux 服务器一样进入远端 `/content` 交互式调试时，可使用 `colab ssh`。服务端要求本机具备 **`ed25519` 或 `ecdsa` SSH 密钥**（不支持旧版 `id_rsa`）：

```bash
# 若本机尚无 ed25519 密钥，先生成一次
[ -f ~/.ssh/id_ed25519 ] || ssh-keygen -t ed25519 -f ~/.ssh/id_ed25519 -N ""

colab ssh -s exp1 -- nvidia-smi   # 在远端会话执行单条 Shell 命令
colab ssh -s exp1                 # 进入远端 /content 交互式 Bash 终端
```

注意退出 `colab ssh`（`exit`）**仅断开终端连接，不会关停虚拟机**；用完后仍需执行 `colab stop -s exp1`。

### 磁盘生命周期与凭据维护

- **临时磁盘不跨会话保留**：执行 `colab stop` 或单次连续运行达到会话时长上限（通常最长 24 小时）被回收后，远端 `/content` 会被清空。务必在关停前先用 `colab download` 拉回实验结果；若需跨会话复用大体积数据集压缩包，可在交互环境下执行 `colab drivemount -s exp1` 将 Google Drive 挂载至 `/content/drive`。
- **刷新过期凭据**：无界面服务器上若后续遇到 `401` / `403` 授权过期报错，重新执行一次上方的 `gcloud auth application-default login --no-launch-browser --scopes=...` 即可刷新 ADC 凭据。
