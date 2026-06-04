# 项目状态与交接（STATUS）

> 最后更新：2026-06-04。重启 terminal / 新会话时，先读这份。

## 一句话现状
「AI 会议」多 Agent 议事会产品**已开发完成并上线**。线上地址见私有部署记录（不在仓库内）。

## 如何恢复 Claude 会话
- 终端运行 `claude --continue`（接最近会话）或 `claude --resume`（从列表选）。
- 本项目目录：`~/Desktop/AI 会议`。

## 线上部署（独立于本地终端，一直在线）
> ⚠️ 服务器 IP、root 登录、管理员账号密码等敏感信息**不入仓库**，请存于本地私有部署记录 / 密码管理器。
- 服务器：阿里云 VPS，Ubuntu 24.04，2C4G + 3G swap
- 部署目录：`/root/ai-council`，PM2 进程名 `ai-council`，监听 444，已开机自启
- 重启服务：SSH 登录服务器后 `cd /root/ai-council && pm2 restart ai-council`
- 看日志：`pm2 logs ai-council`
- 管理员账号：见私有记录（数据库内 admin 用户，配额 1000 万 token）

## 本地开发（重启终端后需重起）
```bash
cd ~/Desktop/"AI 会议" && PATH="/opt/homebrew/bin:$PATH" npm run dev
# 打开 http://localhost:3000
```
注意：必须用 Homebrew node（/opt/homebrew/bin），否则 Next SWC 签名报错。

## 技术栈
Node.js 20 + Next.js(App Router) + SQLite + Prisma6 + Auth.js + DeepSeek API + PM2。
角色/记忆逻辑见 lib/council-engine.mjs；LLM 适配 lib/llm.mjs；配额 lib/quota.mjs。

## 已完成（全部验证）
- P1 登录注册 + 路由保护
- P2 DeepSeek 适配 + token 计量（约4秒/次）
- P3 数据库化 + 用户隔离（用户互不可见）
- P3.5 注册加固（zod 校验 + IP 限流 + bcrypt + admin 机制）
- P4 配额拦截(普通50万/admin1000万) + 单次4000token上限 + 3秒冷却 + admin 后台(/admin)
- 前端美化 + 首屏介绍（设计令牌见 docs/design-blueprint.md）
- 部署上线 + ufw 放行444 + .env/db 权限600

## 待办 / 安全建议（未做）
- ⚠️ root 密码 + SSH 22 全网开放 → 建议改强密码或改用 SSH 密钥
- ⚠️ DeepSeek key 曾在对话明文出现 → 建议 revoke 重新生成（改服务器 `.env.local` 后 pm2 restart）
- ⚠️ 管理员密码偏弱 → 正式用前改强
- ⚠️ 目前 HTTP 非 HTTPS（无域名）→ 密码明文传输，内测可接受
- 可选优化：群发4角色、打字机动画、按月配额重置、Word导出

## 关键文档
- docs/spec-multiuser.md 多用户产品规格
- docs/design-blueprint.md 前端设计规格
- docs/backlog.md 功能进度与待办
- docs/codex-build-brief.md 给 Codex 的施工约束
