import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";

// The public v0.2.4 index omits original source IDs and several teaching fields.
// Read only repository data scripts in their original order at build time.
// Stop before local-catalog-10000 collapses routes with identical endpoints.
function readLegacyData() {
  const context = createContext({ window: {} });
  context.globalThis = context.window;
  const files = [
    "chem-data", "reagent-extension", "research-data", "dossier-data", "method-data",
    "spectroscopy-data", "materials-data", "database-expansion", "reagent-megalibrary",
    "knowledge-expansion", "external-sources"
  ];
  for (const name of files) {
    const file = new URL(`../../data/${name}.js`, import.meta.url);
    runInContext(readFileSync(file, "utf8"), context, { filename: file.pathname, timeout: 5000 });
  }
  return context.window;
}

// Same ID scheme as scripts/record-utils.js. Never use a display name to merge identities.
function routeId({ start, target }) {
  const slug = text => text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return `route-${slug(start)}-${slug(target)}`;
}

function collectMetadata() {
  const data = readLegacyData();
  const chem = data.CHEMVAULT_DATA;
  const references = new Map();
  const extra = new Map();
  const kinds = {
    source: chem.sources, concept: chem.concepts, compound: chem.compounds, reagent: chem.reagents,
    mechanism: chem.mechanisms, reactant: chem.reactants, route: chem.routes,
    "research-case": data.CHEMVAULT_RESEARCH.caseStudies, dossier: data.CHEMVAULT_DOSSIERS.dossiers,
    method: data.CHEMVAULT_METHODS.protocols, spectroscopy: data.CHEMVAULT_SPECTROSCOPY.cases
  };
  for (const source of [...data.CHEMVAULT_EXTERNAL.sources, ...chem.sources]) {
    const url = source.id === "iupac-beer"
      ? "https://goldbook.iupac.org/terms/view/B00626"
      : source.url || source.baseUrl;
    if (new URL(url).protocol !== "https:") throw new Error(`Invalid source URL for ${source.id}`);
    references.set(source.id, { label: source.title || source.name, url });
  }
  for (const [type, entries] of Object.entries(kinds)) {
    for (const raw of entries) {
      const key = `${type}:${type === "route" ? routeId(raw) : raw.id}`;
      const record = extra.get(key) || { sources: [], identifiers: [], sections: [] };
      const add = (title, items) => {
        if (items?.length) record.sections.push({ title, items: [...items] });
      };
      if (raw.sourceHref && raw.raw?.source === "PubChem") {
        const cid = raw.raw.cid;
        if (!/^[1-9]\d*$/.test(cid) || raw.sourceHref !== `https://pubchem.ncbi.nlm.nih.gov/compound/${cid}`) {
          throw new Error(`Conflicting PubChem link for ${key}`);
        }
        record.identifiers.push(`PubChem CID ${cid}`);
        record.sources.push({ label: `PubChem CID ${cid}`, url: raw.sourceHref });
      }
      for (const ref of type === "source" ? [raw.id] : raw.sourceRefs || []) {
        const source = references.get(ref);
        if (!source) throw new Error(`Missing source ${ref} for ${key}`);
        // The original editor listed these as background works, not a primary citation.
        const label = type === "source" ? source.label : `Reference · ${source.label}`;
        record.sources.push({ label, url: source.url });
      }
      if (type === "route" && extra.has(key)) {
        add("Alternative route in the original collection", [...raw.route, raw.note]);
      }
      if (type === "reactant") add("Evidence", raw.evidence);
      if (type === "mechanism") add("Limitations", raw.traps);
      if (type === "dossier") {
        add("Methods", raw.methods);
        add("Observations to check", raw.observables);
        add("Limitations", raw.limitations);
      }
      if (type === "research-case") {
        add("Teaching example · observations", raw.observations.map(row => `${row.type} · ${row.observation}`));
        add("Interpretation", raw.observations.map(row => row.inference));
        add("Limitations", raw.observations.map(row => row.limitation));
      }
      if (type === "method") {
        add("Quality checks", raw.checklist);
        add("Example", [raw.example]);
      }
      if (type === "spectroscopy") add("Missing evidence", [raw.missing]);
      extra.set(key, record);
    }
  }
  return extra;
}

const metadata = collectMetadata();

export function readMetadata(key) {
  const entry = metadata.get(key);
  return entry ? structuredClone(entry) : { sources: [], identifiers: [], sections: [] };
}
