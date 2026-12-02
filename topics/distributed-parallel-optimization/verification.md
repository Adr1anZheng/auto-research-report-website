# Issue #138 验证记录

日期：2026-12-02。开发分支：`codex/distributed-parallel-optimization`。开工时远端 main 为 `0feae139fe68598389da1b0ad446e284b5d8fe72`，工作树干净；提交前远端更新，已无冲突 rebase 到 `09c1bb2624d8d374a3479198557dd6979b8e4e0b`。本次只交付可评审分支，不合并或部署。

## 交付与证据范围

- 导引与专题剖析双入口；4个问题、4张论文卡、3张PR卡；问题 p1 使用关联证据，不复制其他问题的卡片。
- 切分图、两节点拓扑、计算/通信教学交互和PP微批时间线均独立编写。教学数字是假设，不是模型性能预测。
- 复用现有布局、目录卡、剖析、弹窗、数据校验与路由；目录末尾追加，接入全站检索和社区内容索引。
- 维护源、原始版本与核读定位见 [README](README.md)、[论文来源](paper-sources.md)、[PR来源](pr-sources.md)。论文均为正文重点核读，未标全文精读。没有本地GPU/NPU复验；来源性能不代表本站复现结果。

## 自动检查

| 检查 | 实际结果 |
| --- | --- |
| `npm run check:topic-survey` | 通过：两个既有综述及新专题维护源/生成数据一致性 |
| 新专题测试 | 6/6通过：证据身份、教学边界、导航焦点、过滤检索/空结果、全部卡片深链接、参数归一化 |
| 目录与全站搜索 | 20/20通过 |
| 社区语料 | 19/19通过，三个PR各有唯一专题观察记录，维护碎片不重复入库 |
| `npm run build`（更新后的main） | 通过 TypeScript 与 Vite 生产构建；保留较大chunk警告（专题chunk约768kB），未把警告当作构建失败 |
| `python -m unittest discover -s scripts`（更新后的main） | 63项运行，62通过、1跳过，退出码0 |
| `npm test` | 已运行；脚本测试70项中69通过，1项Windows符号链接权限 `EPERM` 阻止继续，不标全绿 |
| 脚本其余检查 | 明确排除上述受限用例后69/69通过；workbench release 20/20通过 |
| 原开工基线完整Vitest，Node22 | 61文件、1191/1191通过 |
| 更新后的main完整Vitest，Node22 | 67文件：2054通过、7失败、12未执行；其中2个冻结bundle哈希失败恢复LF后定向group-mod 24/24通过；其余限制见下文 |

本机默认 Node v25.8.1 对现有测试的 localStorage/Blob 环境产生兼容问题；因此使用 CI 同主版本的 Node v22.23.5 复验，而非修改无关测试。Node22命令：`npx --yes --package=node@22 node node_modules/vitest/vitest.mjs run`。

更新后的main新增工作台测试有独立环境限制：`workbench-phase2c-live-server.test.mjs` 中5项依赖无扩展的Unix shell临时执行文件，Windows spawn 返回 `ENOENT`；`workbench-phase2c-fullstack-e2e.test.tsx` 的 beforeAll 找不到可导入 FastAPI/uvicorn 的Python，12项未执行。以上测试及 `phase2c-live-server.mjs` 与main一致，本专题未修改。需由仓库Linux CI与配置好的后端环境完成验收；本记录不声称最新main全套测试通过。

Windows `core.autocrlf=true` 还会改写6个冻结group bundle的行尾，导致哈希不符。已逐一确认内容与HEAD相同，仅在检查时还原HEAD的LF字节，未修改manifest或将bundle纳入提交；检查结束恢复原工作树状态。这是本地校验准备，不是专题数据改动。

## 浏览器检查

使用本机 Chrome 145.0.7632.160 / Playwright，1440×1000及390×844视口，开启 `prefers-reduced-motion: reduce`。不是实体手机或完整辅助技术审计。

- 导引章节点击后焦点移动到标题；教学选择器可展示通信抵消计算收益的反例。
- 导引/剖析切换、浏览器后退/前进，论文/PR筛选，关键词全文检索、空结果与重置。
- 七张卡片全部通过URL直达及刷新，包含问题/方法/效果边界与原始来源链接。
- Enter打开卡片，Escape关闭并还原焦点；重复Tab保持在弹窗内。
- 全局搜索 `66027` 可直达独立PR卡片；窄屏问题导航、详情和关闭可用，无横向页面溢出。
- 桌面/窄屏截图已人工查看；另捕获暗色主题截图。浏览器未报告页面运行异常。外部来源通过原文核读和href核对，不宣称所有外链在所有网络环境均可用。

可复跑脚本：`scripts/verify-distributed-parallel-browser.mjs`。先启动本地Vite服务，再临时安装 `npm install --no-save --package-lock=false playwright`（不改依赖声明），执行 `node scripts/verify-distributed-parallel-browser.mjs`；默认使用已安装Chrome及`http://127.0.0.1:5173/`，可通过`TOPIC_TEST_ORIGIN`设置含结尾斜杠的站点根URL。截图和结果写入被Git忽略的`.qa/distributed-parallel/`。完整本地测试日志也保存在该目录。

提交中附 [桌面导引截图](verification/desktop-guide.png) 与 [窄屏详情截图](verification/mobile-card.png)，供评审对照。它们是本地页面截图，不代表已部署。

## 待评审项

- 指南未提供“七问法”完整定义，维护源保留待对齐，不自行宣称完整符合。
- 核对首期问题粒度与平台适用边界，尤其#66027合入后的拓扑/后端审查、#22983不同证据层级和#23597无独立性能结论。
- Linux CI与后端环境相关测试结果需独立查看；无需为本专题安装或运行GPU/NPU推理环境。
