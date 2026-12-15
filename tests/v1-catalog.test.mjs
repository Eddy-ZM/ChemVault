import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { migrate } from "../web/catalog/migrate.mjs";
import { makeIndex, search } from "../web/catalog/search.js";
import { LEGACY_PAGES, resolveLegacy } from "../web/catalog/legacy.js";
import { buildLibrary } from "../web/content/library.mjs";
import { caseFile } from "../web/content/case-file.mjs";
import { knowledge } from "../web/pages/detail.js";
import { labelAtoms } from "../web/ui/html.js";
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
  assert.equal(summary.withSourceLinks, 77);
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

test("English and Chinese lookup requests preserve identifiers, categories and ambiguous matches", () => {
  for (const request of ["查找咖啡因", "咖啡因的三维结构", "Show me the 3D structure of caffeine", "look up CID 2519"]) {
    const hits=search(index,{q:request,explain:true});
    assert.deepEqual(hits.map(r=>r.key),["compound:caffeine"],request);
    assert.equal(hits[0].cid,2519);
    assert.ok(hits[0].match);
  }
  assert.deepEqual(keys("环己烷的结构"),keys("环己烷"));
  assert.deepEqual(keys("环己烷",{type:"reagent"}),["reagent:cyclohexane"]);
  assert.deepEqual(keys("铃木偶联",{type:"reaction"}),["reaction:suzuki-miyaura-platform"]);
  assert.deepEqual(keys("氯和溴",{type:"spectroscopy"}),["spectroscopy:halogen-isotope"]);
  assert.deepEqual(keys("find C8H8O"),keys("C8H8O"));
  assert.equal(keys("find C8H8O").length,2);
  assert.deepEqual(keys("find CAS 2519"),[]);
  assert.deepEqual(keys("查找咖啡因",{type:"reaction"}),[]);
  assert(index.every(r=>!("match" in r)));
  const models=index.filter(r=>r.cid);
  assert.equal(models.length,40);
  for (const row of models) {
    const alias=row.aliases.find(a=>/\p{Script=Han}/u.test(a));
    assert(alias && row.hasStructure,row.key);
    assert.equal(keys(alias,{scope:"molecules"})[0],row.key);
  }
});

test("spectroscopy cases retain the original routes, citations and pending review", () => {
  for (const [id, term] of [["aldehyde-vs-ketone", "醛与酮"], ["halogen-isotope", "卤素同位素"]]) {
    const row = get("spectroscopy:" + id);
    const old = original.records.find(r => r.type === "spectroscopy" && r.id === id);
    assert.equal(legacy(old.url), row.url);
    for (const q of [term, old.title]) assert(keys(q, { type: "spectroscopy" }).includes(row.key));
    assert.equal(row.status, "Teaching example · needs review");
    assert.doesNotMatch(JSON.stringify(row), /"confidence"|"reviewer"|"reviewedAt"/);
    const { table, conditions } = row.caseStudy;
    assert(conditions && table.caption && table.rows.every(cells => cells.length === table.columns.length));
    const body = [conditions, table.caption, ...row.sections.flatMap(s => s.items)].join(" ");
    const citations = [...body.matchAll(/\[(\d+(?:, \d+)*)\]/g)].flatMap(m => m[1].split(", ").map(Number));
    assert(row.sources.length > 0);
    assert.deepEqual(new Set(citations), new Set(row.sources.map((_, i) => i + 1)));
  }
  assert.equal(get("spectroscopy:ester-hydrolysis-check").caseStudy, undefined);
});

test("carbonyl clues are teaching inputs and the separate comparison model has the labelled formyl bonds", () => {
  const { caseStudy } = get("spectroscopy:aldehyde-vs-ketone");
  assert.equal(caseStudy.kind, "Teaching scenario");
  assert.deepEqual(caseStudy.table.rows.map(([method, , value]) => [method, value]), [
    ["IR", "1718 cm⁻¹"], ["¹H NMR", "δ 9.8 ppm, 1 H"], ["¹³C NMR", "δ ≈ 200 ppm"]
  ]);
  assert.equal(caseStudy.clue, "¹H NMR · δ 9.8 ppm");
  const model = library.models.get("compound:benzaldehyde");
  assert.equal(caseStudy.next.url, model.url);
  const { structure } = model;
  assert.equal(labelAtoms(structure, ["a1", "a8", "a14"]), "O1–C8–H14");
  for (const [atom, order] of [["a1", 2], ["a14", 1]]) {
    assert(structure.bonds.some(b => b.order === order && [b.a, b.b].includes("a8") && [b.a, b.b].includes(atom)));
  }
});

test("single-halogen relative intensities use the correct NIST fractions and M = 100", () => {
  const { caseStudy, sources } = get("spectroscopy:halogen-isotope");
  assert.equal(caseStudy.kind, "Calculated example");
  assert.equal(caseStudy.clue, "M : M+2 ≈ 1 : 1");
  assert.deepEqual(caseStudy.table.rows, [
    ["³⁵Cl / ³⁷Cl", "0.7576", "0.2424", "32.0"],
    ["⁷⁹Br / ⁸¹Br", "0.5069", "0.4931", "97.3"]
  ]);
  for (const [pair, light, heavy, intensity] of caseStudy.table.rows) {
    assert.equal(Number(light) + Number(heavy), 1);
    assert(Math.abs(100 * Number(heavy) / Number(light) - Number(intensity)) < 0.05);
    assert(sources.some(s => new URL(s.url).searchParams.get("ele") === pair.slice(-2)));
  }
  const comparison = get("compound:bromobenzene");
  assert.equal(caseStudy.next.url, comparison.url);
  assert.equal(comparison.formula, "C6H5Br");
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

test("the case download, source targets and next record are checked before rendering", () => {
  const pages = new Set(library.records.map(r => r.url));
  const record = get("spectroscopy:halogen-isotope");
  const file = caseFile(record, pages);
  const html = knowledge(record, null, file);
  assert(html.includes('/v1/cases/halogen-isotope.json" download'));
  assert(html.includes(file.buildCheck));
  assert(html.includes(file.caseStudy.next.url));
  file.sources.forEach((source,i) => {
    assert(html.includes('id="source-' + (i + 1) + '"'));
    assert(html.includes('href="#source-' + (i + 1) + '"'));
  });
  for (const [edit, problem] of [
    [r => r.caseStudy.table.rows[0].pop(), /data table/],
    [r => r.sections[1].items.push("Missing source [500]"), /citation/],
    [r => r.sources[0].url = "data:text/plain,untrusted", /references/],
    [r => r.caseStudy.next.url = "/molecules/missing-target", /comparison/],
  ]) {
    const invalid = structuredClone(record);
    edit(invalid);
    assert.throws(() => caseFile(invalid, pages), problem);
  }
});

test("short records keep their content and saved keys without an empty outline or evidence panel", () => {
  const record = get("spectroscopy:aromatic-substitution-pattern");
  const html = knowledge(record);
  assert(html.includes('class="quick-record"'));
  assert(!html.includes("On this page") && !html.includes("Related material") && !html.includes('<h2>Sources</h2>'));
  assert(html.includes('data-key="' + record.key + '"') && html.includes("No external reference"));
  record.sections.forEach((s,i) => assert(html.includes('id="section-' + i + '"')));
  assert(knowledge(get("reagent:water")).includes('href="/molecules/water"'));
});
