# 发布清单

发布 `dsh-prompt-brain` 到 npm，并让它出现在 DSH 的两个市场里。

## 一、仓库侧：已经就绪的部分

`package.json` 里的仓库地址都是你自己的，不用改：

| 字段 | 当前值 |
| --- | --- |
| `repository.url` | `git+https://github.com/crazy3water/dsh-prompt-brain.git` |
| `bugs.url` | `https://github.com/crazy3water/dsh-prompt-brain/issues` |
| `homepage` | `https://github.com/crazy3water/dsh-prompt-brain#readme` |
| `funding.url` | `https://github.com/sponsors/crazy3water` |

两个 README 的「从源码安装」段落和 `docs/market-entry.json` 里也是同一个地址。

还要做的三件事：

1. **加 topic**：GitHub 仓库页 → Settings → Topics → 加 `dsh-plugin`。
   策展清单要求仓库带这个 topic。
2. **图标**：`assets/icon-180.png` 已由 `node scripts/render-icon.mjs` 从
   `assets/logo.svg` 生成并提交，市场卡片用位图，不收 SVG。
3. **等仓库满 1 天**：仓库创建于 2026-12-09 23:10（北京时间），CI 的仓库年龄检查
   要到 **2026-12-10 23:10 之后**才过。它是快照，过期自动重跑，不用推空提交。

截图也已经做好：`node scripts/screenshot.mjs` 会用真实的面板组件渲染出
`assets/screenshot-library.png`、`assets/screenshot-editor.png`、
`assets/screenshot-composer.png`，并写出仓库根目录的 `screenshots.json`
（市场详情页就是从这里读截图的，1–8 张，路径相对该文件）。

## 二、npm

机器上 `~/.npmrc` 里已经有 `//registry.npmjs.org/:_authToken`，账号是 `watery3`，
但默认 registry 被改成了 npmmirror，所以发布要显式指回官方源：

```bash
npm_config_cache=/tmp/npm-cache npm publish --dry-run --registry=https://registry.npmjs.org/   # 看一眼要发出去的文件
npm_config_cache=/tmp/npm-cache npm publish --registry=https://registry.npmjs.org/
```

`~/.npm` 缓存目录是只读的，所以要带上 `npm_config_cache`（否则 publish 会失败）。
换成你自己的账号时，先 `npm login --registry=https://registry.npmjs.org/`。

**发完先验产物再提 PR**，因为维护者会拿 registry 对照条目：

```bash
npm view dsh-prompt-brain dist-tags.latest dist.tarball --registry=https://registry.npmjs.org/
curl -sI "$(npm view dsh-prompt-brain dist.tarball --registry=https://registry.npmjs.org/)" | head -1
```

新包名第一次 publish 可能只落一个 `0.0.0-stage` 占位，或者版本已注册但 tarball
几分钟后才可下载。判据是产物：`dist-tags.latest` 等于你的版本 **且** tarball 能下载。

包名 `dsh-prompt-brain` 在 npm 上还没有被占用 ✓（截至发布前查过是 404）。

## 三、离线内网（不用 npm）

```bash
npm pack                       # → dsh-prompt-brain-0.1.0.tgz
# 把这个文件带进内网
dsh plugin --profile web add ./dsh-prompt-brain-0.1.0.tgz
```

**已验证**：在 registry 完全不可达的情况下 `npm install ./dsh-prompt-brain-0.1.0.tgz`
成功，node_modules 里只有插件自己——没有 `@deepseek-ai/*`，没有 `react`，**零运行时依赖** ✓。

## 四、进入两个市场（一个 PR）

`awesome-dsh-plugin/awesome-dsh-plugin` 既是 dshmarket 可视化市场的策展清单，
也是 npm 包 `dsh-plugin-catalog` 的发布源（DSH 内置 Discover 索引读它），
**所以一个 PR 同时进两个渠道**，CI 自动发布，通常一天内生效。

投稿就是**一个文件**：`data/plugins/crazy3water__dsh-prompt-brain.yml`。
本仓库已经备好了模板与正文：

| 文件 | 用途 |
| --- | --- |
| `docs/awesome-entry.yml` | 条目模板，逐字复制成上面那个文件名 |
| `docs/awesome-pr-body.md` | PR 标题、正文与提交前 checklist |
| `scripts/publish-to-market.sh` | 克隆清单仓库 → 写入条目 → 建分支 → 推 fork |

流程：

```bash
# 1. 在浏览器里 fork：github.com/awesome-dsh-plugin/awesome-dsh-plugin
# 2. 建分支并推到你自己的 fork
scripts/publish-to-market.sh --fork git@github.com:crazy3water/awesome-dsh-plugin.git
# 3. 打开脚本打印的 compare 链接，粘贴 docs/awesome-pr-body.md 里的正文
```

dshmarket 的 README 明确写着：要上榜请去**那个**仓库提，不要往市场应用仓库提。

注意：`docs/market-entry.json` 是 **DSH 内置 Discover 索引**的条目格式（format 1），
和策展清单的 YAML 是两套东西，别把 JSON 当成投稿文件。

## 五、当前状态（2026-12-10）

| 事项 | 状态 |
| --- | --- |
| npm 包 | ✅ `dsh-prompt-brain@0.1.1` 已发布，`dist-tags.latest = 0.1.1`，tarball 可下载 |
| 产物校验 | ✅ tarball 28 个文件，含 `screenshots.json`、两个图标、两份 DETAIL |
| 离线安装 | ✅ `npm install ./dsh-prompt-brain-0.1.1.tgz` 只装一个包，零运行时依赖 |
| GitHub 仓库 | ✅ 已推送，`main` = `v0.1.1` |
| 图标 / 截图的 raw 链接 | ✅ `raw.githubusercontent.com/crazy3water/dsh-prompt-brain/main/...` 返回 200 |
| 仓库 topic | ⬜ 还需要在 Settings → Topics 加 `dsh-plugin` |
| 策展清单 PR | ⬜ 需要在网页端 fork `awesome-dsh-plugin/awesome-dsh-plugin` 后提 PR |

`docs/market-entry.json` 里的 `publishTimestamp` 已经写成 0.1.1 的真实发布时间
（1796836539 = 2026-12-09T17:15:39Z）。

剩下的只有策展清单那一步：fork → 跑 `scripts/publish-to-market.sh` → 开 PR。
CI 会校验仓库年龄（创建满 1 天：2026-12-10 23:10 之后）、npm 上有对应版本、
以及仓库带 `dsh-plugin` topic。

- README 顶部的 npm badge 会自动开始显示下载量
- 有用户反馈就在仓库的 Discussions / Issues 里回
