# AI 会议 · 技术实现方案（Tech Plan v1.0）

> 日期：2026-06-01  
> 范围：先定技术方案与 L1 分步计划；本文档通过用户审查前，不写任何代码。  
> 硬约束：先 L1，验证后再 L3；角色隔离；秘书观点整理不回写共享记忆；全部 Codex 调用走 `codex exec` + 本机 ChatGPT 登录态；严禁设置 `OPENAI_API_KEY` / `CODEX_API_KEY`。

## 1. 技术选型定稿

### 1.1 前端：Next.js App Router + React + TypeScript

L3 可视化工作台采用 Next.js App Router。理由：

- 与规格要求一致，前端栈保持单一，不引入重型编排框架。
- App Router 可以把页面、API route、流式端点放在一个项目里，适合本地优先的小型工作台。
- React 组件足够覆盖 4 列角色流、秘书面板、共享记忆面板、会话列表等交互。
- TypeScript 用于约束角色名、会话状态、事件类型，降低 R1/R2/R7 这类权限错误。

L3 不默认引入 Redux、LangGraph、CrewAI、AutoGen 或其他全局状态/多智能体框架。角色调度只需要用户触发的一对多扇出，不需要自动代理协作。

### 1.2 后端：Node.js 薄层

后端采用 Node.js 薄层，优先放在 Next.js API routes / route handlers 内；若后续发现长连接和进程管理需要独立进程，再拆成同项目内的最小 Node 服务。

理由：

- Node 标准库 `child_process.spawn`、`fs/promises`、stream/readline 足够完成 Codex 调用、文件读写、JSONL 解析。
- 与 Next.js 同运行时，减少 Bun/Node 双运行时差异。
- 后端只负责权限边界、上下文组装、进程启动、流式转发、 transcript/session 落盘，不承载智能体编排。

所有角色、记忆、对话、纪要继续使用 Markdown 文件，不引入数据库。文件路径本身就是权限边界。

### 1.3 Codex 调用方式：`codex exec --json`

所有模型调用统一通过本机 CLI：

```bash
codex exec --json
```

实现原则：

- 不使用 OpenAI SDK，不调用 OpenAI API。
- 不读取或写入 API key。
- 子进程环境显式排除 `OPENAI_API_KEY`、`CODEX_API_KEY`；保留 Codex CLI 复用本机 `codex login` 所需的登录态。
- 每次用户触发一个角色，就启动一个独立 `codex exec` 进程；不复用跨角色长生命周期会话。
- 进程工作目录固定在本项目根目录。

每个思考角色的上下文只由以下内容组装：

- `council/agents/<role>.md`
- `council/memory/<role>/` 下该角色私有记忆
- `council/memory/shared/` 下只读共享事实
- `council/transcripts/<role>.md` 下该角色自己的历史
- 用户本轮消息

特殊规则：

- `outsider` 默认不读 `council/memory/shared/`，除非用户在会中明确要求给它共享事实。
- 任一角色输出绝不写入、拼入、转述给另一个角色的上下文。
- 秘书不是议事角色。秘书可读共享事实与指定 transcripts，但秘书观点整理只写入 `council/sessions/`。

### 1.4 `.docx` 导出：Markdown 为主，Pandoc 作为可选导出器

纪要主格式固定为 Markdown，落在 `council/sessions/`。`.docx` 是导出格式，不作为事实源。

`.docx` 导出采用 Pandoc：

```bash
pandoc input.md -o output.docx
```

理由：

- Pandoc 对 Markdown 标题、列表、表格到 Word 的转换成熟，能避免在项目里维护一套 Word 排版生成器。
- 导出是用户触发的单向转换，不影响 R1/R2/R7。
- 如果本机没有 Pandoc，L1/L3 仍然可以完整产出 Markdown；`.docx` 按钮或命令提示缺少导出器，不自动安装系统依赖。

