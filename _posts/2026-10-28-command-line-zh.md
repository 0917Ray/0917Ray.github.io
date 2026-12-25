---
layout: post
author_profile: false
title: "命令行速查"
description: "tmux、日常终端命令与挂接力任务的简明参考。"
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
