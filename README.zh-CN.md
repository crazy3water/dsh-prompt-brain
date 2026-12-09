<p align="center">
  <img src="assets/logo.svg" width="112" alt="Prompt Brain logo" />
</p>

<h1 align="center">Prompt Brain · 提示词库</h1>

<p align="center">
  <strong>把提示词当资产：侧边栏管理、绑定会话，让它在每一轮<em>可见地</em>出现在输入框里。</strong>
</p>

<p align="center">
  <a href="README.md"><img alt="English" src="https://img.shields.io/badge/docs-English-2b6cb0?style=flat-square" /></a>
  <a href="README.zh-CN.md"><img alt="简体中文" src="https://img.shields.io/badge/docs-简体中文-2b6cb0?style=flat-square" /></a>
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/dsh-prompt-brain"><img alt="npm version" src="https://img.shields.io/npm/v/dsh-prompt-brain?style=flat-square&labelColor=2b6cb0" /></a>
  <a href="https://www.npmjs.com/package/dsh-prompt-brain"><img alt="npm downloads" src="https://img.shields.io/npm/dm/dsh-prompt-brain?style=flat-square&labelColor=2b6cb0" /></a>
  <a href="LICENSE"><img alt="license" src="https://img.shields.io/badge/license-MIT-38a169?style=flat-square" /></a>
  <img alt="dsh" src="https://img.shields.io/badge/dsh-%3E%3D0.2.2--rc.1-2b6cb0?style=flat-square" />
  <img alt="node" src="https://img.shields.io/badge/node-%5E22.19%20%7C%7C%20%3E%3D24-3c873a?style=flat-square" />
  <img alt="types" src="https://img.shields.io/badge/typescript-strict-3178c6?style=flat-square" />
  <img alt="tests" src="https://img.shields.io/badge/tests-40%20passing-22c55e?style=flat-square" />
</p>

<p align="center">
  <b>一句话：</b>主会话绑定即自动每轮前置，子智能体绑定即自动首轮注入 + 生命周期补注；按钮只管建立/解除关系，不管每轮触发。
</p>

---

## 目录