后续如果用户要求完全 npm 化，再评估 `docx` 或 Markdown AST 到 DOCX 的方案；当前不为可选导出引入额外复杂度。

### 1.5 进程模型

L1 和 L3 共用同一条进程原则：

- 用户一次操作触发一次或多次独立子进程。
- 单角色追问：只启动该角色的一个 `codex exec`。
- 多角色分发：对被勾选角色并行启动多个 `codex exec`，每个进程拥有独立上下文和输出缓冲。
- 秘书整理：启动秘书专用 `codex exec`，读取用户指定 transcripts 和整理指令。
- 不存在角色间消息总线，不存在自动下一轮，不存在后台自主推进。

落盘规则：

- `council/transcripts/<role>.md` 只记录用户与该角色的对话。
- `council/memory/shared/` 只接收秘书职责 A 产生的事实型背景，带时间戳追加。
- `council/sessions/` 只接收秘书职责 B 产生的观点整理、纪要、可视化文档。
- 观点整理永不写入 `memory/shared/`。

并发控制：

- 同一角色同一时间只允许一个运行中的调用，避免 transcript 交错写入。
- 多个不同角色可以并行。
- 用户可取消运行中进程；取消只结束当前子进程，不修改其他角色状态。

### 1.6 流式方案

L1 以终端输出为主，可以先使用非 UI 的 JSONL 行级输出。

L3 采用 SSE（Server-Sent Events）作为浏览器流式通道：

- 前端发起一次用户操作。
- 后端启动对应角色的 `codex exec --json` 子进程。
- 后端按行解析 stdout JSONL。
- 能拿到增量文本时立即发出增量事件；如果 Codex JSONL 只提供 completed item，则以 completed item 为最小流式单位转发。
- 每条 SSE 事件带 `role`、`event`、`text`、`runId`，前端按角色列渲染。

选择 SSE 而不是 WebSocket 的理由：

- 当前通信主要是服务端向浏览器推送模型输出；用户输入仍可用普通 POST。
- 实现更薄，生命周期更容易和单次用户操作绑定。
- 不需要建立角色间双向通道，能减少误把系统做成多智能体聊天室的风险。

## 2. 阶段一 L1 分步实现计划

L1 目标：用手动多窗口和最小脚本跑通真实工作流，先打磨 4 个角色人格与秘书输出模板。每一步只做一个小变化，做完即停，给用户“做了什么 + 如何验证”。

### L1.0 审核本文档

交付：`docs/tech-plan.md`。

验证：

- 用户确认技术选型符合 spec 与 build brief。
- 用户确认 L1 分步粒度可接受。
- 未写任何代码。

### L1.1 项目目录与权限基线检查

动作：

- 只检查 `council/agents/`、`council/memory/`、`council/transcripts/`、`council/sessions/` 是否满足 L1 所需结构。
- 如需补空目录或占位说明，先列出拟新增文件，等用户确认后再写。

验证：

- 所有后续产物路径都在本项目内。
- 没有读取或修改项目外文件。

### L1.2 编写最小角色调用脚本

动作：

- 新增一个最小 CLI：给定 `--role <name>` 和 `--message "<text>"`。
- 组装该角色人格、私有记忆、允许的共享事实、该角色 transcript、用户消息。
- 调用 `codex exec --json`。
- 将用户消息和角色回答追加到 `council/transcripts/<role>.md`。

验证：

- 用 `outsider` 跑一句短问题，终端能看到回答。
- `council/transcripts/outsider.md` 只追加 outsider 本轮对话。
- 没有生成其他角色 transcript。
- 脚本中没有 `OPENAI_API_KEY` 或 `CODEX_API_KEY`。

### L1.3 验证 R1/R2 角色隔离

动作：

- 分别对 `contrarian` 和 `expansionist` 跑同一个问题。
- 检查每个角色上下文只包含自己的人格、自己的 transcript、自己的私有记忆和允许的共享事实。

