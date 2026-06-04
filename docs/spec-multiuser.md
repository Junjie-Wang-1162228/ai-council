# AI 会议 · 多用户产品化规格（Spec v2.0）

> 从"单机文件工具"重建为"多用户产品"。日期：2026-06-03
> 决策：邮箱+密码登录 / 平台 key + 用户配额（内测，成本平台兜底）/ SQLite + Prisma

---

## 0. 目标
把现有单机版改造成多用户 Web 产品：用户注册登录后，各自独立使用 4 角色议事会，数据互相隔离，平台按 token 计量并对每个用户限额。本地先做好，架构为上云预留。

## 1. 技术栈
- 框架：Next.js App Router（沿用）
- 数据库：**SQLite + Prisma ORM**（本地单文件；上云换 Postgres 仅改 datasource）
- 登录：**Auth.js (NextAuth) Credentials**，邮箱+密码，bcrypt 哈希，JWT 会话
- LLM：**DeepSeek API**（OpenAI 兼容），通过可切换适配层（base_url + key 配置化），保留切 Kimi/Qwen 的能力
- 计费：平台持有 1 个 DeepSeek key，每次调用读 API 返回的 usage 统计 token → 记 UsageLog → 累加 user.tokenUsed → 与 user.tokenQuota 比较限额

## 2. 数据模型（Prisma schema）
```
User {
  id, email(unique), passwordHash, role(admin|user, 默认 user)
  tokenQuota(默认配额, 如 1_000_000), tokenUsed(已用), createdAt
}
Topic {
  id, userId(FK), title, createdAt
}
Message {
  id, topicId(FK), role(contrarian|...|outsider), speaker(user|agent),
  content, tokensIn, tokensOut, createdAt
}
SharedMemory {            // 每话题的项目背景（方案A背景共享）
  id, topicId(FK, unique), content, updatedAt
}
PrivateMemory {           // 角色私有记忆（可选，按需）
  id, topicId(FK), role, content
}
Summary {                 // 秘书纪要
  id, topicId(FK), content, createdAt
}
UsageLog {                // 计费流水
  id, userId(FK), topicId, model, tokensIn, tokensOut, createdAt
}
```
**隔离铁律**：所有查询都按 `userId` 过滤；用户只能读写自己的 Topic/Message/Memory/Summary。服务端每个请求校验 session.user.id 与资源归属。

## 3. 登录与权限
- 注册：邮箱+密码 → bcrypt 存 passwordHash → 默认 role=user、给默认 tokenQuota。
- 登录：Auth.js Credentials 校验 → JWT 会话。
- 所有 `/api/*`（除注册/登录）必须校验登录态；取 `userId` 注入查询。
- **admin** 角色：可在后台给任意用户调 tokenQuota（内测期你来发配额）。

## 4. LLM 适配层（替换 codex exec）
- `lib/llm.mjs`：`chat({messages, model})` → 调 DeepSeek `/chat/completions`（OpenAI 兼容）。
- 配置：`.env` 里 `DEEPSEEK_API_KEY`、`DEEPSEEK_BASE_URL`、`DEFAULT_MODEL`。可加 provider 切换（deepseek|kimi|qwen），不同角色可配不同 model。
- 返回里读 `usage.prompt_tokens / completion_tokens` 用于计费。
- 角色调用逻辑沿用现有"组装人格+记忆+历史+共享背景"，但上下文从 DB 取（按 userId+topicId），不再读文件。
- **保留隔离规则**：角色只读当前 topic、局外人默认零背景、秘书纪要不回写共享记忆(R7)。

## 5. 计费与配额
- 每次角色/秘书调用前：检查 `user.tokenUsed < user.tokenQuota`，否则拒绝并提示"额度不足"。
- 调用后：`tokensIn/out` 写 Message + 累加 user.tokenUsed + 写 UsageLog。
- 前端：顶部显示"已用 X / 配额 Y token"，额度条。
- admin 后台：列用户、看用量、改配额。

## 6. 分阶段实施（每阶段可独立验证）
- **P1 数据层 + 登录**：Prisma schema + SQLite + 注册/登录页 + Auth.js + 受保护路由。验证：能注册、登录、退出，未登录访问被挡。
- **P2 LLM 适配层**：codex → DeepSeek API，token 计量。验证：配 key 后能跑通一次角色对话并记录 token。
- **P3 数据迁移到 DB**：Topic/Message/Memory/Summary 全部 DB 化、按 userId 隔离；现有功能（4角色/秘书/话题/背景）跑在 DB 上。验证：两个用户互不可见对方数据。
- **P4 配额与后台**：限额拦截 + 用量展示 + admin 配额管理。验证：超额被拦、admin 能调额度。

## 7. 边界（暂不做）
- 不做真实支付/充值（内测平台兜底）
- 不做第三方登录
- 不做分布式/多机扩展（SQLite 单机够内测）

## 8. 待用户提供
- **DeepSeek API key**（P2 需要；P1 不需要，可先做）
