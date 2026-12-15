// This module never reads local storage, private files or remote services.
const greek = { α: "alpha", β: "beta", γ: "gamma", π: "pi", σ: "sigma", ε: "epsilon", δ: "delta" };
const normalize = text => text.normalize("NFKC").replace(/[‐‑‒–—−]/g, "-")
  .replace(/[αβγπσεδ]/g, char => greek[char])
  .replace(/\s+/g, " ").replace(/ ?\/ ?/g, "/").toLowerCase().trim();
const rank = row => row.article || row.hasStructure ? 0 : row.generated ? 2 : 1;
// Search-only labels for specific, structure-bound PubChem identities.
// An unassigned formula or a similar title never inherits these aliases.
const namesByCid = new Map([
  [2244,'阿司匹林'],[2519,'咖啡因'],[1983,'对乙酰氨基酚'],[240,'苯甲醛'],
  [7410,'苯乙酮'],[7501,'苯乙烯'],[338,'水杨酸'],[6342,'乙腈'],
  [8028,'四氢呋喃'],[931,'萘'],[7416,'硝基苯'],[8857,'乙酸乙酯'],
  [8471,'三乙胺'],[887,'甲醇'],[702,'乙醇'],[180,'丙酮'],[3283,'乙醚'],
  [1140,'甲苯'],[6344,'二氯甲烷'],[6212,'三氯甲烷'],[8058,'正己烷'],
  [241,'苯'],[996,'苯酚'],[712,'甲醛'],[176,'乙酸'],[222,'氨'],
  [784,'过氧化氢'],[807,'碘单质'],[6115,'苯胺'],[679,'二甲基亚砜'],
  [6228,'N,N-二甲基甲酰胺'],[1049,'吡啶'],[7918,'乙酸酐'],[243,'苯甲酸'],
  [24408,'溴单质'],[24526,'氯气'],[681,'多巴胺'],[7967,'环己酮'],
  [8078,'环己烷'],[962,'水']
]);
// These public entries have their own record keys. Do not assign a compound's
// structure or CID to a similarly named reagent or a worked example.
const labelsByKey = new Map([
  ['reagent:cyclohexane',['环己烷']],
  ['mechanism:sn1',['单分子亲核取代']],
  ['material:graphene-oxide',['氧化石墨烯','石墨烯氧化物']],
  ['compound:chlorobenzene',['氯苯']],['compound:bromobenzene',['溴苯']],
  ['spectroscopy:aldehyde-vs-ketone',['醛与酮的鉴别','醛酮鉴别','醛和酮']],
  ['spectroscopy:halogen-isotope',['卤素同位素峰','氯溴同位素','氯和溴']],
  ['reaction:suzuki-miyaura-platform',['铃木偶联','铃木宫浦偶联']]
]);
// Preserve identifier namespaces. A bare number may match a public CID, but a
// request explicitly labelled CAS must never be interpreted as that CID.
function identifier(text) {
  return normalize(text)
    .replace(/^(?:pubchem )?cid[: ]+(\d+)$/, "$1")
    .replace(/^cas(?: rn)?[: ]+(\d{2,7}-\d{2}-\d)$/, "$1")
    .replace(/^inchikey[: ]+([a-z]{14}-[a-z]{10}-[a-z])$/, "$1");
}

/** Small public projections only. No attachments, full source records or rendered HTML. */
export function makeIndex(records) {
  return records.map(record => {
    const { key, id, url, title, type, typeLabel, topic, formula = "", generated = false } = record;
    const row = {
      key, id, url, title, type, typeLabel, topic, formula, generated,
      hasStructure: !!record.hasStructure, article: !!record.article
    };
    if (record.aliases?.length) row.aliases = [...record.aliases];
    const labels = labelsByKey.get(row.key);
    if (labels) row.aliases = [...new Set([...(row.aliases || []), ...labels])];
    if (record.identifiers?.length) row.identifiers = [...record.identifiers];
    if (record.identity?.SMILES) row.smiles = record.identity.SMILES;
    if (row.hasStructure && record.identity?.CID) {
      row.cid = record.identity.CID;
      const name = namesByCid.get(row.cid);
      if (name) row.aliases = [...new Set([...(row.aliases || []),name])];
    }
    if (record.sources?.length) row.references = record.sources.length;
    if (!generated) {
      const sections = record.sections || [];
      const notation = sections.find(section => section.title === "Catalogue notation")?.items[0];
      if (notation) row.notation = normalize(notation);
      // Preserve the old search intent only for reagent entries explicitly
      // documenting this transformation in the reduction category.
      if (type === "reagent" && topic === "Reduction" && sections.some(section =>
        section.title === "Transformations" && section.items.some(item =>
          /\bketones? to (?:secondary )?alcohols?\b/i.test(item)))) row.ketoneReduction = true;
      const terms = [
        ...(record.tags || []), record.summary,
        ...sections.flatMap(section => section.title === "Catalogue notation" ? [] : section.items || [])
      ].filter(Boolean);
      const words = normalize(terms.join(" ")).split(/\s+/);
      row.terms = [...new Set(words)].join(" ");
    }
    return row;
  }).sort((a, b) => rank(a) - rank(b));
}