验证：

- `contrarian` 输出没有被写入 `expansionist` transcript。
- `expansionist` 输出没有被写入 `contrarian` transcript。
- 任一角色调用时都没有读取其他角色 transcript 或私有记忆。

### L1.4 验证 outsider 零背景默认行为

动作：

- 在共享事实存在内容的前提下，调用 `outsider`。
- 确认默认上下文不注入 `council/memory/shared/`。
- 仅在用户显式传入“给 outsider 共享事实”的开关时，才允许读取共享事实。

验证：

- 默认运行时，outsider 只基于用户问题和自己人格回答。
- 开启共享事实开关时，输出能体现用户明确授权的背景。
- 默认与授权两种 transcript 记录清楚。

### L1.5 编写秘书事实写入模式

动作：

- 给秘书增加职责 A 调用入口：用户输入背景事实，秘书整理为事实型条目。
- 只允许追加到 `council/memory/shared/project-background.md`。
- 每次写入带时间戳。

验证：

- 写入内容是事实、约束、已定决策，不含角色观点。
- 只改 `memory/shared/project-background.md`。
- 不改 `council/sessions/`。

### L1.6 编写秘书观点整理模式

动作：

- 给秘书增加职责 B 调用入口：读取用户指定的 transcripts 和整理指令。
- 生成 `council/sessions/<日期>-<主题>.md`。
- 明确禁止写入 `memory/shared/`。

验证：

- 纪要按用户指令组织。
- 纪要只忠实整理，不加入秘书判断。
- `memory/shared/` 文件在本步骤前后无变化。

### L1.7 增加可选 `.docx` 导出

动作：

- 对 `council/sessions/*.md` 增加用户手动触发的 Pandoc 导出。
- 如果本机没有 Pandoc，只提示缺少导出器，不阻塞 Markdown 纪要。

验证：

- 有 Pandoc 时，同名 `.docx` 出现在 `council/sessions/`。
- 无 Pandoc 时，Markdown 纪要仍完整可用。
- 导出不修改 shared memory 或 transcripts。

### L1.8 写 L1 手动多窗口运行说明

动作：

- 写一份简短运行说明，告诉用户如何开 4 个角色窗口、如何追问单个角色、如何调用秘书整理。
- 说明中强调用户驱动：不会自动推进下一轮。

验证：

- 用户能按说明手动跑一次“分发问题 -> 单角色追问 -> 秘书整理”。
- 过程中没有角色互读、互评或自动讨论。

### L1.9 跑一场小型试会并调人格

动作：

- 用户给一个真实或模拟问题。
- 依次或并行调用 4 个角色。
- 用户检查 4 个输出是否足够分化。
- 每次只调整一个角色文件中的人格或输出约束。

验证：

- 4 个角色输出角度稳定分离。
- `contrarian` 只挑失败点。
- `first-principles` 只拆假设。
- `expansionist` 只找上限。
- `outsider` 默认保持零背景。

### L1.10 L1 验收门槛

L1 完成前必须同时满足：

- 用户能手动跑通至少一场完整议事。
- 角色隔离经检查成立。
- 秘书事实写入和观点整理分池成立。
- Markdown 纪要可用。
- `.docx` 导出状态明确：可用或因本机缺 Pandoc 暂不可用。
- 用户确认人格文件已经足够稳定，可以进入 L3。

未通过 L1 验收前，不进入 L3 App 代码。

## 3. L3 延后事项

L3 只在 L1 验收后启动。届时复用 L1 的上下文组装、权限规则、Codex 调用、transcript/session 文件格式，再加上：

- Next.js 工作台页面。
- 4 列角色输出区。
- 单角色追问入口。
- 共享事实只读面板。
- 秘书整理面板。
- SSE 流式输出。
- 会话与纪要列表。

L3 不改变核心权限模型，只把 L1 手动流程做成可视化操作台。
