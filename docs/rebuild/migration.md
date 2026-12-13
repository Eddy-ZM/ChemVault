# 公开目录迁移与回退

基线提交为 `66bb10a`。构建从 `data/*.js` 生成既有 `data/public-record-index.json`，再由 `web/catalog/migrate.mjs` 读取公开记录。构建期的 `legacy-data.mjs` 从同一批受版本控制的脚本补回来源、教学案例和被省略的字段。此步骤不接收用户文件，不查询第三方，不写 D1 或浏览器存储。站内原资料沿用仓库 [许可](../../LICENSE)，外部数据库与文献保留各自归属。

## 核对与重跑

在仓库根目录安装依赖后执行以下命令。构建摘要写入 `dist/v1/migration.json`。最后一条输出逐条旧网址、新网址、处置类别和编辑状态，可以重定向到本机文件。

```sh
npm run build
node --test tests/v1-catalog.test.mjs
node web/catalog/report.mjs
node web/catalog/report.mjs --routes
```

每次都从原索引重新投影，结果不追加到上次输出。标识为 `type:id`，冲突或不可构建的键会使构建失败。未按名称、分子式、CAS 或 CID 合并任何记录。例子包括 `reagent:ethanol` 与 `compound:ethanol`，以及同为 C₈H₈O 的苯乙酮与氧化苯乙烯。搜索同时支持别名、Unicode 下标、CAS、CID 和已有 InChIKey，SMILES 仅按原字符串区分大小写匹配。

## 数据去向

基线 v0.2.4 共 13 类、10,000 条，逐键保留，合并 0 条、丢弃 0 条。新加环己烷椅式构象文章和环己烷、水两个分子条目后，共有 10,003 个唯一公开地址，含 40 个带结构的分子。旧记录全部保留待复核状态。

| 旧记录分类 | 条数 | V1 展示与审阅 |
|---|---:|---|
| 原有参考条目 | 384 | 保留身份、可读正文与可追踪来源。研究和光谱案例标为教学示例。 |
| 试剂通用模板 | 210 | 保留标题、目录记法、用途主题及检索词，移除整类套用的条件、机理与操作建议。 |
| 按碳数生成的 `syscat-*` | 9,406 | 保留生成标记和站内检索地址，页面使用 `noindex`。类别及候选式无法确定异构体，不自动赋予结构。 |

