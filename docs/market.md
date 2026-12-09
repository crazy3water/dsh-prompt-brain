# 提示词库 · 市场定位与宣传

> 调研时间：2026-12-09，数据源：社区插件目录 `dsh-plugin-catalog`（npm，15188 条）。

## 一、同款：有，而且不少

直接竞品（按接近程度排）：

| 插件 | 版本 · 更新 | 做法 | 仓库 |
|---|---|---|---|
| **@emptyvessel_003/dsh-prompt-shelf** | 0.1.2 · 11-11 | 右侧栏卡片，点一下追加到下一条消息；**有「每轮注入」开关，按会话保存** | [EmptyVessel-000](https://github.com/EmptyVessel-000/dsh-prompt-shelf) |
| **@vertixara/dsh-prompt-manager** | 0.4.1 · 10-29 | **全局 / 工作区 / 会话三级**，按序注入**系统提示词**；逐行 diff 对照 | [elfmingh](https://github.com/elfmingh/dsh-prompt-manager) |
| **dsh-prompt-manager** | 1.5.3 · 11-14 | 输入框选择器里同时注入多条**会话级系统提示词** | [SaiSenBox](https://github.com/SaiSenBox/dsh-prompt-manager) |
| **@stmol/dsh-prompt-lib** | 1.0.1 · 10-04 | 勾中的提示词注入该会话**每一步模型调用**，subagent 继承祖先会话的选择 | [Stmol](https://github.com/Stmol/dsh-prompt-lib) |
| **dsh-prompt-library** | 1.0.0 · 11-16 | 面板里搜索/标签筛选，**插入草稿或复制**；Agent 用 `prompt_*` 工具读写 | [Super-QAQ](https://github.com/Super-QAQ/dsh-prompt-library) |
| **dsh-prompt-trove** | 0.1.2 · 11-21 | 全局 + 项目两层 Markdown，点一下或 `@` 追加进草稿，项目库可进 git | [CIBUDAYI3906](https://github.com/CIBUDAYI3906/dsh-prompt-trove) |
| **dsh-standing-rules** | 1.3.1 · 11-28 | 把 AGENTS.md 的规则**附加到用户消息上作为提醒** | [FEITENG-0828](https://github.com/FEITENG-0828/dsh-standing-rules) |
| **dsh-agent-persona** | 0.2.4 · 11-17 | 按工作区路径或会话 ID 分发 **system prompt 人设** | [Awoodwhale](https://github.com/Awoodwhale/dsh-agent-persona) |
| **@frog755/dsh-prompt-vault** | 1.0.2 · 09-10 | 📚 按钮展开可搜索面板，点条目**一键填入草稿** | [Frog755](https://github.com/Frog755/dsh-prompt-vault) |

## 二、它们其实是三类，我只跟其中一类正面竞争

| 类别 | 代表 | 特点 | 短板 |
|---|---|---|---|
| **插入器** | prompt-trove / prompt-vault / prompt-library | 点一下塞进草稿 | 你必须记得点；不点就没有 |
| **系统提示词注入器** | prompt-manager / prompt-lib / agent-persona / vertixara | 自动、作用域分层 | **注入 system prompt——用户看不见、改不了、删不掉** |
| **规则提醒器** | standing-rules | 规则贴到用户消息上 | 只有 AGENTS.md 一个来源 |

**提示词库是第四类：绑定器。**

> 别的提示词库是**插入器**（你得点一下）或**系统提示词注入器**（你看不见、改不了）。
> 提示词库是**绑定器**：绑到会话，之后每一轮它都在——而且**就贴在你眼前**。

四个差异点：

1. **可见、可改、可删**：块是输入框里的普通草稿文本，不是 system prompt 投影。删掉它会问你「是否解绑」。
2. **抗压缩**：上下文被折叠后，下一轮自动补回来（`main_first_and_compaction`）。
3. **一条绑多个会话**：不靠「每会话一个开关」，靠绑定表。
4. **子智能体继承**：主智能体一个工具就把提示词交给子智能体，子智能体首轮注入一次。

## 三、怎么宣传（按投入产出排序）

### 1. 发 npm（前提）

市场里的插件都是 npm 包，没有这一步，别人装不了。

### 2. 给 `awesome-dsh-plugin` 提一个 PR —— **一个 PR 进两个渠道**

这是最省力的一步，因为**两条市场线是同一个仓库**：

- `github.com/awesome-dsh-plugin/awesome-dsh-plugin` 既是 dshmarket 可视化市场的策展清单，也是 npm 包 `dsh-plugin-catalog` 的发布源；
- 后者就是 DSH 内置 **Discover** 索引的数据源（`https://cdn.jsdelivr.net/npm/dsh-plugin-catalog/index.json`）。

CI 会自动发布，通常一天内生效。dshmarket 的 README 明确写着：**「要上榜请去那个仓库提 PR（一条记录），不要往市场应用仓库提」**。

条目长这样（`docs/market-entry.json` 是可直接复制的模板）：

```jsonc
{
  "name": "dsh-prompt-brain",
  "title": { "en": "Prompt Brain", "zh": "提示词库" },
  "description": {
    "en": "Bind prompts to sessions: they show up in the composer on every turn, visible and editable, and come back after a context compaction.",
    "zh": "把提示词绑到会话：每一轮它都出现在输入框里，看得见、改得动、删得掉；上下文被压缩后它自己回来。"
  },
  "homepage": "https://github.com/<owner>/dsh-prompt-brain",
  "repository": { "url": "https://github.com/<owner>/dsh-prompt-brain" },
  "metadata": {
    "category": ["workflow", "tools"],
    "keywords": ["prompt", "prompt-library", "system-prompt", "agents-md", "context-compaction"],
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
```

### 3. GitHub

README 已经是用户手册形态（安装 + 怎么用 + 排错），这在同类插件里不常见 —— 多数插件的 README 是开发文档。补一样东西就够：**一段 30 秒的录屏/GIF**（面板 → 绑定 → 下一轮自动出现块 → 删掉它 → 弹窗）。

### 4. 让用户搜得到

插件名、描述、关键词要写**用户会搜的词**，不是作者会写的词：
`提示词库` `prompt library` `每轮注入` `系统提示词` `system prompt` `AGENTS.md` `上下文压缩` `context compaction` `每会话提示词`。

### 5. 官方推荐位

DSH 自带 `@deepseek-ai/dsh-plugin-recommendations`（"Official plugin suggestions"）。它的数据源还没定位到 —— 如果它是仓库里的一个列表文件，那也是一个 PR 的事；如果需要官方邀请，得单独问。

## 四、宣传文案（可直接用）

**一句话**

> 提示词库：把提示词**绑**到会话，之后每一轮它都在输入框里——看得见、能改、能删；上下文被压缩了，它自己回来。

**三行版**

> - 不是系统提示词投影，是**贴在你眼前的草稿文本**——看得见、改得动、删得掉。
> - 不是「点一下才有」，是**绑一次、每轮都在**；压缩之后自动补回来。
> - 一条提示词绑多个会话；主智能体一个工具就能交给子智能体。

**对比版**（发帖/推特用）

> 别的提示词库要么得点一下，要么塞进你看不见的系统提示词。
> 这个是**绑**上去的：每轮都在眼前，压缩了自己回来。
