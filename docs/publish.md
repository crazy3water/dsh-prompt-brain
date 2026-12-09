# 发布清单

发布 `dsh-prompt-brain` 到 npm，并让它出现在 DSH 的两个市场里。

## 一、发布前必须改的一处

`package.json` 里有 4 处占位符 `YOUR_GITHUB_USER`，都要换成你的 GitHub 用户名：

| 字段 | 当前值 |
| --- | --- |
| `repository.url` | `git+https://github.com/YOUR_GITHUB_USER/dsh-prompt-brain.git` |
| `bugs.url` | `https://github.com/YOUR_GITHUB_USER/dsh-prompt-brain/issues` |
| `homepage` | `https://github.com/YOUR_GITHUB_USER/dsh-prompt-brain#readme` |
| `funding.url` | `https://github.com/sponsors/YOUR_GITHUB_USER` |

两个 README 的「从源码安装」段落和 `docs/market-entry.json` 里也有同一处。

## 二、GitHub

```bash
git remote add origin https://github.com/<you>/dsh-prompt-brain.git
git push -u origin main
```

建议在仓库里放一段 30 秒录屏（面板 → 绑定 → 下一轮自动出现块 → 删掉它 → 弹窗），
这是 README 里唯一缺的东西。

## 三、npm

```bash
npm login                      # 需要你自己的账号，机器上目前没有登录态
npm run build                  # prepack 也会跑，但先跑一次更保险
npm test                       # 65 个测试
npm publish --dry-run          # 看一眼要发出去的文件
npm publish
```

`npm publish --dry-run` 的输出（2026-12-09）：

```
17 files, 319.4 kB packed, 1.7 MB unpacked
CHANGELOG.md  CONTRIBUTING.md  LICENSE  README.md  README.zh-CN.md
assets/logo.svg  client/client.js  client/client.js.map  cordis.patch.yml
docs/architecture.md  docs/market-entry.json  docs/market.md
lib/index.js  lib/index.js.map  locale/en.json  locale/zh.json  package.json
```

包名 `dsh-prompt-brain` 在 npm 上还没被占用 ✓。

## 四、离线内网（不用 npm）

```bash
npm pack                       # → dsh-prompt-brain-0.1.0.tgz
# 把这个文件带进内网
dsh plugin --profile web add ./dsh-prompt-brain-0.1.0.tgz
```

**已验证**：在 registry 完全不可达的情况下 `npm install ./dsh-prompt-brain-0.1.0.tgz`
成功，node_modules 里只有插件自己——没有 `@deepseek-ai/*`，没有 `react`，**零运行时依赖** ✓。

## 五、进入两个市场（一个 PR）

`awesome-dsh-plugin/awesome-dsh-plugin` 既是 dshmarket 可视化市场的策展清单，
也是 npm 包 `dsh-plugin-catalog` 的发布源（DSH 内置 Discover 索引读它），
**所以一个 PR 同时进两个渠道**，CI 自动发布，通常一天内生效。

1. Fork `github.com/awesome-dsh-plugin/awesome-dsh-plugin`
2. 把 `docs/market-entry.json` 里的一条记录按仓库的格式加进清单
3. 提 PR（备注里写上 npm 包名和仓库地址）

dshmarket 的 README 明确写着：要上榜请去**那个**仓库提，不要往市场应用仓库提。

## 六、发布后

- 把 `docs/market-entry.json` 里的 `publishTimestamp` 换成真实发布时间戳（秒）
- README 顶部的 npm badge 会自动开始显示下载量
- 有用户反馈就在仓库的 Discussions / Issues 里回
