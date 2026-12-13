// This module never reads local storage, private files or remote services.
const greek = { α: "alpha", β: "beta", γ: "gamma", π: "pi", σ: "sigma", ε: "epsilon", δ: "delta" };
const normalize = text => text.normalize("NFKC").replace(/[‐‑‒–—−]/g, "-")
  .replace(/[αβγπσεδ]/g, char => greek[char])
  .replace(/\s+/g, " ").replace(/ ?\/ ?/g, "/").toLowerCase().trim();
const rank = row => row.article || row.hasStructure ? 0 : row.generated ? 2 : 1;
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
    if (record.identifiers?.length) row.identifiers = [...record.identifiers];
    if (record.identity?.SMILES) row.smiles = record.identity.SMILES;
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

/** Return every matching record. Ordering is stable within the same relevance band. */
export function search(index, { q = "", type = "", topic = "", scope = "all" } = {}) {
  const original = (q || "").trim();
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
  return matches.map(match => match.row);
}