- [为什么](#为什么)
- [功能一览](#功能一览)
- [安装](#安装)
- [使用](#使用)
  - [主会话：绑定一次，之后全自动](#主会话绑定一次之后全自动)
  - [子智能体：主智能体主动传递](#子智能体主智能体主动传递)
- [工具](#工具)
- [工作原理](#工作原理)
- [数据结构](#数据结构)
- [配置](#配置)
- [架构](#架构)
- [开发](#开发)
- [分发](#分发)
- [常见问题](#常见问题)
- [参与贡献](#参与贡献)
- [许可证](#许可证)

---

## 为什么

你粘进聊天框的提示词，上下文一压缩就没了；你记在脑子里的提示词，从来没到过智能体手里；你塞进系统提示词的提示词，用户看不见、改不了，也不知道它到底在不在。

**Prompt Brain** 走第三条路：绑定的提示词是**输入框里看得见的一块文本**：

```
┌───────────────────────────────────────────────────────────┐
│  【提示词块 · House rules】                                │
│  Always answer in Chinese. Never invent API endpoints.    │
│  ─────────────────────────────────────────────────────    │
│  我们关于重试策略是怎么定的？                              │
└───────────────────────────────────────────────────────────┘
```

它是普通草稿文本：用户能读、能改、能删。它能在压缩后活下来，因为它每一轮都会重新生成；它不需要插件优先级、不需要 `agent/pre-step`、也不需要改动内核。

## 功能一览

| # | 能力 | 做什么 | 在哪 |
|---|---|---|---|
| ① | **侧边栏提示词库** | 新建 / 编辑 / 删除 / 标签 / 全文搜索（FTS5）/ 活跃与归档视图 / 绑定会话 chips / scope 与状态徽章 | `src/client/panel.tsx` |
| ② | **多会话绑定** | 一条提示词绑多个会话；暂停/恢复、单会话解绑、批量解绑；`inject_mode` 把主会话与子智能体两条路径彻底分开 | `src/host/store.ts` |
| ③ | **显示式每轮前置** | 绑定后每一轮都把提示词块前置进输入框；删掉块会弹出「是否解绑」 | `src/client/dock.tsx` |
| ④ | **主 → 子智能体通道** | 主智能体把提示词写进库并交给子智能体；子智能体**只在首轮**收到一次 | `src/host/tools.ts` |
| ⑤ | **生命周期注入与归档** | 首轮注入、折叠后补注一次、续跑重注入、任务结束自动归档 | `src/host/subagent.ts` |
| ⑥ | **SQLite 持久化与 IPC** | `prompts` / `bindings` / `audit` / `prompts_fts`，WAL 模式、带版本迁移、可导出导入；浏览器端从不碰数据库文件 | `src/host/db.ts`、`src/host/ipc.ts` |

## 安装

### 从 npm

```bash
dsh plugin --profile web add dsh-prompt-brain
```

然后重启 profile，右侧栏会出现 **提示词库** 页签。

### 内网 / 离线安装（无 registry 访问）

发布出去的包**没有任何运行时依赖**——宿主半边只 import Node 内置模块，浏览器半边的 React 由 harness 自己提供。所以内网环境只要搬一个 tarball 过去：

```bash
# 有网机器 —— 二选一：拉已发布的包
npm pack dsh-prompt-brain        # → dsh-prompt-brain-0.1.0.tgz

# …或者从源码打
git clone https://github.com/YOUR_GITHUB_USER/dsh-prompt-brain.git
cd dsh-prompt-brain && npm install && npm pack

# 内网机器
dsh plugin --profile web add ./dsh-prompt-brain-0.1.0.tgz
```

tarball 里已经带编译好的 `lib/` 与 `client/`，安装过程既不下载也不编译。harness
用 `pnpm` 装插件，而 profile 关闭了 peer 自动安装，所以同样不会拉取任何别的东西。

### 从源码

```bash
git clone https://github.com/YOUR_GITHUB_USER/dsh-prompt-brain.git
cd dsh-prompt-brain
npm install
npm run build
dsh plugin --profile web add /absolute/path/to/dsh-prompt-brain
```

> 直接从 Git 目录安装会跑 `prepare`，需要 devDependencies（esbuild），所以 Git 安装要能访问 registry；上面的 tarball 方式不需要。

## 使用

### 主会话：绑定一次，之后全自动

1. 打开 **提示词库** 页签，点 **新建提示词**，填标题、正文、标签、作用域（主会话 / 子智能体）和注入模式。
2. 点 **新建对话**：插件创建会话、绑定提示词并打开它——输入框里已经带上了 `【提示词块 · 标题】`。
3. 之后**每一轮**都以这个块开头，不用再点任何按钮。块就是普通文本，可以直接改。
4. 删掉块，插件会问「已移除绑定提示词，是否解绑？」——**解绑**（默认，写审计）或 **保留**（下一轮继续前置）。

| 注入模式 | 行为 | 适用 |
| --- | --- | --- |
| `main_every_turn`（默认） | 每轮都前置 | 抗上下文压缩最强 |
| `main_first_turn` | 只在首轮前置 | 省 token，短会话 |
| `subagent_lifecycle` | 首轮 + 生命周期补注 | 子智能体 |

### 子智能体：主智能体主动传递

主智能体调用工具：

```jsonc
{
  "tool": "share_prompt_to_subagents",
  "arguments": {
    "title": "代码审查规范",
    "content": "先读测试再改实现……",
    "target_scope": "subagents",   // subagents | all | self
    "archive_policy": "manual"      // manual | on_task_end
  }
}
```

工具返回 `prompt_id`。子智能体的**首轮**输入里就有这条提示词；后续轮次不重复；没有命中 scope 的子智能体拿不到。`archive_policy: "on_task_end"` 会在任务结束时自动归档。

## 工具

| 工具 | 参数 | 返回 |
| --- | --- | --- |
| `share_prompt_to_subagents` | `title`、`content`、`target_scope?`、`archive_policy?`、`tags?` | `{ prompt_id, title, scope, target, inject_mode, archive_policy }` |
| `archive_prompt` | `prompt_id`、`reason?` | `{ prompt_id, archived, title }` |
| `list_prompt_library` | `query?`、`scope?`、`include_archived?` | `{ prompts: [...] }` |

每次调用都会带 actor 和 reason 写进审计表。

## 工作原理

### 主会话：浏览器侧的输入区 dock

```
浏览器                             宿主
──────────────────────────────────────────────────────────────
 面板  ──新建提示词──▶  POST /api/dsh-prompt-brain/create-prompt
       ──新建对话────▶  POST /api/dsh-prompt-brain/create-binding
       ◀──session id──      │
                             │
 dock   ◀──resolve-injections  │  （这个会话绑了哪些提示词？）
        │  insertText(块)
        ▼
     输入框草稿  ══▶  用户发送  ══▶  模型最先看到的是这个块
```

dock 注册在 `conversation.input.dock` 席位上，监听草稿修订号，通过公开的
`inputActions.insertText` / `setDraft` 把缺失的块补到最前面。它不加轮次、
不写消息日志、也不在宿主侧运行。

### 子智能体：宿主侧的生命周期钩子

```
agent/created（source: startup | resume）
        │
        ▼
 resolveSubagentInjections(子会话, 父会话)  ── 子会话 id / 父会话 id / "*"
        │
        ▼
 agent/pre-step  ── 把块前置到本轮第一条用户消息
        │
        ▼
 之后的轮次 ── 不再注入（这��绑定已经注入过了）

 上下文被折叠（compaction/end）
        │
        ▼
 agent/pre-step  ── 只补一句「指回提示」，不重复整段
```

钩子**不增加额外回合**：文本前置到本来就��进入这一轮的消息里，这一轮依然属于父智能体。

## 数据结构

```
$DSH_HOME/storages/prompt-brain/brain.db
```

| 表 | 列 |
| --- | --- |
| `prompts` | `id`、`title`、`content`、`tags`、`status`、`scope`、`inject_mode`、`created_at`、`updated_at` |
| `bindings` | `id`、`prompt_id`、`session_id`、`scope`、`inject_mode`、`active`、`created_at`、`updated_at`、`injected_at`、`lifecycle`、`archive_policy` |
| `audit` | `id`、`prompt_id`、`action`、`actor`、`reason`、`session_id`、`detail`、`created_at` |
| `prompts_fts` | FTS5 虚拟表，覆盖标题 / 正文 / 标签（trigram 分词） |

- WAL 日志 + 5 秒 busy timeout，并发写不会锁死。
- `schema_version` 表 + 只进不退的迁移脚本，老库原地升级。
- `export` / `import` 两个 IPC 路由可整体备份 / 恢复。

## 配置

插件接受一个可选配置对象：

```yaml
- id: prompt-brain
  name: 'dsh-prompt-brain'
  config:
    home: /srv/dsh-home        # 覆盖 $DSH_HOME
    databasePath: /var/lib/prompt-brain.db   # 覆盖数据库文件
```

| 键 | 默认值 | 含义 |
| --- | --- | --- |
| `home` | `$DSH_HOME`（缺省 `~/.dsh`） | 存放目录的上级 harness home |
| `databasePath` | `<home>/storages/prompt-brain/brain.db` | SQLite 文件路径 |

## 架构

```
src/
├── host/                 宿主半边 —— 运行时只依赖 node 内置模块
│   ├── index.ts          插件入口：开库、注册路由 / 工具 / 生命周期
│   ├── db.ts             表结构、WAL、FTS5、迁移
│   ├── store.ts          仓储层（prompts / bindings / audit）
│   ├── ipc.ts            /api/dsh-prompt-brain/* 路由
│   ├── tools.ts          三个面向模型的工具
│   ├── subagent.ts       子智能体生命周期注入
│   ├── schema.ts         JSON Schema 子集 + 参数校验
│   └── paths.ts          $DSH_HOME/storages/prompt-brain
├── client/               浏览器半边
│   ├── index.tsx         注册右侧栏页签类型与输入区 dock
│   ├── panel.tsx         提示词库面板
│   ├── dock.tsx          每轮可见前置
│   ├── api.ts            Host IPC 客户端
│   ├── bus.ts            面板 ↔ dock 的变更通知
│   ├── i18n.ts           自带中英文案
│   └── styles.ts         面板样式
└── shared/
    ├── protocol.ts       线路协议与提示词块文本
    └── injection.ts      「这一轮要不要前置」的纯函数
```

宿主半边运行时**只** import Node 内置模块：装在 profile 里的插件解析不到
`@deepseek-ai/*`，所以那些 import 一律是 `import type`，打包时被擦除。客户端
bundle 唯一的外部依赖是 `react`，由 harness 提供。

## 开发

```bash
npm install
npm run build       # lib/index.js + client/client.js
npm run watch       # 改完自动重建
npm run typecheck   # tsc --noEmit（strict）
npm test            # 构建 + node --test
```

测试覆盖：重启后数据存活、FTS5 搜索、多会话绑定隔离、解绑即时生效、暂停保留绑定、主/子 scope 不串用、工具行为与审计、子智能体首轮 / 不重复 / 续跑 / 折叠补注 / 自动归档、每轮前置的纯函数决策，以及客户端↔宿主的路由契约。

## 分发

### 发布到 npm

```bash
npm publish --access public
```

包里会带上 `lib/`、`client/`、`locale/`、`assets/` 和补丁层；构建由 `prepack` 触发。

> 首次发布前，请把 `package.json` 里的 `YOUR_GITHUB_USER`（`repository`、`bugs`、`homepage`、`funding`）换成你的账号。

### DeepSeek Harness 内置市场（Discover）

DSH 0.2.1+ 会读取**插件市场索引**——一份 *format 1* 的 JSON 文档。发布这样一份
索引，用户在 **Plugins → Discover → Index sources** 里添加它的 URL 就能看到：

```jsonc
{
  "format": 1,
  "title": { "en": "My plugin index", "zh": "我的插件索引" },
  "metadata": { "categories": [], "keywords": [], "labels": [], "sortKeys": {} },
  "plugins": [
    {
      "name": "dsh-prompt-brain",
      "title": { "en": "Prompt Brain", "zh": "提示词库" },
      "description": {
        "en": "A prompt library for the DeepSeek Harness: bind prompts to sessions and let them show up visibly on every turn.",
        "zh": "DeepSeek Harness 的提示词库：把提示词绑定到会话，让它在每一轮可见地出现在输入框里。"
      },
      "homepage": "https://github.com/YOUR_GITHUB_USER/dsh-prompt-brain",
      "repository": { "url": "https://github.com/YOUR_GITHUB_USER/dsh-prompt-brain" },
      "metadata": {
        "category": ["workflow", "tools"],
        "keywords": ["prompt", "prompt-library", "context", "subagent"],
        "labels": [],
        "sortKeys": {}
      },
      "versions": [
        {
          "version": "0.1.0",
          "publishTimestamp": 1794238659,
          "source": { "type": "npm" },
          "engines": { "dsh": ">=0.2.2-rc.1" }
        }
      ]
    }
  ]
}
```

索引格式由
[`@deepseek-ai/dsh-plugin-market-index`](https://www.npmjs.com/package/@deepseek-ai/dsh-plugin-market-index)
校验；把文档放到任意 http(s) 地址，把 URL 填进 DSH 即可。

### dshmarket 可视化市场

[dshmarket](https://dshmarket.com) 背后的清单由
[`awesome-dsh-plugin/awesome-dsh-plugin`](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin)
维护。想被收录，请在**那个仓库**开一个 PR（一条记录即可），站点和市场通常一天内
就会自动收录。（不要往市场应用仓库提 PR，那个仓库只发应用本身。）

## 常见问题

**这个插件会改内核吗？**
不会。它只注册一个右侧栏页签类型、一个输入区 dock 和三个工具。主会话路径**不用**
`agent/pre-step`，不投影系统提示词，也不改插件优先级。

**主会话真的是每一轮都注入吗？**
是。库一变，dock 就重新核对绑定，把缺的前置到最前面。发送后草稿被清空，下一轮
块会重新出现。

**用户把块删了会怎样？**
插件会问「已移除绑定提示词，是否解绑？」**解绑**（默认）会删除绑定并写审计；
**保留**则不动绑定，下一轮块会回来。

**为什么宿主半边不用 `@deepseek-ai/dsh-tools` 的 `defineTool`？**
装在 profile 里的插件运行时解析不到这个包。`defineTool` 提供的 schema 处理在
`src/host/schema.ts` 里自己实现了一遍，于是发布出去的包**零运行时依赖**。

**数据能直接删吗？**
整个库就是一个 SQLite 文件。停掉 profile，删掉
`$DSH_HOME/storages/prompt-brain/brain.db`，再启动即可。

## 参与贡献

欢迎提 issue 和 PR：
[issue tracker](https://github.com/YOUR_GITHUB_USER/dsh-prompt-brain/issues)。

```bash
git clone https://github.com/YOUR_GITHUB_USER/dsh-prompt-brain.git
cd dsh-prompt-brain
npm install
npm run typecheck && npm test
```

请保持宿主半边没有运行时依赖，并给每个行为改动配一个测试。

## 许可证

[MIT](./LICENSE) © dsh-prompt-brain contributors

[English](./README.md) | [简体中文](./README.zh-CN.md)
