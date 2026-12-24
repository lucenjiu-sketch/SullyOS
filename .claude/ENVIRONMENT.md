# 开发环境、构建、测试与部署（ENVIRONMENT）

本项目可能在不同开发环境间切换（当前常用 **Windows 本地环境**；历史前期在手机 **Termux / proot Ubuntu** 维护）。不同环境的命令与限制互不混用，使用前先核对当前终端类型。

---

## 一、通用原则（所有环境适用）

1. **包管理器统一用 `pnpm`**（仓库锁文件为 `pnpm-lock.yaml`），不混用 `npm` / `yarn`；装依赖用 `pnpm install --frozen-lockfile`。
2. **单一可信工作副本**：动手前确认当前工作目录与分支，不在多个平行目录之间手工搬运半成品。历史上的 `~/push` 仅是移动端 Termux 路径，**不是**所有环境的强制路径。
3. **凭据安全**：绝不把任何 GitHub Token、API Key、签名密码写入文档、代码或直接贴到聊天记录里。
4. **完整构建成功判定**：
   - 构建最后必须看到 `Static cache: NN shell files (... MiB), NNNN versioned resources` 才算真正跑完（`scripts/static-cache-build.ts`）。
   - **本项目不生成 `dist/sw.js`**——缓存清单通过 `define: __STATIC_CACHE_MANIFEST__` 编译内联进 JS，不要去 `dist/` 里找 `sw.js`。
