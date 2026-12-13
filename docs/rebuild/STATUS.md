# ChemVault V1 · 2026-12-13

分支 `codex/chemvault-v1`，最新应用提交 `069bba0`，可回退基线 `66bb10a`。主流程为条目 → 指定构象 → 选择、测量、标注、笔记 → 保存 → 刷新与重开 → 导出 → 新上下文导入。

- **A** · `f4da330`。原站为静态 HTML、原生 JS、npm 和 Cloudflare Pages。原有站内与外部检索、反应筛选、表单和 localStorage。基线 `npm test` 73/73、契约与构建通过。API、环境文档和安全测试共四个原有未提交文件留在工作区。
- **B–C** · `8457418`、`cc7125b`、`78e0b86`。复用公开索引与 Pages，静态正文支持直达，Worker 隔离解析，IndexedDB 提供免登录事务保存。保留 13 类 10,000 个旧键，新增 3 条，40 个构象，原条目均待复核。五类页面及四个主入口已接通。参见[迁移](migration.md)、[结构](chemistry.md)与[本地恢复](storage.md)。
- **D–E** · `61a3751`、`96084f4`、`069bba0`。补齐来源校验、失败保护、无 WebGL 降级、旧链接、键盘与触控。逐键复查发现配额重试后旧提示残留。已修复并验证焦点、提示、保存与刷新恢复。`npm test` 103/103，`npm run test:data`、`npm run test:engines`、`npm run contract:verify`、`npm run build`、`npm run verify:build` 已通过。
- **F** · `069bba0` 独立安装 Node 22，97/97 通过。构建和工作区 Node 24 产物仅清单时间不同。`npm run test:browser`、`npm run test:performance` 通过。三引擎在两个预览均按文章进入工作台并验证导出后在新上下文恢复一致。详见[验收、截图和限制](validation.md)。本机日志在 `.cache/rebuild/g-*`、`clean-069bba0-*`。
- **交付** · [验收预览](http://127.0.0.1:8790/knowledge/cyclohexane-chair) 仅本机运行。重启按[维护文档](architecture.md)运行 `npm ci` 与 `npm run dev`，默认 8788。不同端口不共享浏览器数据，请先导出。无 V1 代码阻塞。仅生产发布待授权，确认后核实当前 Pages 部署与绑定，再按原流程发布和复测。