- 旧索引中的 9,478 个 compound 包括上述 9,406 个生成条目。其余为 reagent 300、material 49、route 38、reaction 32、mechanism 32、reactant 25、concept 22、source 7、method 5、research-case 4、dossier 4 和 spectroscopy 4。试剂、材料的 `formula` 常含缩写、混合物或文字描述，移至 Catalogue notation。
- formalin、peroxide、bicyclic aromatic hydrocarbon、hydrogen chloride、bleach、permanganate、dextrose 保留为检索词。溶液、类别、相关物质或更具体的立体形式不能直接充当同一化学身份的证明。参见 [CDC 的 formalin 条目](https://www.cdc.gov/niosh/npg/npgd0294.html)和 [IUPAC 的 peroxides 词条](https://goldbook.iupac.org/terms/view/P04510)。
- 旧版的 9,869 组安全字段和 81 个 maturity 分数只留在兼容数据中。公开界面与新检索词不沿用自动填充的危险分级、处置建议和成熟度。缺失数据表示未评估。以水为例，旧版套用了易燃溶剂提示，V1 已隔离。
- 补回 75 条记录的外部链接，包括 42 条原记录中的 PubChem 链接、22 个概念、4 个案例和 7 个来源目录条目。参考数据库首页以背景来源列出。举例可直接打开 [Beer–Lambert law](https://goldbook.iupac.org/terms/view/B00626)、[Electrophile](https://goldbook.iupac.org/terms/view/E02020) 和 [PubChem CID 241](https://pubchem.ncbi.nlm.nih.gov/compound/241)。无可追踪外部来源的记录保留 ChemVault 本地出处。模型来源另见 `web/content/structures`。
- 双重收录的 `route-alkene-epoxide` 和 `route-carboxylic-acid-amide` 原来按起终点仅索引首项。现将第二种表述单列在同一条目，保留差异。旧 `data/chemvault-data.json` 是较早快照，其中的 `ehrlich-reagent` 和旧版 `h2pd` 可在原文件追查。现行索引以当前脚本中的 `mpv-reduction` 和 `h2pd` 为准。
- `data/reagent-megalibrary.js` 的 297 行原材料有 2 行已存在、210 行进入当前索引，余下 85 行受原版 300 条上限影响从未进入现行索引，原文件保留待复核。另有 129 个辅助项目保留原文件，包括谱带、元素、测验与证据标准 52 个，研究与 dossier 辅助资料 18 个，方法与光谱附表 18 个，材料附表 25 个，工作台筛选与复核项 9 个，以及外部目录 7 个。未将辅助项目计为独立科学条目。

## 旧链接

下表按 `web/catalog/legacy.js` 的解析规则列出。旧页带或不带 `.html` 均可解析。若记录缺失或身份不唯一，保留原标识进入搜索。不会基于同名条目猜测结构。

| 入口 | 目标 |
|---|---|
| `/index.html`、`/home` | 首页，带 q 进入全站搜索。 |
| `/pages/platform.html` | `/knowledge`，保留可用的主题或检索条件。 |
| `/pages/search.html?q=…`、`/compounds` | 搜索或对应目录。scope 映射类型，domain、family、facet 映射主题，tag 并入检索词。旧分数、排序和精确短语开关不复用。 |
| `/pages/record.html?focus=compound%3Acaffeine`、`?type=compound&id=caffeine` | `/molecules/caffeine`。其他类型落在 `/knowledge/<type>/<id>`。旧 imported、PubChem、PubMed 私人导入入口转向 `/vault`。 |
| `/pages/workbench.html?id=…` | 旧版默认选中反应，转到对应反应条目。可唯一识别且有结构的分子转入工作台，缺结构则查看分子详情。保留 routes、materials、mechanisms、evidence 页签的语义及反应路线起终点。 |
| `/pages/app.html?view=…` | reaction-workbench、research-desk、dossier-system、molecule-explorer 分别转往反应、研究案例、dossier、分子库。展示用面板转向搜索。 |
| reagents、materials、methods、spectroscopy、dossiers、atlas、library | 有 ID 时打开对应条目，其他情况打开知识分类或检索结果。research 的 case 指向研究案例，原独立研究介绍保留在 `/archive/research`。 |

Pages 先将原有 `.html` 规范化为无扩展名地址，兼容页随后按公开索引解析目标并替换历史项。只有这一步依赖浏览器脚本，直接打开新详情可读完整静态正文。旧地址无脚本时提供检索入口。`sitemap.xml` 只含 597 个非生成详情、4 个主公开页面和 18 个二级公开页面，排除私人、搜索与过渡地址。页面标记和实际 HTTP 状态均在验收中核对，搜索引擎实际收录未验证。

原 `pages/` 中 13 个应用入口采用上述兼容页，另 19 个介绍、文档索引、服务说明、反馈及账户请求页保留地址并接入统一外壳。研究介绍单列归档，隐私与条款两份独立文档保留法律正文。`/pages/sitemap` 可访问站内目录。原商业、反馈和合规表单继续使用其既有处理器。管理端、API、Apple 应用、独立文档、用户、文件、邮件和建模服务保持各自边界。

## 恢复

公开目录坏包可切回原 Pages 部署，或在独立干净检出中以 `66bb10a` 重新执行 `npm ci` 和 `npm run build`，复核原页面、契约后按既有发布流程处理。该迁移不需要运行 SQL、反向灌种、修改绑定或切换文档、文件、身份服务。旧版不能读取 V1 工作空间。回退前在 My Vault 导出完整备份，保留同源浏览器数据，恢复 V1 后在新浏览器上下文核验导入。旧 localStorage 原值保留，不通过公共索引恢复私人记录。
