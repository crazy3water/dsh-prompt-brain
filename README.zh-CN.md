<p align="center">
  <img src="assets/logo.svg" width="112" alt="提示词库 logo" />
</p>

<h1 align="center">提示词库 · Prompt Library</h1>

<p align="center">
  <strong>把一条提示词<b>绑</b>到会话，之后每一轮它都出现在输入框最上面——看得见、改得动、删得掉。</strong>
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
  <img alt="dependencies" src="https://img.shields.io/badge/runtime%20deps-0-38a169?style=flat-square" />
  <img alt="tests" src="https://img.shields.io/badge/tests-70%20passing-22c55e?style=flat-square" />
</p>

<p align="center">
  <img src="assets/screenshot-library.png" width="250" alt="右侧栏里的提示词库" />
  <img src="assets/screenshot-editor.png" width="250" alt="新建提示词" />
  <img src="assets/screenshot-composer.png" width="390" alt="输入框里被绑定的提示词块" />
</p>

---

## 为什么不是「又一个提示词库」

能存提示词的插件不少，但它们其实是三种形态，而提示词库刻意哪一种都不是：

| | **插入器** | **系统提示词注入器** | **提示词库（绑定器）** |
|---|---|---|---|
| 怎么生效 | 你点一下，它塞进草稿 | 自动，注入 system prompt | 你绑一次，之后每轮都在 |
| 你看得见吗 | 看得见——但要点一下 | **看不见** | **看得见，就在输入框里** |
| 你能改吗 | 能 | **不能**（得去改源文件/配置） | **能，直接改草稿** |
| 上下文被压缩后 | 还得再点一次 | 看它自己怎么处理 | **下一轮自己回来** |
| 一次管多个会话 | 点 N 次 | 配 N 遍 | **一条绑多个会话** |

所以承诺很短：

> **绑一次。每轮都在你眼前，压缩之后也还在。**

### 四个别人没做的点

1. **看得见、改得动、删得掉。** 提示词就是你输入框里的普通文本，不是往系统提示词里投影的东西。写到一半发现不对，可以当场改；删掉它，插件会问你「是否解绑」，答案写进审计。
2. **压缩之后自己回来。** 默认策略是「首轮 + 压缩后」：上下文被折叠了，下一轮自动补上——规则在模型上下文里待的时间，恰好等于上下文装得下的时间，不必每轮重复浪费 token。
3. **一条绑多个会话。** 提示词是**绑定**关系，不是开关：一条房规可以同时用在所有项目上，也能只解开某一个会话，或者一次性全解。
4. **子智能体也吃这套规矩。** 主智能体一个工具调用就把提示词交给子智能体；子智能体**首轮**收到一次，折叠后补注一次，任务结束自动归档。

再加上几条生产环境里真正要紧的：数据全在本机（SQLite + FTS5）、**零运行时依赖**（一个 tarball 就能装进内网）、每一次绑定/注入/解绑都进审计日志。

## 你会得到什么

右侧栏多了一个 **提示词库** 页签，你的每条提示词都能搜索、打标签、绑到任意多个会话。

```
┌───────────────────────────────────────────────────────────┐
│  【提示词块 · House rules】                                │
│  Always answer in Chinese. Never invent API endpoints.    │
│  ─────────────────────────────────────────────────────    │
│  我们关于重试策略是怎么定的？                              │
└───────────────────────────────────────────────────────────┘
```

- **一个提示词库** —— 新建、编辑、删除、标签、搜索、归档。
- **一条绑多个会话** —— 到处复用，随时解绑。
- **自动** —— 绑一次，之后不用再点任何按钮。
- **还是你的** —— 块就是普通草稿文本，可以直接改；删掉它，插件会问你要不要解绑。
- **扛得住压缩** —— 折叠之后自动补回来。
- **交给子智能体** —— 主智能体可以把提示词存进库里并传给它的子智能体。

## 安装

### 从 npm

```bash
dsh plugin --profile web add dsh-prompt-brain
```

然后重启 profile、刷新页面，点会话标题旁边的 **列表小图标**，右侧栏就打开了提示词库。

### 内网 / 离线安装

发布出去的包**没有任何运行时依赖**——宿主半边只 import Node 内置模块，浏览器半边的 React 由 harness 自己提供。所以内网环境只要搬一个 tarball 过去：

```bash
# 有网机器
npm pack dsh-prompt-brain        # → dsh-prompt-brain-0.1.0.tgz

# 内网机器
dsh plugin --profile web add ./dsh-prompt-brain-0.1.0.tgz
```

tarball 里已经带编译好的 `lib/` 与 `client/`，安装过程既不下载也不编译。npm 仍会**探测**一次 registry 去问那些可选的 peer 依赖，所以在完全无网的内网上安装会先花约一分钟才出结果——但照样成功，而且不会多装任何东西。

### 从源码

```bash
git clone https://github.com/crazy3water/dsh-prompt-brain.git
cd dsh-prompt-brain && npm install && npm run build
dsh plugin --profile web add /absolute/path/to/dsh-prompt-brain
```