function score(row, term, words, original, id) {
  const title = normalize(row.title);
  if (term === row.key || title === term || row.id === term) return 100;
  if (row.ketoneReduction && term === "ketone to alcohol") return 99;
  if (row.aliases?.some(alias => normalize(alias) === term)) return 95;
  if (row.identifiers?.some(value =>
    value === row.smiles ? value === original : identifier(value) === id)) return 95;
  if (row.notation === term || (row.formula && normalize(row.formula) === term)) return 90;
  if (title.startsWith(term)) return 80;
  if (title.includes(term)) return 70;
  // Keep signed identifiers and chemical punctuation intact. A partial formula
  // must not conflate separate compounds with distinct compositions.
  const fields = [row.key, title, row.typeLabel, row.topic, ...(row.aliases || [])];
  const text = normalize(fields.join(" ")) + " " + (row.terms || "");
  return words.every(word => text.includes(word) || normalize(row.formula) === word ||
    row.notation === word || (word.includes("/") && row.notation?.includes(word))) ? 40 : 0;
}

// Only strip explicit requests to look something up. Keep identifiers and
// chemical punctuation intact and show all entities that share a formula.
function queryText(input) {
  const q = input.trim();
  const en = /^(?:show me |find |look up |what is )(?:the )?(?:(?:3d )?(?:structure|model) of )?(.+?)\??$/i.exec(q);
  const zh = /^(?:请)?(?:查找|查询|搜索|查看)\s*(.+?)(?:的(?:三维|3D|分子)?结构)?[？?]?$/iu.exec(q);
  const structure = /^(?:the )?(?:3d )?(?:structure|model) of (.+)$/i.exec(q) ||
    /^([\p{Script=Han}]+)的(?:三维|3D|分子)?结构[？?]?$/iu.exec(q);
  return (en || zh || structure)?.[1].trim() || q;
}

function matchReason(row,relevance,term) {
  if (relevance===100) return normalize(row.title)===term?'Exact name':'Record ID';
  if (relevance===99) return 'Transformation';
  if (relevance===95) {
    const alias=row.aliases?.find(a=>normalize(a)===term);
    return alias?'Matched “'+alias+'”':'Identifier';
  }
  if (relevance===90) return row.notation===term?'Notation':'Formula';
  return relevance>=70?'Name contains the query':'Topic or record text';
}

/** Return every matching record. Ordering is stable within the same relevance band. */
export function search(index, { q = "", type = "", topic = "", scope = "all", explain = false } = {}) {
  const original = queryText(q || "");
  const term = normalize(original)
    .replace(/^(?:reduce (?:a )?)?ketones?\s*(?:→|->|to|into)\s*(?:an? )?(?:secondary )?alcohols?$/, "ketone to alcohol");
  const words = term.split(/\s+/);
  const id = identifier(term);
  const matches = [];
  for (const row of index) {
    if (scope === "molecules" && row.type !== "compound") continue;
    if (scope === "knowledge" && row.type === "compound") continue;
    if (type && type !== "all" && row.type !== type) continue;
    if (topic && topic !== "all" && row.topic !== topic) continue;
    const relevance = term ? score(row, term, words, original, id) : 1;
    if (relevance) matches.push({ row, relevance });
  }
  if (term) matches.sort((a, b) => b.relevance - a.relevance || rank(a.row) - rank(b.row));
  return matches.map(({row,relevance}) => explain && term ?
    {...row, match:matchReason(row,relevance,term)} : row);
}