5. **推送规范**：一律写全远端与分支名（如 `git push origin <分支名>`），详见 [RULES.md #13](./RULES.md#13-推送一律写全远端名与分支名原-12)。

---

## 二、Windows 本地环境（当前常用）

### 1. Windows PowerShell 5.1 注意事项
- **不支持 `&&` / `||`**：命令串联用 `;` 并检查 `$LASTEXITCODE` 或 `$?`；**严禁**把 `git checkout` 和 `git reset --hard` 用 `;` 写在同一行（[RULES.md #12](./RULES.md#12-git-checkout-不要与-git-reset---hard-串在同一行原-11)）。
- **常用命令（PowerShell 5.1）**：
  ```powershell
  # 安装依赖（若本机 pnpm 未直接入 PATH，改用 corepack pnpm）
  pnpm install --frozen-lockfile

  # 类型检查与定向单测
  pnpm run typecheck
  pnpm vitest run utils/coloredText.test.ts

  # 构建（常规；若本机遇到 Node 堆内存不足再加 NODE_OPTIONS）
  pnpm exec vite build
  # 低内存/出现 heap out of memory 时：
  $env:NODE_OPTIONS="--max-old-space-size=3072"; pnpm exec vite build

  # 核查 @phosphor-icons/react 图标是否存在（不要用 CommonJS require）
  $iconFile = Get-ChildItem -Path "node_modules/.pnpm" -Recurse -Filter "index.es.js" |
    Where-Object { $_.FullName -like "*@phosphor-icons*react*dist*index.es.js" } |
    Select-Object -First 1 -ExpandProperty FullName
  Select-String -Path $iconFile -Pattern "as 图标名[,}]"
  ```
- **无 POSIX 工具**：没有原生 `grep`/`sed`/`tail` 标志，文本检索用 `Select-String`，看日志尾部用 `Get-Content -Tail 40`，改文件一律用编辑器工具。
- **本地开发端口配置**：上游自 2026-12-24 同步起已取消版本库对 `.claude/launch.json` 的跟踪（加入 `.gitignore`），本地按需运行 `pnpm run dev` 即可。
- **Git Worktree 场景**：若在隔离 worktree 中开发，根目录 `.git` 文件指向主仓库，未提交改动不会自动写回主仓库；切勿直接覆盖主仓库中其他未提交修改。

### 2. Git Bash（Windows）
若使用 Git Bash，可执行 POSIX 语法：
```bash
pnpm vitest run utils/coloredText.test.ts
NODE_OPTIONS="--max-old-space-size=3072" pnpm exec vite build
git grep -l -E '关键词1|关键词2' -- '*.ts' '*.tsx'
```

---

## 三、Termux / proot Ubuntu（历史移动端环境，仅在该环境适用）

以下限制与操作方法**仅适用于手机 Termux / proot Ubuntu + operit 终端环境**，在 Windows 本地环境无需照搬：

1. **历史工作目录**：`~/push`（2026-10-08 已删除旧副本 `/sdcard/Download/sullyos/`，防止多副本推错）。
2. **网络波动与 git 防吊死**：
   - 该环境网络偶尔抽风，`git push/fetch` 可能无报错一直挂死；命令需加 `GIT_TERMINAL_PROMPT=0`、`timeout` 与 `--no-pager`：
     ```bash
     GIT_TERMINAL_PROMPT=0 timeout 120 git --no-pager <子命令> 2>&1 | tail -20
     ```
   - 无 `pkill`，查残留进程用 `ps -ef | grep git`。
   - 卡住时先测外网连通（`timeout 15 curl -s -o /dev/null -w '%{http_code}\n' https://www.baidu.com`，返回 `000` 为断网，DNS 可解析不代表能连）。
3. **凭据机制**：该环境凭据保存在 `/root/.git-credentials`（若报 `could not read Username`，说明 token 失效，需从 operit 环境变量 `GITHUB_TOKEN` 重新写入，**切勿把 token 输出到聊天**）。
4. **终端工具卡死与 heredoc 避坑（原 #13）**：
   - 遇到大量冲突时，对 `pnpm-lock.yaml`（15 万行）或 `worker/amsg/worker.bundle.js` 跑 `git diff` 易卡死终端 → 改用 `git ls-files -u --format='%(path)' | sort -u`。
   - 全量 vitest 日志可达 ~90 万字节，不要整文件读取 → 先 `tail -c 400 <日志>` 取摘要。
   - 长命令超时后旧会话可能持续被占用 → 先发 `echo alive` 探活，无响应则换新 `session_name`。
   - heredoc（`<<'EOF'`）在该终端工具中会吃掉后面串联的命令 → 改用 `printf '%s\n'` 或把确认命令（如 `git log --oneline -1`）单独分步执行。
5. **低内存环境构建与类型检查（原 #14）**：
   - 在移动端/低内存环境下，直接跑 `npx vite build` 易在打印 `✓ built in ...` 后的静态缓存清单阶段 OOM，需显式加 `NODE_OPTIONS="--max-old-space-size=3072"`（属于低内存设备经验参数，Vercel 与高内存机器不受此限）。
   - `npx tsc --noEmit` 在该低内存环境下容易 OOM 跑不完，当时验证以 `vite build` + 单测为准。
6. **图标检查（Bash）**：
   ```bash
   F=$(ls node_modules/.pnpm/@phosphor-icons+react*/node_modules/@phosphor-icons/react/dist/index.es.js)
   grep -c "as 图标名[,}]" "$F"   # 1 = 存在，0 = 不存在
   ```
7. **历史依赖安装偶发提示**：2026-10-22 曾遇到 pnpm `ERR_PNPM_MINIMUM_RELEASE_AGE_VIOLATION`（新发布不满 24 小时的包被策略拦截），后续同步已未再复现；如再次遇到，先核实目标包是否已装入且构建可通过。

---

## 四、条件性排错工具方法

### 1. 核对本地与远端是否真的一致（原 #17）
当 `git rev-list --left-right --count origin/master...master` 出现异常「本地领先大量提交」时，先用不依赖本地缓存快照的命令实查：
```bash
git ls-remote origin master
git rev-parse master
git config --get-all remote.origin.fetch
```
正常应包含 `+refs/heads/*:refs/remotes/origin/*`（2026-11-16 已从单分支配置改回标准值）。

### 2. 需要判断回归来源时的 Worktree 三方对照（原 #15）
当同步上游或改动公共模块出现大批失败、需要证明是上游既有问题还是本地回归时使用：
- **Linux / Git Bash**：
  ```bash
  git worktree add /tmp/wt-before <合并前sha>
  git worktree add /tmp/wt-upstream upstream/master
  ln -sfn "$(pwd)/node_modules" /tmp/wt-before/node_modules
  ln -sfn "$(pwd)/node_modules" /tmp/wt-upstream/node_modules
  # 跑同一批测试对比失败数；查完务必清理：
  git worktree remove --force /tmp/wt-before /tmp/wt-upstream
  ```
- **Windows PowerShell**：在同盘临时目录建 worktree，可用 `cmd /c mklink /J <wt>\node_modules <当前目录>\node_modules` 复用依赖，测完 `git worktree remove --force` 清理（注意先删 junction 再删目录以免误删原 `node_modules`）。

---

## 五、Vercel 部署与真机测试流程

线上地址：`https://sully-os-psi-virid.vercel.app`

### 1. 预览测试（优先方式）
- 推送功能/同步分支后，久通常直接使用 Vercel 的**分支专属预览链接**真机验收（无需切换生产分支）。
- 若 Deployments 列表里看不到新分支，常见两个原因：
  1. 页面顶部默认带 **Environment: Production** 过滤器，把 Preview 滤掉了 → 点掉过滤器；
  2. 该分支未自动触发构建 → 先用 `git ls-remote --heads origin` 核实远端确有分支，再走下方手动新建部署。

### 2. 手动部署新分支（不可对无历史的新分支点 Redeploy）
1. Deployments 页面右上角 `⋯` → **Create Deployment**；
2. Branch / Git Reference 填分支名，核对弹窗里的提交号；
3. 点右下角橙色 **Deploy to Production**（若只有 Preview 按钮，需先按下方路径改生产分支再重做）。

### 3. 修改生产分支（2026-10-27 查实的新路径）
- 路径：**左侧菜单 `Environments` → `Production` → `Branch Tracking` → 改分支名 → Save**。
- **不在**旧版 `Settings → Git`（该入口已迁走）。手机端侧栏被挤出时，可直接把网址末尾 `/deployments` 改成 `/settings/environments`。

### 4. 验收合入后收尾
1. 久真机验收通过并同意 → 合入 `master` 并推 `origin master`；
2. 若曾切换生产分支，改回 `master` → Save，再点一次 **Redeploy**；
3. 出问题可用 **Instant Rollback** 一键回退；
4. **每次部署完都提醒久彻底关闭标签页重开**（不是切后台），清掉 Service Worker 缓存（[RULES.md #15](./RULES.md#15-久报开关没反应--没生效时先排-service-worker-缓存再查代码原-8)）。
