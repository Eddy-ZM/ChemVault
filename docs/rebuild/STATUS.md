# ChemVault V1 · 2026-12-13

目标为从知识条目打开指定构象，选择、测量、标注、写笔记，保存后刷新恢复，备份在新浏览器导入。分支 `codex/chemvault-v1`，可回退基线 `66bb10a`。未获生产发布授权。

- 基线为原生 JS、静态 HTML、npm 和 Cloudflare Pages，`dist` 与 Pages Functions 分开，D1 绑定 `DB`。本机 Node 24.18，CI 22。原有 API、环境变量与 api-security 测试共四个未提交文件保持原样。独立账户、文件与文档服务不变。
- `data/*.js` 经 record-utils 和 generate-public-index 生成 10,000 条、13 类公开记录。原搜索有站内与外部数据，旧工作台按反应筛选，部分个人数据在 localStorage。模板条目、安全提示及成熟度不能当审核依据。保留原数据契约与旧查询，迁移按 type + id 定位。
- `npm test` 73/73、`npm run contract:verify`、`npm run build` 基线通过。原始日志在本机 `.cache/rebuild/baseline-*`。预览只用本地绑定。
- 首次流程已运行。构建静态页与 40 个 PubChem 构象，OpenChemLib Worker 读取，IndexedDB 事务保存。三个引擎运行 `node web/qa/flow.mjs` 从椅式条目进入工作台并操作，刷新、导出后在新上下文恢复，原件、附件和状态逐字段一致。证据在 `.cache/rebuild/flow/`、`b-stage*.log`。阶段测试 100/100。工具链提交 `f4da330`。
- 数据与存储 `8457418`，知识条目到工作台 `cc7125b`。首页、公开检索、个人库与 10,003 条详情已接通。三引擎复测含 My Vault 重开，72 个页面与尺寸组合均无横向溢出，24 次 axe 无违规报告。见 `.cache/rebuild/{flow,screens}/`。
- 目录与个人库 `78e0b86`。已修正受限存储、画布降级、备份来源和满库回收等问题。`node web/vault/check-data.mjs` 验证 40 个结构和 55,985,742 字节备份。`npm test` 103/103，契约通过。本地预览 `http://127.0.0.1:8788`。
- 兼容与来源绑定 `61a3751`。`web/qa` 完成 3 引擎主流程、键盘与触控、19 组旧链接、异常、44 组二级页、站点地图和性能检查。完整构建检查 10,003 个地址及 40 个模型，公开地图 619 项。证据在 `.cache/rebuild/e-*.log` 及各检查同名目录。
- 下一步从分支归档执行 Node 22 干净安装和构建，复测最终预览与性能，补充交付指引。无外部阻塞。保留原生产环境待确认。
