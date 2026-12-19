# Rednote (小红书) 粉丝数全自动同步方案（Mac + iPhone 双端统一）

本目录实现了 **Mac 浏览器已登录态全自动定时同步（方案 1）** 与 **iPhone 快捷指令离线 OCR / 一键同步（方案 2）**。两端共用同一个 GitHub Actions 工作流（[`.github/workflows/rednote_sync.yml`](../../.github/workflows/rednote_sync.yml)），彻底省去手动填写 Google Sheet 和手动跑本地备份脚本的流程。

---

## 第 0 步：创建 1 个单仓库 GitHub Token（Mac 与 iPhone 共用，1 分钟）

1. 打开 GitHub：**Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**（直达链接：`https://github.com/settings/personal-access-tokens/new`）。
2. 配置如下：
   - **Token name**：`rednote-follower-sync`
   - **Expiration**：建议选 `1 year`（或自定义更长）
   - **Repository access**：勾选 **Only select repositories** → 选择 **`0917Ray/0917Ray.github.io`**
   - **Repository permissions**：
     - **Actions**：设为 **`Read and write`**（必填，用于触发 `workflow_dispatch`）
     - **Contents**：设为 **`Read and write`**（推荐一并勾选，用于下方可选的 Pages 静态重编译 Secret）
3. 点击生成并复制 `github_pat_...` 开头的 Token。
4. **（推荐，10 秒）让每次自动提交同时触发 GitHub Pages 静态构建**：
   - 打开 `https://github.com/0917Ray/0917Ray.github.io/settings/secrets/actions`
   - 新建 Repository secret：名称填 **`REDNOTE_PUSH_TOKEN`**，值粘贴刚才同一个 `github_pat_...`。
   - *注：即便不配这个 Secret，前端也已配置通过 `testingcf.jsdelivr.net` 实时读取 `@main` 分支最新 CSV，国内外均可秒开最新数据；配了之后连同源 HTML 首屏静态指标也会每次自动重编译。*
   - *（可选）若想每天更新时收到飞书推送，可在同一页面添加 `LARK_WEBHOOK_URL`（及可选签名密钥 `LARK_SECRET`，与 `Daily-Paper` 相同）。*

可以先在终端用一行命令测试链路是否畅通：
```bash
GITHUB_PAT="你的github_pat_xxx" bash "tools/rednote-sync/push_count.sh" 3205
```
返回 `Success (HTTP 204)` 即代表云端工作流已打通。

---

## 方案 1：Mac 全自动同步（主力方案，零风控、拿精确个位数）

### 1. 安装 Tampermonkey 脚本（注意开启 Chrome 权限开关！）
1. 在你平时登录小红书创作者中心（`https://creator.xiaohongshu.com`）的浏览器（如 Chrome）中安装 **Tampermonkey（篡改猴）** 扩展。
2. **⚠️ 关键一步（新版 Chrome 必做，否则脚本完全不会运行）**：
   - 在 Chrome 地址栏粘贴并回车打开：`chrome://extensions/` → 打开右上角的 **「开发者模式 (Developer mode)」**。
   - 再点进 Tampermonkey 的 **「详情 (Details)」**（或直达 `chrome://extensions/?id=dhdgffkkebhmkfjojejmpbldmpobfkfo`），往下滑找到 **「允许运行用户脚本 (Allow User Scripts)」** 并**打开**。
3. **一键安装脚本（无需手动复制粘贴，避免保留默认模板头导致 `@match` 失效）**：
   - 直接在装了 Tampermonkey 的浏览器打开下面这个链接，Tampermonkey 会自动弹出安装界面，点击 **「安装 / 重新安装」**：
     `https://raw.githubusercontent.com/0917Ray/0917Ray.github.io/main/tools/rednote-sync/rednote-creator-sync.user.js`
   - *（若手动粘贴，请务必先 `Cmd + A` 全选删空编辑器里自带的默认 `// ==UserScript==` 模板，再粘贴 [`rednote-creator-sync.user.js`](./rednote-creator-sync.user.js) 保存。）*
4. 打开或刷新 `https://creator.xiaohongshu.com/new/home`（若未登录先扫码登录一次）：
   - 首次配置：点击右下角胶囊 **`📕 识别到粉丝 x,xxx · 点击配置 GitHub Token`** 粘贴第 0 步生成的 `github_pat_...`。
   - **人工检阅与矫正后再推送**：当检测到今天尚未同步（或粉丝数有新变化）时，右下角会自动弹出 **「📕 Rednote 粉丝数据人工检阅」** 面板（显示前一次记录对比与涨跌变化）：
     - 若识别无误：直接点击 **`✓ 确认无误，推送更新`**（或按回车）立即推送。
     - 若识别有误或想补填某一天（如昨天 `2026/12/18`）：直接在输入框里**修改粉丝数或日期**后再点 **`✓ 确认无误，推送更新`**。
     - 平时也可随时点击右下角胶囊上的 **`检阅/推送`** 按钮手动打开检阅与矫正面板。

### 2. 开启 macOS `launchd` 每日后台自动定时任务
在终端运行一键安装脚本（如在 Chrome 中装了 Tampermonkey，建议显式指定 `--browser "Google Chrome"`）：

```bash
cd "/Users/ray/Research/Research Things/Personal Website"
bash tools/rednote-sync/install_macos_launchd.sh --browser "Google Chrome"
```

