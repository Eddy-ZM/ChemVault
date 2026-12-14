import { readMetadata } from "./legacy-data.mjs";
import { spectroscopyCases } from "../content/spectroscopy.js";

const publicTypes = new Set([
  "reaction", "reactant", "reagent", "compound", "material", "route", "mechanism",
  "concept", "source", "research-case", "dossier", "method", "spectroscopy"
]);
const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const deviceName = /^(?:con|prn|aux|nul|com\d|lpt\d)$/;
const casNumber = /^\d{2,7}-\d{2}-\d$/;
const unique = terms => [...new Set(terms.filter(Boolean))];

function validate(row) {
  if (!publicTypes.has(row?.type) || typeof row.id !== "string" ||
      !slug.test(row.id) || deviceName.test(row.id) || row.id.length > 120) {
    throw new Error(`Unsupported public record key: ${row?.type}:${row?.id}`);
  }
  const texts = values => Array.isArray(values) && values.every(value => typeof value === "string");
  if (typeof row.title !== "string" || !row.title.trim() || row.title.length > 300 ||
      !texts([row.typeLabel, row.summary, row.subtitle ?? "", row.formula ?? "", row.family ?? "", row.domain ?? ""]) ||
      !texts(row.tags) || !Array.isArray(row.sections) ||
      row.sections.some(section => typeof section?.title !== "string" || !texts(section.items))) {
    throw new Error(`Malformed public record: ${row.type}:${row.id}`);
  }
}

// Old summaries and searchText contain auto-filled safety claims. Only promote
// named fields, never the full original object, into the new public UI.
function eligible(text) {
  return text && !/\b(disposal|dispose|GHS|safety-enriched|prototype|maturity)\b/i.test(text);
}

// Typography for legacy teaching prose only. Never rewrite a source identifier,
// structure string, formula, or imported input.
const symbols = { alpha: "α", beta: "β", gamma: "γ", pi: "π", sigma: "σ", epsilon: "ε", delta: "δ" };
function prose(text) {
  return text
    .replace("No full inventory spreadsheet is connected yet.", "This example has no full inventory.")
    .replace("Life-cycle assessment is outside the current static scope.", "This example omits life-cycle assessment.")
    .replace(/\b(?:alpha|beta|gamma|pi|sigma|epsilon|delta)\b/gi, word => symbols[word.toLowerCase()])
    .replaceAll("δ+", "δ⁺").replaceAll("δ-", "δ⁻")
    .replaceAll(" -> ", " → ").replaceAll("+/-", "±")
    .replaceAll("[A]^m[B]^n", "[A]ᵐ[B]ⁿ")
    .replace(/\b1H(?= (?:NMR|signal|resonance))/g, "¹H")
    .replace(/\b13C(?= (?:NMR|carbonyl))/g, "¹³C")
    .replace(/\bcm-1\b/g, "cm⁻¹");
}

// Mixtures, classes, unspecified stereochemistry and related ions are
// search terms only. They do not establish the identity of a molecule.
const relatedTerms = new Set(["formalin", "peroxide", "bicyclic aromatic hydrocarbon", "hydrogen chloride",
  "bleach", "permanganate", "dextrose"]);

function migrateRecord(row) {
  const { id, type, typeLabel, title } = row;
  const key = `${type}:${id}`;
  const extra = readMetadata(key);
  const molecule = type === "compound";
  const generated = molecule && id.startsWith("syscat-");
  const template = type === "reagent" && row.sections.some(section =>
    section.title === "Scope" && section.items.some(item => item.includes(" is indexed as ")));
  const example = type === "spectroscopy" || type === "research-case";
  const topic = row.domain || row.family || typeLabel;
  const notation = row.formula || "";
  const names = molecule && !generated
    ? row.sections.find(section => section.title === "Identifiers")?.items || [] : [];
  const aliases = unique(names.filter(name =>
    !casNumber.test(name) && !relatedTerms.has(name.toLowerCase()) && name !== notation && name.toLowerCase() !== title.toLowerCase()));
  const identifiers = unique([...names.filter(name => casNumber.test(name)), ...extra.identifiers]);
  const sections = [];
  if (!molecule && notation) {
    // These fields also contain abbreviations, mixture labels and material descriptions.
    sections.push({ title: "Catalogue notation", items: [notation] });
  }
  if (!generated && !template) {
    for (const section of [...row.sections, ...extra.sections]) {
      if (["Identifiers", "Safety and evidence"].includes(section.title)) continue;
      const items = unique(section.items.filter(eligible).map(prose));
      if (items.length) sections.push({ title: section.title, items });
    }
  }
  const first = title => sections.find(section => section.title === title)?.items[0];
  let summary;
  if (generated) {
    summary = "This generated family entry gives a carbon count and a candidate formula. No specific structure has been assigned.";
  } else if (type === "reagent") {
    summary = prose(row.family || first("Scope") || topic);
  } else if (molecule) {
    summary = first("Summary") || topic;
  } else if (type === "reaction" || type === "reactant") {
    summary = prose(row.subtitle || topic);
  } else {
    summary = prose(row.summary.split(" | ").map(text => text.trim()).find(eligible) || topic);
  }
  return {
    key, id, type, typeLabel, title, topic, summary,
    formula: molecule ? notation : "",
    aliases, identifiers,
    tags: unique([...row.tags.filter(eligible), ...names.filter(name => relatedTerms.has(name.toLowerCase()))]),
    sections: sections.filter(s => s.items.length !== 1 || s.items[0] !== summary),
    sources: extra.sources,
    provenance: generated ? "ChemVault systematic catalogue" : "ChemVault local catalogue",
    status: generated ? "Generated · needs review" : example ? "Teaching example · needs review" : "Needs review",
    generated,
    disposition: generated ? "family" : template ? "reagent-template" : "reference",
    url: molecule ? `/molecules/${id}` : `/knowledge/${type}/${id}`,
    // Enrich only the two curated cases, preserving public keys and review status.
    ...spectroscopyCases.get(key)
  };
}

/** Project an immutable public-index snapshot into deterministic V1 records. */
export function migrate(input) {
  if (!Array.isArray(input)) throw new TypeError("Expected the public index records array.");
  const seen = new Set();
  const summary = {
    input: input.length, output: 0, merged: 0, needsReview: 0,
    byType: {}, byDisposition: { reference: 0, family: 0, "reagent-template": 0 },
    withSourceLinks: 0, alternativeRoutes: 0, safetyProfilesWithheld: 0, maturityScoresWithheld: 0
  };
  const records = input.map(row => {
    validate(row);
    const record = migrateRecord(row);
    if (seen.has(record.key)) throw new Error(`Duplicate public record: ${record.key}`);
    seen.add(record.key);
    summary.byType[row.type] = (summary.byType[row.type] || 0) + 1;
    summary.byDisposition[record.disposition]++;
    if (record.sources.length) summary.withSourceLinks++;
    if (record.sections.some(s => s.title === "Alternative route in the original collection")) summary.alternativeRoutes++;
    if (row.safetySource) summary.safetyProfilesWithheld++;
    if (row.maturity != null) summary.maturityScoresWithheld++;
    summary.needsReview++;
    return record;
  });
  summary.output = records.length;
  return { records, summary };
}
