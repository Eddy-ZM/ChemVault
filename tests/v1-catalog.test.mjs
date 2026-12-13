import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { migrate } from "../web/catalog/migrate.mjs";
import { makeIndex, search } from "../web/catalog/search.js";
import { LEGACY_PAGES, resolveLegacy } from "../web/catalog/legacy.js";
import { buildLibrary } from "../web/content/library.mjs";
import { checkFavorite } from "../web/vault/schema.js";

const original = JSON.parse(readFileSync("data/public-record-index.json", "utf8"));
const migrated = migrate(original.records);
const library = await buildLibrary(migrated.records);
const index = makeIndex(library.records);
const get = key => migrated.records.find(row => row.key === key);
const keys = (q, options) => search(index, { q, ...options }).map(row => row.key);
function legacy(href, rows = index) {
  const parsed = new URL(href, "https://chemvault.science");
  return resolveLegacy(parsed.pathname, parsed.searchParams, rows);
}

test("migration is repeatable, preserves all original keys and accounts for every record", () => {
  assert.deepEqual(migrate(original.records), migrated);
  const { summary, records } = migrated;
  assert.equal(summary.input, original.counts.totalRecords);
  assert.equal(summary.output, summary.input);
  assert.equal(summary.merged, 0);
  assert.deepEqual(summary.byType, original.counts.byType);
  assert.deepEqual(summary.byDisposition, { reference: 384, family: 9406, "reagent-template": 210 });
  assert.equal(summary.safetyProfilesWithheld, 9869);
  assert.equal(summary.maturityScoresWithheld, 81);
  assert.equal(summary.withSourceLinks, 75);
  assert.equal(summary.alternativeRoutes, 2);
  assert.deepEqual(records.map(row => row.key), original.records.map(row => row.type + ":" + row.id));
  assert.ok(get("route:route-carboxylic-acid-amide").sections.some(s => s.items.includes("tetrahedral collapse")));
});

test("every V1 URL can be built on Windows, opened from a legacy key and stored as a favorite", () => {
  const paths = new Set();
  const byKey = new Map();
  for (const row of index) {
    const { key, title, url } = row;
    checkFavorite({ key, title, url });
    assert.doesNotMatch(url, /\/(?:con|prn|aux|nul|com\d|lpt\d)(?:\/|$)/i);
    assert.ok(!paths.has(url.toLowerCase()), url);
    paths.add(url.toLowerCase());
    byKey.set(key, row);
    assert.equal(legacy("/pages/record?focus=" + encodeURIComponent(row.key), [row]), row.url);
  }
  assert.equal(byKey.size, index.length);
  for (const { type, id, url } of original.records) {
    const row = byKey.get(type + ":" + id);
    assert.equal(legacy(url, [row]), row.url);
  }
});

test("related classes and solutions remain searchable without becoming identity aliases", () => {
  for (const [id, term] of [["formaldehyde","formalin"], ["hydrogen-peroxide","peroxide"],
    ["naphthalene","bicyclic aromatic hydrocarbon"], ["sodium-hypochlorite","bleach"]]) {
    const key="compound:"+id;
    assert(!get(key).aliases.includes(term));
    assert(keys(term).includes(key));
  }
});

test("templates and unreviewed safety fields stay out of public copy and search", () => {
  const water = get("reagent:water");
  assert.equal(water.disposition, "reagent-template");
  assert.deepEqual(water.sections, [{ title: "Catalogue notation", items: ["H2O"] }]);
  assert.doesNotMatch(JSON.stringify(water), /flammable|severe|danger|disposal/i);
  assert.equal(get("material:graphene-oxide").formula, "");
  const generated = get("compound:syscat-cycloalkane-c6");
  assert.equal(generated.generated, true);
  assert.match(generated.status, /needs review/i);
  assert.deepEqual(generated.sections, []);
  for (const row of migrated.records) {
    assert.match(row.status, /needs review/i);
    assert.ok(row.provenance);
    assert.ok(!("hazardLevel" in row || "maturity" in row || "disposalMethod" in row));
    for (const source of row.sources) {
      assert.equal(new URL(source.url).protocol, "https:");
      assert.notEqual(new URL(source.url).hostname, "chemvault.science");
    }
  }
  assert.doesNotMatch(JSON.stringify(index), /maturity|not classified|dispos(?:e|al)|safety-enriched/i);
  assert.equal(get("concept:beer-lambert").sources[0].url, "https://goldbook.iupac.org/terms/view/B00626");
  assert.ok(get("concept:beer-lambert").sections.some(s => s.items.includes("A = ε l c")));
  assert.match(JSON.stringify(get("spectroscopy:aldehyde-vs-ketone")), /1718 cm⁻¹/);
  assert.match(JSON.stringify(get("spectroscopy:aldehyde-vs-ketone")), /¹H NMR/);
  assert.equal(get("compound:benzene").sources[0].url, "https://pubchem.ncbi.nlm.nih.gov/compound/241");
});

test("invalid identities and non-public fields cannot silently enter the public projection", () => {
  const row = original.records[0];
  assert.throws(() => migrate([row, row]), /Duplicate public record/);
  for (const id of ["..", "con", "com1", "x/y", "x%2ey", "x\\y", "a--b"]) {
    assert.throws(() => migrate([{ ...row, id }]), /Unsupported public record key/);
  }
  assert.throws(() => migrate([{ ...row, type: "Imported compound" }]), /Unsupported public record key/);
  assert.throws(() => migrate([{ ...row, sections: [{ title: "Title", items: [42] }] }]), /Malformed/);
  const privateMarker = "my-local-note-28657";
  const fresh = migrate([{ ...row, notes: privateMarker, searchText: privateMarker, sourceUrl: "javascript:alert()" }]);
  assert.doesNotMatch(JSON.stringify(fresh.records), /my-local-note-28657|javascript:/);
  assert.deepEqual(search(makeIndex(fresh.records), { q: privateMarker }), []);
});

