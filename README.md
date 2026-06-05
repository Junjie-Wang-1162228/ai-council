# AI 会议 · AI Council

> 一个**由用户单独驱动**的多角色决策议事工作台。
> A single-user-driven, multi-role deliberation workbench for stress-testing decisions.

用 4 个**立场鲜明、互相隔离、绝不互相迁就**的单一视角顾问 + 1 个**纯整理不表态**的秘书，帮你把一个问题/想法从多个角度想透；最后**由你拍板**，写成执行方案交给 Claude / Codex 落地。

---

## 1. 解决什么问题

单个 AI 太爱附和、视角单一。你要的是几个**互不带跑、各自独立**的脑子，从不同立场压力测试同一个决策——**方向盘始终在你手里**。

## 2. 五个角色

| 角色 | 只站这一个立场 | 记忆 |
|---|---|---|
| 🔴 唱反调者 Contrarian | 只找漏洞、失败点、被忽略的风险（倒推法：假设已失败，回溯原因） | 私有 |
| 🔵 第一性原理者 First Principles | 只做拆解、追问"真问题是什么"、挑战每条假设 | 私有 |
| 🟢 扩张主义者 Expansionist | 只看放大、上限、被低估的机会（类比法） | 私有 |
| 🟡 局外人 Outsider | 零背景、纯新人视角，专挑"行话/想当然/知识诅咒" | 私有 |
| ⚪ 秘书 Secretary | **不表态**：①把背景写入共享记忆 ②按你的指令把对话整理成可视化文档 | 只读共享 + 对话 |

角色定义在 `council/agents/*.md`，纯 Markdown，可手改手读、热更新。

## 3. 不可动摇的设计铁律

| # | 铁律 |
|---|---|
| R1 | 4 个角色是**密封盒子**：只能看到「自己人格 + 自己私有记忆 + **只读**共享事实 + 你的提问」 |
| R2 | 角色之间**零通信、零互评、零讨论**，不知道彼此存在 |
| R3 | **你是唯一指挥**：问什么、怎么问、让谁参与，全由你定；角色只被动应答 |
| R4 | **多轮对话 = 你 ↔ 单个角色**，永不发生在角色之间 |
| R5 | **秘书只整理不表态**，绝不发表观点、绝不做带立场的综合 |
| R6 | **执行外置**：思考与执行分离，你拍板写出方案后才动手 |
| **R7** | **共享记忆只进「事实」，永不进「观点」**——秘书的观点总结只交给你，**绝不写回共享记忆**，否则视角立刻互相污染、R1/R2 全部失效。这是整个系统最容易塌的一根梁。 |

## 4. 核心工作流

```
① 准备：向秘书口述项目背景        → 秘书整理后写入共享记忆（只放事实）
② 会议：勾选若干角色、抛出问题      → 每个角色独立产出（互不可见）
③ 深聊：挑任一角色多轮追问、抛观点   → 你 ↔ 它，绝不角色间
④ 汇总：秘书读对话 + 你的指令        → 一份可视化、好读的文档
⑤ 拍板：你看完，自己定方案
⑥ 执行：你写执行方案               → 交给 Claude / Codex 落地
```

---

## 5. 技术栈与现状

**已开发完成并上线**（多用户版本）。

- **运行时**：Node.js 20
- **框架**：Next.js（App Router）
- **数据库**：SQLite + Prisma 6
- **认证**：NextAuth / Auth.js（bcrypt 哈希 + JWT + CSRF）
- **LLM**：DeepSeek API（`lib/llm.mjs` 适配，OpenAI 兼容协议）
- **部署**：PM2 + 阿里云 VPS（Ubuntu 24.04）

### 已实现的能力
- 登录 / 注册 + 路由保护
- DeepSeek 适配 + token 计量
- 数据库化 + **用户隔离**（用户彼此不可见）
- 注册加固：zod 校验 + IP 限流 + bcrypt + admin 机制
- **配额拦截**（普通 50 万 / admin 1000 万 token）+ 单次 4000 token 上限 + 3 秒冷却
- Admin 后台（`/admin`：封禁 / 解封 / 查用量）
- 审计日志（话题、共享背景、角色/秘书调用、后台用户管理）
- 前端美化 + 首屏介绍

## 6. 目录结构

