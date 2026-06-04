# 给 Codex 的搭建简报（Build Brief）

> 你（Codex）负责：编写技术实现文档、技术选型定稿、写代码搭建本项目。
> 用户负责：监督每一步、拍板。请**分步推进、每步可暂停让用户检查**，不要一次性生成整套代码。

## 必读
先完整读 `docs/spec.md`。下面只列搭建时最容易做错、必须守住的点。

## 不可违反的护栏（来自 spec 的铁律）
1. **R1/R2 隔离**：4 个角色各自独立调用 `codex exec`，每个进程只注入「自己的人格文件 + 自己 `memory/<role>/` + 只读 `memory/shared/` + 该角色 `transcripts/<role>.md` + 用户新消息」。**绝不把任一角色的输出喂给另一角色。**
2. **R7 护栏**：秘书的"观点整理"产物只写到 `council/sessions/`，**永远不写进 `memory/shared/`**。共享记忆只接受"事实型背景"，且只有秘书写。
3. **认证**：调用 Codex 一律走 `codex exec`，依赖本机 `codex login`（ChatGPT 登录）。**进程环境不得设置 `OPENAI_API_KEY` / `CODEX_API_KEY`。**
4. **用户驱动**：系统不自动推进议程；所有调用都由用户的一次操作触发。

## 建议的搭建顺序（先 L1，验证后再 L3）
**阶段一 · L1（手动多窗口，先跑通、调人格）**
- 写一个最小调用脚本：给定 `--role <name> --message "<q>"`，组装上下文（人格+私有记忆+共享记忆+该角色历史）→ `codex exec ... --json` → 把回答追加进 `transcripts/<role>.md`。
- 写秘书脚本：读指定若干 `transcripts/*.md` + 用户一句指令 → 产出 `sessions/<date>-<topic>.md`（可选导出 .docx）。
- 此阶段目标：让用户能手动跑几场，**打磨 4 个人格文件 + 秘书输出模板**。

**阶段二 · L3（可视化 Web 工作台）**
- 前端 Next.js：共享记忆面板 / 分发输入框（勾选角色）/ 4 列实时流式 / 秘书面板。
- 后端薄层：复用阶段一的调用逻辑，加会话管理 + 流式输出 + 自动落盘。
- 技术选型细节（流式方案、进程管理、.docx 导出库等）由你定稿，写进 `docs/tech-plan.md` 交用户审。

## 技术选型默认值（你可在监督下调整并记录理由）
- 前端 Next.js（App Router）；后端 Node 或 Bun 薄层；Codex 调用参考 yogirk `codex exec --json` + 解析 `item.completed.text`。
- 不引入 LangGraph/CrewAI/AutoGen。
- 角色与记忆始终用文件（MD），不进数据库（保持手改手读、物理隔离）。

## 你的产出物
- `docs/tech-plan.md`：技术实现方案 + 选型定稿 + 理由。
- 阶段一脚本 + 阶段二 App 代码。
- 每个阶段结束写一段"如何验证"给用户监督。