test("search preserves chemistry identifiers, aliases, formula ambiguities, filters and old search intent", () => {
  for (const q of ["Caffeine", "1,3,7-trimethylxanthine", "C₈H₁₀N₄O₂", "58‑08‑2", "CAS 58-08-2",
    "CID 2519", "PubChem CID 2519", "RYYVLZVUVIJVGH-UHFFFAOYSA-N", "CN1C=NC2=C1C(=O)N(C(=O)N2C)C"]) {
    assert.equal(keys(q)[0], "compound:caffeine", q);
  }
  assert.equal(keys("环己烷", { scope: "knowledge" })[0], "article:cyclohexane-chair");
  assert.equal(keys("cyclohexane", { scope: "molecules" })[0], "compound:cyclohexane");
  assert.equal(keys("cyclohexane", { type: "reagent", topic: "Solvent" })[0], "reagent:cyclohexane");
  assert.deepEqual(new Set(keys("C8H8O", { scope: "molecules" })), new Set(["compound:acetophenone", "compound:styrene-oxide"]));
  assert.ok(!keys("C2H6O").includes("reagent:ethylene-glycol"));
  assert.ok(!keys("CAS 2519").includes("compound:caffeine"));
  assert.ok(!keys("CID 58-08-2").includes("compound:caffeine"));
  assert.ok(keys("ethanol").includes("compound:ethanol") && keys("ethanol").includes("reagent:ethanol"));
  assert.ok(!keys("cco", { scope: "molecules" }).includes("compound:ethanol"));
  assert.equal(keys("CCO", { scope: "molecules" })[0], "compound:ethanol");
  assert.deepEqual(keys("ketone → secondary alcohol").slice(0, 4),
    ["reagent:nabh4", "reagent:lialh4", "reagent:h2pd", "reagent:mpv-reduction"]);
  assert.deepEqual(keys("no-such-chemical-88396267"), []);
});

test("legacy records, apps, filters and aliases keep context without guessing missing identities", () => {
  for (const page of LEGACY_PAGES) assert.ok(legacy(`/pages/${page}.html`));
  const mappings = [
    ["/index.html", "/"],
    ["/?q=NaBH4", "/search?q=NaBH4"],
    ["/pages/platform.html", "/knowledge"],
    ["/pages/search.html?q=ethyl%20acetate", "/search?q=ethyl+acetate"],
    ["/pages/search?q=caffeine&scope=compound", "/molecules?q=caffeine"],
    ["/pages/search?q=aldehyde&scope=reagent&facet=Reduction", "/knowledge?q=aldehyde&type=reagent&topic=Reduction"],
    ["/pages/record.html?focus=compound%3Acaffeine", "/molecules/caffeine"],
    ["/pages/record.html?type=reagent&id=ethanol", "/knowledge/reagent/ethanol"],
    ["/record?type=compound&id=ethanol", "/molecules/ethanol"],
    ["/record?id=ethanol", "/search?q=ethanol"],
    ["/record?type=compound&id=missing", "/search?q=missing&type=compound"],
    ["/record?focus=Imported%20compound%3Apubchem-2519", "/vault"],
    ["/pages/search.html?source=imported&q=private", "/vault"],
    ["/pages/workbench.html?id=suzuki-miyaura-platform", "/knowledge/reaction/suzuki-miyaura-platform"],
    ["/workbench?id=caffeine", "/workbench?record=compound%3Acaffeine"],
    ["/workbench?id=ferrocene", "/molecules/ferrocene"],
    ["/pages/workbench.html?id=suzuki-miyaura-platform&tab=materials", "/knowledge?type=material"],
    ["/pages/workbench?tab=materials&start=Alkene&goal=Epoxide&domain=Organic+synthesis", "/knowledge?type=material"],
    ["/pages/workbench?id=suzuki-miyaura-platform&start=Alkene&goal=Epoxide", "/knowledge/reaction/suzuki-miyaura-platform"],
    ["/pages/workbench?tab=materials&id=graphene-oxide", "/knowledge/material/graphene-oxide"],
    ["/pages/workbench?tab=routes&start=Alkene&goal=Epoxide", "/knowledge/route/route-alkene-epoxide"],
    ["/pages/app.html?view=molecule-explorer&q=aspirin", "/molecules?q=aspirin"],
    ["/app?view=reaction-workbench&domain=Organic+synthesis", "/knowledge?type=reaction&topic=Organic+synthesis"],
    ["/pages/app.html?view=research-desk", "/knowledge?type=research-case"],
    ["/pages/app?view=dossier-system", "/knowledge?type=dossier"],
    ["/pages/app?view=unknown", "/search?q=unknown"],
    ["/pages/atlas.html?id=sn1", "/knowledge/mechanism/sn1"],
    ["/pages/research.html?case=unknown-carbonyl", "/knowledge/research-case/unknown-carbonyl"],
    ["/pages/research.html", "/archive/research"],
    ["/workbench", null],
    ["/workbench?record=compound%3Acaffeine", null],
    ["/search?q=caffeine", null],
    ["/pages/not-found", null]
  ];
  for (const [from, to] of mappings) assert.equal(legacy(from), to, from);
  const fake = [{ key: "compound:a", url: "//example.org", type: "compound", id: "a" }];
  assert.equal(legacy("/record?type=compound&id=a", fake), "/search?q=compound%3Aa");
});