```
app/                        Next.js App Router
  api/                      后端路由
    ask/  ask-stream/       向角色提问（含流式）
    secretary/              秘书整理端点
    topics/  history/       议题与历史
    admin/  usage/          后台与用量
    auth/  register/        认证
  page.js  workbench.js     主工作台
  admin/                    管理后台页
  login/  register/         登录注册页
lib/
  council-engine.mjs        角色/记忆装配核心（拼 prompt、隔离逻辑）
  council-ui.mjs            前端用的视图逻辑
  llm.mjs                   DeepSeek 适配 + token 计量
  auth.mjs  api-auth.mjs    认证与 API 鉴权
  quota.mjs  rate-limit.mjs 配额与限流
  audit-log.mjs            审计日志写入与查询
  validation.mjs            zod 输入校验
  prisma.mjs               Prisma client 单例
  admin-users.mjs          后台用户管理
prisma/
  schema.prisma            数据模型（User/Topic/Message/SharedMemory/
                           PrivateMemory/Summary/UsageLog/AuditLog）
  migrations/              数据库迁移
council/
  agents/                  5 个角色定义（人格/输出/视角，手改手读）
  memory/shared/           共享事实（仅秘书写，角色只读）
scripts/
  create-admin.mjs         创建管理员账号
  ask-role.mjs             命令行向单个角色提问
  migrate-files-to-db.mjs  文件记忆迁移进数据库
tests/                     node:test 单元测试
docs/                      规格、技术方案、设计、状态、待办
```

## 7. 本地运行

```bash
# 1. 安装依赖
npm install

# 2. 配置环境变量（见下）
cp .env.example .env.local   # 然后填入真实值

# 3. 初始化数据库
npm run db:migrate

# 4.（可选）创建管理员账号
npm run admin:create

# 5. 启动开发服务器
npm run dev          # 打开 http://localhost:3000
```

> macOS 注意：若用 nvm/系统 node 报 Next SWC 签名错误，请改用 Homebrew node：
> `PATH="/opt/homebrew/bin:$PATH" npm run dev`

### 运行测试
```bash
npm test             # node --test tests/*.test.mjs
```

### 常用脚本
```bash
npm run build        # 生产构建
npm run db:generate  # 生成 Prisma Client
npm run db:migrate   # 本地开发迁移
npm run db:deploy    # 线上/非交互式应用迁移
```

## 8. 环境变量

在 `.env.local` 中配置（该文件已被 `.gitignore` 排除，**绝不入库**）：

| 变量 | 说明 |
|---|---|
| `NEXTAUTH_SECRET` / `AUTH_SECRET` | NextAuth 会话加密密钥 |
| `NEXTAUTH_URL` | 站点地址（如 `http://localhost:3000`） |
| `DEEPSEEK_API_KEY` | DeepSeek API Key |
| `DEEPSEEK_BASE_URL` | DeepSeek API 基址 |
| `DEFAULT_MODEL` | 默认模型名 |

> ⚠️ **后端环境绝不要设** `OPENAI_API_KEY`，避免误走 API 计费。

## 9. 安全须知

- `.env.local`、`prisma/dev.db`、`logs/`、`.playwright-mcp/` 均已 `.gitignore`，不入库。
- 仓库内文档**不含**任何明文密码 / 服务器 IP / API Key；这些只存于本地私有记录或密码管理器。
- 上线前请：管理员改强密码、为 DeepSeek key 启用最小权限、配置 HTTPS。

## 10. 明确不做（边界）

- ❌ 角色之间对话 / 辩论 / 互评
- ❌ 把"观点总结"写进共享记忆（违反 R7）
- ❌ 角色自主推进（一切等你发问）
- ❌ 秘书发表观点或做带立场的综合

## 11. 文档导航

| 文档 | 内容 |
|---|---|
| `docs/spec.md` | 产品与技术规格（先读这个） |
| `docs/spec-multiuser.md` | 多用户产品规格 |
| `docs/tech-plan.md` | 技术实现方案 |
| `docs/design-blueprint.md` | 前端设计规格 |
| `docs/STATUS.md` | 项目状态与交接（脱敏版） |
| `docs/backlog.md` | 功能进度与待办 |
| `docs/codex-build-brief.md` | 给 Codex 的施工约束 |