> 从 Git **目录**安装会跑构建，需要能访问 npm；内网机器请用上面的 tarball。

## 使用

### 1 · 建一条提示词

点会话标题旁边的 **列表小图标** 打开右侧栏的 **提示词库**，点 **新建提示词**，填：

| 字段 | 是什么 |
| --- | --- |
| **标题** | 规矩的名字，显示在块里和侧边栏 |
| **正文** | 提示词本体——agent 读到的就是它 |
| **标签** | 逗号分隔，用来搜 |
| **作用域** | *主会话* 还是 *子智能体* |
| **注入模式** | 多久进一次上下文——见下 |

### 2 · 绑上去

每条提示词有三种触达会话的方式：

| 按钮 | 做什么 |
| --- | --- |
| **新建对话** | 建一个会话、绑上提示词并打开它——块已经在输入框里了 |
| **绑定当前会话** | 绑到你正在看的这个会话 |
| **＋** | 绑到你的任意其它会话 |

绑好的会话会以 chip 的形式显示在提示词下面，每个 chip 都能单独解绑，还有一个按钮可以批量解绑。

### 3 · 交给它工作

从现在起，需要它的那一轮它就在输入框里了，你不用按任何东西。

- **改它** —— 就是普通草稿文本，随手改。
- **删它** —— 插件会问「已移除绑定提示词，是否解绑？」**解绑**（默认，写审计）或 **保留**（下一轮继续前置）。
- **暂停** —— 绑定还在，注入停掉；恢复就回来。

### 4 · 子智能体

主智能体一个工具调用就能把提示词交给子智能体：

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

另外两个工具：`archive_prompt(prompt_id, reason)` 和 `list_prompt_library(query?, scope?, include_archived?)`。

## 注入模式

| 模式 | 行为 | 什么时候选 |
| --- | --- | --- |
| **首次 + 压缩后**（默认） | 首轮插入，之后上下文被压缩的那一轮再插入一次 | 想让这条规矩整个会话都生效，但不想每轮重复 |
| **每轮前置** | 每一轮都插入 | agent 老是不遵守，想要最强的抗压缩能力 |
| **仅首轮** | 只插入一次 | 会话很短，想省 token |
| **生命周期** | 子智能体首轮注入，折叠后再补注一次 | 这条提示词是给子智能体用的 |

插件知道你什么时候被压缩过，所以「首次 + 压缩后」的意思是：**这条提示词在上下文装得下的整个期间里都在**——不多，也不少。

## 搜索

搜索框覆盖标题、正文和标签，库大也不卡（SQLite FTS5）。

> 中文用的是 trigram 索引，查询词**至少要三个字**才会命中；一两个字搜不到东西。

## 数据在哪

一个文件，在你自己机器上：

```
$DSH_HOME/storages/prompt-brain/brain.db
```

备份就是复制它。想要可读的快照，可以在面板里导出整个库（提示词 + 绑定 + 审计）。

## 排错

**侧边栏看不到提示词库。** 重启 profile 并刷新页面。状态条显示「宿主已停用」说明宿主半边没起来——把 `enabled` 关掉再开，或看 `logs/dsh-web.log` 里 `prompt-brain:` 开头的行。

**输入框里什么都没有。** 确认提示词是「活跃」状态（不是暂停/归档），并且这个会话确实绑上了——提示词下面的 chip 就是绑定关系。

**明明选了「首次 + 压缩后」，却每轮都出现。** 打开提示词的编辑框看注入模式；**已有的绑定会保持它创建时的模式**。

**插件加载失败。** 日志里出现 `cannot get property "…" without inject` 说明插件自己少声明了一个服务，这不是你能在界面上解决的——把 `logs/dsh-web.log` 里那一行发给我就行。

## 配置

```yaml
- id: prompt-brain
  name: 'dsh-prompt-brain'
  config:
    enabled: false        # 把整个插件关掉
    home: /srv/dsh-home   # 覆盖 $DSH_HOME
```

| 键 | 默认值 | 含义 |
| --- | --- | --- |
| `enabled` | `true` | 设为 `false` 会**完全停用**插件：不注册路由、不注册工具、不挂监听器、不开数据库 |
| `home` | `$DSH_HOME` | 存放目录的上级 harness home |
| `databasePath` | `<home>/storages/prompt-brain/brain.db` | 数据库文件路径 |

**怎么关掉它。** 如果需要把插件从「宿主异常的原因」里排除，在 profile 的 `cordis.patch.yml` 里设 `enabled: false` 再重启：

```yaml
- id: prompt-brain
  name: 'dsh-prompt-brain'
  config:
    enabled: false
```

侧边栏的状态条会显示「宿主已停用」，插件的任何行为都不会再进入智能体的轮次。

## 更多

- [架构与实现细节](./docs/architecture.md)
- [市场调研与定位](./docs/market.md)
- [参与贡献](./CONTRIBUTING.md)
- [更新日志](./CHANGELOG.md)

## 许可证

[MIT](./LICENSE) © dsh-prompt-brain contributors

[English](./README.md) | [简体中文](./README.zh-CN.md)
