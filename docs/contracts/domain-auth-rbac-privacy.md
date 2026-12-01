# Phase 0：域名、认证、RBAC 与隐私契约

冻结日期：2026-11-30。与[唯一基线](baseline-and-convergence.md)、
[存储/Agent 契约](storage-and-agent-contracts.md)共同生效。
当前基线为两级 `member/admin`；下述五级角色及 `authz_version` 是 Phase 1 必须实现的演进接口，
Personal Agent 是 Phase 2 接口，不代表当前服务已支持。

## 1. Dual-Domain Topology（冻结）

| 面 | 固定入口与构建 | 允许职责 / 禁止事项 |
| --- | --- | --- |
| Public archive mirror | `https://lab.sage.org.ai/auto-research-report-website/`；GitHub Pages 公开档案镜像；`VITE_WORKBENCH_MODE=public` | 公共日报/专题/MOD；只通过 `VITE_WORKBENCH_ORIGIN` 链接到固定工作台；零 secret、零工作台 Cookie/会话调用、零 tunnel discovery |
| Main site / workbench | [https://workbench.sage.org.ai/](https://workbench.sage.org.ai/)；当前主站与研究工作台，使用根路径 `/` | Named Cloudflare Tunnel -> Website loopback；同源 SPA、GitHub OAuth callback、浏览器 API、未来 Personal Agent SSE |
| Internal engine | 本仓库 `engine/src/research_execution` 的独立 loopback listener；不在 tunnel ingress 中 | 只接收 Website 的 Internal Execution Protocol v1；零浏览器认证/CORS/直接访问 |

私人 SPA 必须来自已校验 `workbench-release.json` 的独立构建：
`mode=workbench`、`api=same-origin`、`base=/`、精确 sourceCommit/文件哈希。
`scripts/build-workbench.mjs` 当前内部构建开关为 `VITE_WORKBENCH_MODE=enabled`；
回执的 `mode=workbench` 是发布接口。公开 Pages 的会话与 API 不得被代理到私人域名。
Named Tunnel 只路由 Website，不暴露 Engine；禁用 Quick Tunnel 与旧匿名接口回退。
执行包与 Website 使用独立环境；固定未修改日报程序、`.test-producer`、`.engine-venv`
及 `RESEARCH_ENGINE_PYTHON` 双 TCP 验证遵守[唯一基线](baseline-and-convergence.md)。

## 2. Authentication & Default Allowlist Admission

- GitHub OAuth 2.0 + PKCE（S256）；一次性、限时 state/code verifier 绑定同一次登录，
  callback 必须与固定工作台 origin/已配置 OAuth App 完全匹配。只信 GitHub 稳定 numeric ID，
  login 名称只是显示字段，不能据名称自动授权。
- 同源 session Cookie 必须 `HttpOnly`、`Secure`、`SameSite=Lax`；
  改写/付费/撤销操作使用绑定会话的 CSRF token，并验证请求 Origin。
  OAuth secret、engine token 与 session token 禁止进入 VITE、URL query、日志或公开资产。
- `WORKBENCH_ORIGIN` 必须是精确固定 HTTPS origin；拒绝凭据、query/fragment、额外路径、
  伪装 host 与 `.trycloudflare.com`（含其子域）。callback/链接不接受浏览器提供的任意 origin。
  显式本地 loopback HTTP 仅供隔离开发，不是生产域名回退。
- 默认**白名单准入**：OAuth 成功本身不赋予研究权限。未开通用户固定显示：
  **研究查询须由管理员开通，访客无权限使用。**
  未准入/已停用身份不能通过旧会话、直接 API、SSE 或公开静态页面获得研究能力。
- `WORKBENCH_BOOTSTRAP_GITHUB_ID` 仅用于可信初始管理员引导；不能从请求参数获取，
  不能在每次启动时重新激活被撤销/停用的账号。后续成员由 Admin 显式准入。
- `WORKBENCH_REVOCATION_DIR` 是独立持久、私有的撤销事实源，恢复旧备份必须先应用最新事实，
  不得用旧快照覆盖。停用/撤销即时拒绝访问；既有已接受研究任务在 logout 后继续，
  disable 则取消 unsent/in-flight 工作并对账，re-enable 不恢复已取消任务。
  Agent 主动断开/取消与研究 logout 语义不同，见 SSE 契约。

## 3. 五级 RBAC：精确权限矩阵

所有非公开权限均以“当前 active、已准入、epoch 有效”为前提。
`本人` 表示服务器从 session 推导 owner；任何 role 都不得接受浏览器 owner 参数作授权。
`限额` 表示同时满足对应账本的所有配额，Admin 不享有无限额度。
Viewer 是已准入的只读角色，仍保留本人数据删除权；Researcher 才能发起付费/Agent 工作。
Maintainer 增加公共发布职责；Admin 增加成员治理和严格限定的研究监督。

| 能力 | Anonymous | Viewer | Researcher | Maintainer | Admin |
| --- | --- | --- | --- | --- | --- |
| 读取公共日报/专题/MOD | 允许 | 允许 | 允许 | 允许 | 允许 |
| 本人研究目录/在线报告读取 | 拒绝 | 本人 | 本人 | 本人 | 本人 |
| 创建/重命名本人 study | 拒绝 | 拒绝 | 本人 | 本人 | 本人 |
| 删除本人研究/在线或冷归档报告 | 拒绝 | 本人 | 本人 | 本人 | 本人 |
| 提交/重试付费 Deep Research | 拒绝 | 拒绝 | 本人+研究限额 | 本人+研究限额 | 本人+研究限额 |
| 本人既有 Agent 对话/草稿/记忆读取、导出、删除 | 拒绝 | 本人 | 本人 | 本人 | 本人 |
| Agent 新 turn、工具执行、草稿/记忆写入 | 拒绝 | 拒绝 | 本人+Agent 限额 | 本人+Agent 限额 | 本人+Agent 限额 |
| 日报/topic/MOD 复核与发布 | 拒绝 | 拒绝 | 拒绝 | 允许 | 允许 |
| 成员准入/角色/停用、配额管理、管理员审计 | 拒绝 | 拒绝 | 拒绝 | 拒绝 | 允许 |
| 他人研究记录及在线/冷报告监督读取 | 拒绝 | 拒绝 | 拒绝 | 拒绝 | 仅显式审计只读路由 |
| 他人研究内容写入/删除 | 拒绝 | 拒绝 | 拒绝 | 拒绝 | 拒绝 |
| 他人 Personal Agent 内容读取/写入 | 拒绝 | 拒绝 | 拒绝 | 拒绝 | 拒绝 |
| Agent 元数据/聚合运维监督 | 拒绝 | 拒绝 | 拒绝 | 拒绝 | 仅无内容元数据 |

本人报告读取仍受 30d cutoff；任何普通 owner route 均无 Admin 特权。
Viewer 不能修改记忆；删除权是避免降权后无法清除本人数据的明确例外。
发布权限不能自动改变研究归属、成员角色或获取运行时 secret；公开发布仍须内容复核/发布凭据。
停用用户拒绝全部私人接口，不影响其未删除研究材料由 active Admin 依法定产品边界只读监督。

### Phase 0 -> Phase 1 映射与授权 epoch

显式迁移映射 `member -> Researcher`、`admin -> Admin`；
现有 active 用户及新授权主体初始 `authz_version = 1`，原 disabled 状态保持。
Viewer/Maintainer 只能显式分配，不能由 GitHub 组织信息、显示名或客户端自报推导。

`authz_version` 是每个用户持久的单调授权 epoch，与 session TTL、OAuth token、
研究 schema/version 均不同，不能减小、复用或因重启/恢复归零：

1. **任何角色变更（含升级）、权限降级、disable、re-enable 或强制全局撤销**
   都在同一数据库事务原子更新权限状态、`authz_version = authz_version + 1` 和无内容审计。
   并发变更不得丢失增量。普通 logout 撤销当前 session；全局强制退出同时递增 epoch。
2. Session 保存签发/重新授权时的 epoch。每次敏感 HTTP API（含报告 GET/HEAD、修改、
   付费提交和缓存条件请求）先核验当前数据库 active/role/epoch、最新撤销事实及 owner。
   epoch 不匹配即拒绝并要求重新认证；不等待 Cookie/TTL 到期，不信任客户端 epoch。
3. SSE connect/reconnect、每个工具调用、内容事件发出及记忆提交前核验同样状态；
   active stream 订阅撤销信号，无内容活动时至多 15s 复核一次并停止已撤销流。
   重连的 `Last-Event-ID` 不延续已失效授权，撤销不会因为心跳或重试恢复。
4. 权威状态不可读时 fail closed；不得使用 TTL 内的旧 role/epoch 缓存继续敏感操作。
   最新撤销目录先阻断访问，随后幂等对账 epoch；恢复旧备份不得降低已确认 epoch。

验收必须包含两个并发角色变更、旧 Cookie、旧 CSRF、持续 SSE、重连及旧备份恢复；
降权后的第一项新敏感操作必须失败，不允许等待会话自然到期。

## 4. Privacy & Supervision Boundary：硬红线

### 研究监督：显式、审计、只读

Admin 监督仅限**未删除、仍保留的研究记录及在线/冷研究报告**，不是全站私人内容权限。
仅允许以下研究入口（可读目标已停用成员，执行者必须是 active Admin）：

- `GET /api/admin/research/records` 及 `GET /api/admin/research/records/{job_id}`。
- `GET /api/admin/research/reports` 及 `GET /api/admin/research/reports/{report_id}`。
- `GET|HEAD /api/admin/research/reports/{report_id}/report.{html|json|pdf}`。

`job.admin_read` / `report.admin_read` 审计记录实际 actor、target owner、对象、格式、
结果与时间，零问题/报告正文。列表、详情、HEAD、条件读取均不得漏审计。
普通 owner routes 始终执行 owner/parent 校验；没有 admin write/delete override。
所有者删除持久化后立即对**所有角色**拒读，物理 purge、缓存、已归档状态或备份不能绕过。
自然过期不是删除：owner 不能读 cold，仍可删除；Admin 只能通过上述入口读未删除 cold。

### Personal Agent：管理员默认不能读取内容

**管理员不能默认读取成员 Personal Agent 的 conversations、scratchpads 或长期个人 memory。**
Phase 2 的 `agent_sessions`、`agent_messages`、`agent_memories`（逻辑表名）
必须 owner-only；禁止创建任何管理员 Agent chat/memory 内容读取 API，
禁止通过 admin 搜索、研究监督、调试导出、工具日志或 SSE 重放间接读取。

Agent 管理仅允许 quota 使用量、活跃 stream 数、rate-limit/error 指标等元数据/聚合：
可记 owner ID、对象 ID、时间、模型标识、token/cost 数值及固定错误码；
**零 prompt、response、tool 输入输出、草稿、memory body**，包括 ledger/audit/metrics。
研究报告监督权限不能传播到生成它的私人 Agent 会话或记忆。
owner-only 检查同时覆盖正文、引用、附件、流事件、历史重放、导出与删除；
猜到 ID、Admin 角色或拿到过期缓存键均不授予访问。

Phase 2 验收必须用两名 owner + Admin 证明跨用户 HTTP/SSE/重放/导出均拒绝，
并检查账本/审计/错误/运维投影中没有任何私人内容。备份仍按私有数据治理，
不能作为应用管理员的内容查看入口。
