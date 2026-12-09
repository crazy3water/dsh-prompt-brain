<p align="center">
  <img src="assets/logo.svg" width="112" alt="Prompt Library logo" />
</p>

<h1 align="center">提示词库 · Prompt Library</h1>

<p align="center">
  <strong>把提示词存进库里、绑定到会话，之后<em>每一轮</em>都自动出现在输入框最上面——看得见、改得动、删得掉。</strong>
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
  <img alt="tests" src="https://img.shields.io/badge/tests-43%20passing-22c55e?style=flat-square" />
</p>

---

## 你会得到什么

右侧栏多了一个 **提示词库** 页签，你自己的提示词都在里面，可以搜索、打标签、绑到任意多个会话。

和「粘贴一次就完事」的区别：绑定之后，这条提示词**每一轮**都会重新出现在输入框最上面，而且就是普通文本——你能读、能改、能删。

```
┌───────────────────────────────────────────────────────────┐
│  【提示词块 · House rules】                                │
│  Always answer in Chinese. Never invent API endpoints.    │
│  ─────────────────────────────────────────────────────    │
│  我们关于重试策略是怎么定的？                              │
└───────────────────────────────────────────────────────────┘
```

- **一个提示词库** —— 新建、编辑、删除、标签、搜索、归档。
- **一条提示词绑多个会话** —— 到处复用，也能随时解绑。
- **每轮自动生效** —— 绑一次就够了，之后不用再点任何按钮。
- **依然是你的文字** —— 块就是普通草稿文本，可以直接改；删掉它，插件会问你要不要解绑。
- **压缩也不怕** —— 每轮重新生成，上下文被折叠也不会丢。
- **能交给子智能体** —— 主智能体可以把提示词存进库里并传给它的子智能体。

## 安装

### 从 npm

```bash
dsh plugin --profile web add dsh-prompt-brain
```

重启 profile 并刷新页面。会话标题旁边会出现一个 **列表小图标**，点它就在右侧栏打开 **提示词库**（侧边栏自己的引导页里也能找到同名条目）。

### 内网 / 离线安装

这个插件**没有任何运行时依赖**，一个 tarball 就够了：

```bash
# 有网机器
npm pack dsh-prompt-brain        # → dsh-prompt-brain-0.1.0.tgz

# 内网机器
dsh plugin --profile web add ./dsh-prompt-brain-0.1.0.tgz
```

tarball 里已经带编译好的插件，安装过程既不下载也不编译。

### 从源码

```bash
git clone https://github.com/YOUR_GITHUB_USER/dsh-prompt-brain.git
cd dsh-prompt-brain && npm install && npm run build
dsh plugin --profile web add /absolute/path/to/dsh-prompt-brain
```

> 从 Git **目录**安装会触发编译，需要能访问 npm；离线机器请用上面的 tarball。

## 使用

### 1 · 建一条提示词

点会话标题旁边的 **列表小图标** 打开右侧栏的 **提示词库**，点 **新建提示词**，填：

| 字段 | 含义 |
| --- | --- |
| **标题** | 输入框里那个块的标题 |
| **正文** | 真正被插入的内容 |
| **标签** | 便于搜索的自由标签，逗号分隔 |
| **作用域** | *主会话* 或 *子智能体* |
| **注入模式** | 插入频率，见 [注入模式](#注入模式) |

点 **保存**，提示词就出现在列表里，带上作用域、模式和状态。

### 2 · 绑到会话

提示词那一行上有三个入口：

| 按钮 | 作用 |
| --- | --- |
| **新建对话** | 新建一个会话、绑定提示词并打开它——块已经躺在输入框里了 |
| **绑定当前会话** | 绑到你此刻正在看的这个会话 |
| **＋**（会话列表） | 绑定到你指定的任意会话 |

绑好之后，这一行会出现一个 chip 代表一个已绑会话。点 chip 上的 **×** 只解绑这一个，点 **批量解绑** 一次清空。

### 3 · 之后它自己会工作

绑定会话的每一轮都以这个块开头。不用点按钮，不用记设置。

- **可以改**。它就是普通草稿文本，改一个字，下一轮就用你的说法。
- **可以删**。插件会问「已移除绑定提示词，是否解绑？」——**解绑**（默认）会解除绑定，**保留**则不动，下一轮块会回来。

### 4 · 暂停、归档、删除

这一行的按钮就是字面意思：

- **暂停注入** —— 提示词还在库里、绑定也保留，但不再插入。点 **恢复注入** 即可恢复。
- **归档** —— 移到 **归档** 视图并彻底停止注入，审计记录保留。点 **恢复** 可以还原。
- **删除** —— 连同绑定和审计记录一起删掉。

面板上有独立的 **归档** 页签，归档的提示词不会出现在活跃列表里。

### 5 · 子智能体

这一段你不用点任何东西，由智能体驱动。

主智能体调用 `share_prompt_to_subagents` 工具时，提示词会被存进库里并交给它的子智能体：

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

子智能体**只在首轮**收到一次，不会每轮重复。`archive_policy: "on_task_end"` 会在任务结束时自动归档。

> 一共三个工具：`share_prompt_to_subagents`、`archive_prompt`、`list_prompt_library`。智能体自己会用，你不用手敲。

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

就一个文件：

```
$DSH_HOME/storages/prompt-brain/brain.db      # 默认 ~/.dsh/storages/…
```

备份就复制这个文件；想重置插件就删掉它，面板会变成空的。

## 常见问题

**输入框里没出现提示词块。**
确认提示词状态是 *活跃*（不是暂停或归档），并且会话上有绑定 chip。如果模式是 *仅首轮* 而这个会话已经走过一轮，那是正常现象——改成 *每轮前置* 即可。

**块只出现了一次。**
那就是 *仅首轮* 的行为，在提示词那一行改一下模式。

**我把块删了，它又回来了。**
你当时选了 **保留**。再删一次并选 **解绑** 就会解除绑定。

**子智能体没拿到提示词。**
这条提示词必须是通过 `share_prompt_to_subagents` 工具共享的，而且子智能体要在目标 scope 内。绑在*主会话*上的提示词永远不会到子智能体那里。

**中文搜两个字搜不到。**
全文索引需要三个字，多打一个字。

## 配置

完全可选，不配置也能正常用。

| 键 | 默认值 | 含义 |
| --- | --- | --- |
| `enabled` | `true` | 设为 `false` 会**完全停用**插件：不注册路由、不注册工具、不挂监听器、不开数据库 |
| `home` | `$DSH_HOME` | 存放目录的上级 harness home |
| `databasePath` | `<home>/storages/prompt-brain/brain.db` | 数据库文件路径 |

**怎么关掉它。** 如果需要把插件从「宿主异常的原因」里排除，在 profile 的
`cordis.patch.yml` 里设 `enabled: false` 再重启：

```yaml
- id: prompt-brain
  name: 'dsh-prompt-brain'
  config:
    enabled: false
```

侧边栏的状态条会显示「宿主已停用」，插件的任何行为都不会再进入智能体的轮次。

```yaml
- id: prompt-brain
  name: 'dsh-prompt-brain'
  config:
    databasePath: /var/lib/prompt-brain.db
```

## 更多

- **[架构说明](docs/architecture.md)** —— 插件在 harness 内部怎么工作、数据模型、设计取舍。
- **[贡献与发布](CONTRIBUTING.md)** —— 开发、发布到 npm、以及怎么被 DSH 市场 / dshmarket 收录。
- **[更新日志](CHANGELOG.md)**

## 许可证

[MIT](./LICENSE) © dsh-prompt-brain contributors

[English](./README.md) | [简体中文](./README.zh-CN.md)
