# 待办 / 路线（Backlog）

> 本文件记录功能进度与待办，放在项目内，便于跨会话管理。

## 已完成
- [x] L1 角色调用脚本 `scripts/ask-role.mjs`（CLI）
- [x] 共享引擎 `lib/council-engine.mjs`（上下文组装 + codex exec + 落盘）
- [x] L3 网页：4 角色单页切换聊天
- [x] 回车发送（微信式，中文输入法 isComposing 不误发）
- [x] 提速：角色调用 `model_reasoning_effort=medium`（39s→25s）
- [x] 记忆位置审计：全部在 `~/Desktop/AI 会议/council/` 内，无主目录泄漏

## 进行中 / 计划
- [ ] 秘书功能（读全部对话 → 五块纪要 → 存 sessions/，不写共享记忆 R7）— Codex 搭建中
- [ ] 流式改为【阶段性进度提醒】：codex exec 不吐增量，放弃假逐字，发送后显示"{角色}思考中…"动态状态，整段返回后呈现
- [ ] **话题/轮次管理（重点需求）**：
  - 每轮讨论 = 一个独立话题文件夹 `council/topics/<topic-id>/`，内含 meta.json + memory/shared + transcripts + sessions
  - 角色【只读当前话题】的对话与背景 → 新话题不被旧讨论污染
  - 顶部话题选择器 + 新建话题 + 删除话题（批量清空本轮，删前确认）
  - 共享记忆（项目背景）随话题走（每个项目/课题独立背景）
  - 需把现有扁平 transcripts 迁移进默认话题，不丢数据

## 待做：背景共享面板（方案 A，已定）
- 顶部/侧边加「项目背景」面板：文本框 + 保存按钮，直接编辑当前话题的 `memory/shared/project-background.md`
- 角色回答前自动读该背景（局外人除外，保持零背景）
- 背景随话题走（每话题独立），engine 需新增 readShared(topicId) / writeShared(topicId, text) 并导出
- 排在话题管理之后做（依赖按话题存背景的结构）

## 待做：聊天区固定高度 + 内部滚动（话题任务后立即做）
- 现状问题：workbenchShell/chatPanel 用 min-height:100vh → 整页被撑长、滚的是整页
- 改法：外层壳 height:100vh（非 min-height）+ chatScroll flex:1 + overflow-y:auto
- 效果：话题栏/角色头/输入框固定，仅聊天内容超出时在其内部滚轮滑动
- 注意：要等话题任务写完 globals.css 再改，避免覆盖冲突

## 待做：注册加固 + 管理员账号（P3 完成后立即做）
- 注册安全加固（用成熟框架，不手搓）：
  - zod 做输入校验 + 密码强度（≥8位，字母+数字）
  - 轻量 rate-limiter 对 register/login 按 IP 限流（防爆破/刷号）
  - bcrypt(已有,强度12) + Auth.js(已有 CSRF/JWT)
  - admin 权限：role 字段 + 服务端校验，普通用户不能越权
- 建管理员账号：邮箱 + 密码见私有记录 / role=admin（敏感信息不入仓库）
  - 走脚本直接创建（bcrypt哈希），不受前端强度规则限制
  - 提醒用户：正式上线前换更强密码

## P4 配额与后台 · 定稿规格（待加固完成后做）
- 普通用户默认配额：500000 token（一次性，用完 admin 手动续）
- 管理员配额：10000000 token
- 配额模式：一次性，不做周期重置
- 单次输入上限：4000 token（防贴长文烧钱）→ 超限拒绝
- 请求冷却：同用户两次请求间隔 ≥3 秒 → 否则 429
- 配额拦截：每次角色/秘书调用前查 tokenUsed<tokenQuota，超额 402/403 中文提示；调用后累加 tokenUsed + 写 UsageLog + Message.tokensIn/out
- 前端用量条：顶部"已用X/配额Y"，接近上限变红
- admin 后台 /admin（requireAdmin 保护）四功能：用户列表 / 用量查看 / 改配额 / 封禁删号

## 已知限制
- `codex exec --json` 仅发 `item.completed`，无增量事件 → 无法做真逐字流式
- dev server 必须用 Homebrew node 启动（`PATH=/opt/homebrew/bin:$PATH npm run dev`），否则 SWC 签名报错
