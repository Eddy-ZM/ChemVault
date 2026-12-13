# ChemVault V1 维护与发布

## 本机预览与验收

使用 Node.js 22 或 24、npm 和带完整历史的 Git 检出。旧公开索引时间戳取自最近一次数据提交，测试也会再生成索引。请从有完整历史的干净分支执行以下命令。四个主入口不需要凭据或数据库种子。

```sh
npm ci
npm test
npm run contract:verify
npm run build
npm run verify:build
npm run preview
```

打开[本机首页](http://127.0.0.1:8788/)或[环己烷椅式条目](http://127.0.0.1:8788/knowledge/cyclohexane-chair)，按 [README](../../README.md) 体验保存与恢复。本地 Wrangler 从 `dist` 提供 Pages 路由并启用本地 D1。根目录 HTML 用于兼容与迁移。改动后用 `npm run dev` 重新构建和启动。

若从 `git archive` 验收，在测试和构建子进程中把 `GIT_DIR` 指向同一提交的原仓库 Git 目录，把 `GIT_WORK_TREE` 指向解包目录。仅用于读取提交日期与核对差异。在父仓库内部直接运行无历史的归档，生成器可能读取空日期。遇到此情况应接回正确历史，先执行 `npm run data:public`，确认 `git diff --exit-code -- data/public-record-index.json` 再运行全套检查。常规部署使用完整检出，避免此额外步骤。

保持预览运行，在第二个终端复测。第一条仅在该环境还未安装匹配的浏览器时执行。

```sh
npx playwright install chromium firefox webkit
npm run test:data
npm run test:engines
npm run test:browser
npm run test:performance
```

浏览器检查使用临时资料，日志和截图写入 `.cache/rebuild/`。另设本机端口时，给站点测试进程设置 `CV_PREVIEW` 为预览地址。不同端口的浏览器数据独立。实际覆盖见[验收报告](validation.md)。

## 入口与边界

原站使用静态页、共享原生 JS 和 Pages Functions。原搜索、目录和表单有实际数据，旧工作台以反应系统、路线和筛选为主。文档、文件、身份、邮件、独立建模和原生应用有各自入口。V1 保留一套 npm 构建和 Cloudflare Pages 部署，逐页生成英文 HTML，JavaScript 增强交互。公开文章与详情可在脚本加载前阅读。这个规模下，目录检索与个人存储可完全在浏览器完成。原 D1 业务和管理员接口不参与工作空间保存。

| 模块 | 职责和依据 |
|---|---|
| `scripts/build-pages.mjs`、`web/build.mjs` | 沿用公开契约，打包本地资源与许可，输出稳定地址、兼容入口和真实 404。禁止将根目录当作部署产物，旧 `dev:source`、`deploy:source` 别名改用相同的 `dist` 流程。 |
| `web/pages`、`web/ui`、`web/app.js` | 同一导航和浅色组件。表单按原站处理器接入，独立法律文档保留原文。主页、正文和模型预览无须下载完整编辑器。 |
| `web/catalog`、`web/content` | 来源快照、文章、结构及目录投影。搜索 Worker 只接收公开条件。外部查询按钮告知接收方和具体内容，PUG REST 适配器可取消，有 8 秒超时、短时缓存和限流。 |
| `web/chem`、`web/view` | 解析 Worker、二维映射与几何函数独立于画布。工作台按需加载 WebGL2。初始化失败或上下文丢失切换到软件绘制，仍不可用时提供 SVG 或原子表。 |
| `web/editor`、`web/vault` | 个人记录持有结构快照与来源，不写公开数据。私有地址使用片段中的随机 ID，防止笔记和标识被带入公开检索。保存、回收、恢复与并发检查在 IndexedDB 事务中完成。 |

公开分子按内部键关联来源和特定坐标版本。文章可以额外带入指定构象的示例标注。用户导入保留原件，单个结构版本内按源文件原子序号定位。 [结构约定](chemistry.md) 和 [存储约定](storage.md) 说明了校验及上限。

## 依赖与数据

- 构建使用锁定版本的 esbuild 0.28.1。OpenChemLib JS 9.26.0（BSD-3-Clause）处理 V2000 和二维图。Three.js 0.187.0（MIT）提供相机数学与按需加载的渲染器。Lucide Static 1.91.0（ISC，含所附第三方声明）按列表打包本地图标。三套运行资源许可随包写入 `dist/v1/*-LICENSE.txt`。
- 原站 Inter 与 Newsreader 沿用 SIL OFL。用 FontTools 4.65.0 和 Brotli 1.2.0 将三份原 TTF 无子集转换为 WOFF2，核对字符映射、字形顺序、水平字宽，保留 `assets/fonts/LICENSE-*.txt`。转换结果已入库，常规构建无需 Python。
- 2026-12-13 按明确 CID 冻结 40 份 [PubChem3D](https://pubchem.ncbi.nlm.nih.gov/docs/pubchem3d) 坐标及对应标识。原件、CID、构象编号和 SMILES 见 `web/content/structures`，示例见 [环己烷原件](https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/cid/8078/SDF?record_type=3d)。构建核对分子式、电荷、CID、构象编号和 SDF 与 SMILES 的 OpenChemLib IDCode。单构象不代表实验值或能量排序。出处和使用条件见 [PubChem 数据使用说明](https://pubchem.ncbi.nlm.nih.gov/docs/downloads) 与 [引用指引](https://pubchem.ncbi.nlm.nih.gov/docs/citation-guidelines)。仓库自身许可见 [LICENSE](../../LICENSE)。
- `web/qa` 用 Playwright 和 axe-core 验收，单元测试用 fake-indexeddb 注入失败。测试、个人备份与文档证据不进入发布目录。

## 发布与回退

1. 在干净的待发布提交运行 `npm ci`、`npm test`、`npm run contract:verify`、`npm run build`、`npm run verify:build` 及 `git diff --exit-code -- data/public-record-index.json sitemap.xml`。核对 [浏览器结果](validation.md)。只发布本分支已审阅的改动，排除原工作区的未提交文件。
2. 当前交付为本机 Pages 预览。远程预览沿用 [staging 配置](../staging-deployment.md)，先核对 Pages 项目 `chemvault` 的 Preview 与 Production 绑定分别指向不同的数据库，不能从仓库的单个默认配置推断线上隔离。只为 V1 预览时无需导入生产数据。
3. **生产发布待授权**。发布前记录上一份可用部署的 ID，复核目标分支和 `DB` 实际绑定。在确认的生产分支上合入验收过的提交，沿用既有 Pages 发布通道。仓库的手动命令为 `npm run deploy`，调用 `wrangler pages deploy dist --project-name chemvault`，由项目配置确定生产分支。已有 Git 自动发布时避免重复手动上传。不要变更域名、D1 表、生产数据、付费配置或独立服务。
4. 上线后核对首页、知识条目、分子、工作台、个人库、旧链接、404、站点地图和 `/api/health`。使用临时浏览器资料与公开示例手动复走保存、刷新、下载与新上下文导入，核对私人页响应头。不得拿真实笔记做部署测试。
5. 回退时在 Pages 恢复上一个已知正常的生产部署，复查上述路由。代码基线为 `66bb10a`，可在独立干净检出按原构建方法恢复。公开内容由版本控制的原数据重建。没有 D1 或域名改动，无需反向 SQL、重新灌种或切换绑定。旧站无法打开 V1 工作空间，保留同源数据，回退前导出完整备份。详见 [迁移清单](migration.md)。
