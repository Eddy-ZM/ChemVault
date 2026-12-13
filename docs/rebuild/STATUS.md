# ChemVault V1 · 2026-12-13

目标为从知识条目打开指定构象，选择、测量、标注、写笔记，保存后刷新恢复，备份在新浏览器导入。分支 `codex/chemvault-v1`，可回退基线 `66bb10a`。未获生产发布授权。

- 基线为原生 JS、静态 HTML、npm 和 Cloudflare Pages，`dist` 与 Pages Functions 分开，D1 绑定 `DB`。本机 Node 24.18，CI 22。原有 API、环境变量与 api-security 测试共四个未提交文件保持原样。独立账户、文件与文档服务不变。
- `data/*.js` 经 record-utils 和 generate-public-index 生成 10,000 条、13 类公开记录。原搜索有站内与外部数据，旧工作台按反应筛选，部分个人数据在 localStorage。模板条目、安全提示及成熟度不能当审核依据。保留原数据契约与旧查询，迁移按 type + id 定位。
- `npm test` 73/73、`npm run contract:verify`、`npm run build` 基线通过。原始日志在本机 `.cache/rebuild/baseline-*`。预览只用本地绑定。
- 进行中：静态内容与模块化前端、Worker 结构处理、IndexedDB 事务存储。先验证环己烷椅式构象的完整流程，再接通全站目录与迁移，验证异常、无障碍、三引擎和部署产物。