**工作机制**：
- 默认每天 **12:30** 和 **22:30** 各检查一次（若该时间点电脑合盖休眠，macOS 唤醒后会自动补执行）。
- 每次触发时，[`run_daily_sync.sh`](./run_daily_sync.sh) 会**先用 `curl` 检查线上 CSV 是否已经有今天（`YYYY/MM/DD`）的数据**：
  - 如果今天已经同步过（比如你白天自己打开过创作者中心，或者在手机上已经同步过），脚本 **0.2 秒直接静默退出，连浏览器标签页都不会打开**。
  - 如果今天还没记录，会打开 `creator.xiaohongshu.com/new/home?autosync=1` 并弹出右下角 **人工检阅卡片**；你核对（或手动修改）后点击 **`✓ 确认无误，推送更新`**，推送成功后 **1.5 秒自动关闭该标签页**。
- 常用维护命令：
  ```bash
  # 立即强制测试一次后台打开与自动关闭
  bash tools/rednote-sync/install_macos_launchd.sh --browser "Google Chrome" --test

  # 查看运行日志
  tail -n 30 ~/Library/Logs/rednote-sync/sync.log

  # 如需卸载定时任务
  bash tools/rednote-sync/install_macos_launchd.sh --uninstall
  ```

---

## 方案 2：iPhone「快捷指令 (Shortcuts)」离线 OCR 同步（出差不开电脑时使用）

目录中已为你生成并通过 macOS 官方签名的快捷指令文件：[**`Rednote-Follower-Sync.shortcut`**](./Rednote-Follower-Sync.shortcut)（不含任何密钥，导入时会提示你粘贴自己的 GitHub Token）。

### 1. 一键导入到 iPhone（两种方式任选）
- **方式 A（AirDrop 隔空投送）**：在 Finder 中右键 [`Rednote-Follower-Sync.shortcut`](./Rednote-Follower-Sync.shortcut) → **共享 → 隔空投送 (AirDrop)** 发送到你的 iPhone，手机上弹出「添加快捷指令」时粘贴第 0 步的 `github_pat_...` 即可。
- **方式 B（Mac 双击 + iCloud 同步）**：直接在 Mac 上双击 `Rednote-Follower-Sync.shortcut` 导入到 Mac「快捷指令」App，填入 Token 后会通过 iCloud 自动出现在你 iPhone 的「快捷指令」App 中。

### 2. 日常使用与自动化触发设置
这条快捷指令同时支持**三种触发方式**：
1. **在小红书「我」或「创作者中心」页一键无感采集（推荐绑定「轻点背面」或「控制中心」）**：
   - iPhone **设置 → 辅助功能 → 触控 → 轻点背面 → 轻点两下/三下** → 勾选 **`Rednote-Follower-Sync`**（或将它添加到 iOS 下拉控制中心）。
   - 当你在小红书「我」页或「创作者中心」轻点手机背面：自动截屏 → iOS 本地离线提取文字 → **弹出已预填识别结果的确认框**：
     - 识别正确：直接点一下 **「好」** 即可推送到 GitHub；
     - 识别有误：直接在弹窗数字键盘上**修改矫正**后再点 **「好」** 推送；
     - 点 **「取消」** 则放弃本次更新。
2. **「快捷指令 → 自动化」每日提醒或打开小红书触发**：
   - 在 iPhone「快捷指令」App 底部切到 **自动化 → 右上角 `+`**：
     - 可选 **特定时间（如每晚 22:00）** 或 **App（当打开「小红书」时）** → 执行 `Rednote-Follower-Sync`。
3. **不在小红书界面时直接点击快捷指令图标**：
   - 若当前屏幕未识别到「粉丝数」，会自动弹出**纯数字键盘**让你输入数字并一键推送 GitHub。

---

### 附：若需在 iPhone 上纯手动搭建该快捷指令（仅 5 步）
如果你更喜欢自己在 iPhone「快捷指令」里手动新建：
1. **截屏** → 接 **从图像中提取文本**。
2. **匹配文本**：模式填 `(?:(?:粉丝数|总粉丝|粉丝)[\s:：]*(\d{1,3}(?:,\d{3})+|\d{3,9})|(\d{1,3}(?:,\d{3})+|\d{3,9})\s*(?:粉丝数|粉丝))`，再接 **替换文本**（开启正则表达式，将 `[^\d]` 替换为空，得到纯数字变量 `FOLLOWERS`；若无匹配则用 **请求输入（数字）**）。
3. **文本**：
   ```json
   {"ref":"main","inputs":{"followers":"[变量 FOLLOWERS]","source":"iphone-shortcut"}}
   ```
4. **获取 URL 内容**：
   - URL：`https://api.github.com/repos/0917Ray/0917Ray.github.io/actions/workflows/rednote_sync.yml/dispatches`
   - 方法：`POST`
   - 头部：
     - `Accept`: `application/vnd.github+json`
     - `Authorization`: `Bearer 你的github_pat_xxx`
     - `X-GitHub-Api-Version`: `2022-11-28`
     - `Content-Type`: `application/json`
   - 请求体：`文件` → 选择上一步的 **文本**。
5. **显示通知**：`已同步小红书粉丝：[变量 FOLLOWERS]`。
