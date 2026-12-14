// The page and its JSON download share the same record. A successful build
// checks structure and references only. It cannot sign off a scientific claim.
export function caseFile(record, pages) {
  const { key, url, title, summary, provenance, status, caseStudy, sections, sources } = record;
  const { table, next } = caseStudy;
  const cited = new Set();
  const requireField = (ok, name) => {
    if (!ok) throw new Error(`Invalid ${name} in ${key}`);
  };
  const filled = value => typeof value === 'string' && value.trim().length > 0;
  requireField([title, summary, provenance, status, caseStudy.kind, caseStudy.question,
    caseStudy.clue, caseStudy.conditions, table.caption].every(filled), 'case metadata');
  requireField(next.label && pages.has(next.url) && next.url !== url, 'comparison record');
  requireField(table.columns.length >= 2 && table.columns.every(filled) && table.rows.length &&
    table.rows.every(row => row.length === table.columns.length && row.every(filled)), 'data table');
  requireField(sections.length && sections.every(s => filled(s.title) && s.items.length && s.items.every(filled)), 'sections');
  for (const item of [caseStudy.conditions, table.caption, ...sections.flatMap(s => s.items)]) {
    for (const match of item.matchAll(/\[(\d+(?:, \d+)*)\]/g)) {
      for (const number of match[1].split(', ').map(Number)) {
        requireField(number > 0 && number <= sources.length, 'citation');
        cited.add(number);
      }
    }
  }
  requireField(sources.length && cited.size === sources.length && sources.every(source => {
    const address = new URL(source.url);
    return filled(source.label) && address.protocol === 'https:' && !address.username && !address.password;
  }), 'references');
  return { key, url, title, summary, provenance, status, caseStudy, sections, sources,
    buildCheck: 'Table structure, citation numbers and comparison record checked at build time.' };
}
