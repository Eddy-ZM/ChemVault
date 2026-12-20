// Suggest a search string, never a record, identifier or structure. Only use
// the small public name index already loaded by the catalogue worker.
export function suggestSpelling(names, {q='', scope='all', type, topic, availability}) {
  const word=q.trim();
  if (!['all','molecules'].includes(scope) || type || topic || availability ||
      !/^[A-Za-z][a-z]{5,31}$/.test(word) || /^(?:cis|trans|meso|rac|alpha|beta|gamma|delta)/i.test(word) ||
      /^(?:Cl|Br|[BCNOPSFIbcnops])+$/.test(word)) return '';

  // One adjacent transposition or one doubled letter. General edit distance
  // would also change meaningful letters, e.g. ethanol into methanol.
  const term=word.toLowerCase(), variants=new Set();
  for (let i=0; i<term.length; i++) {
    const left=term.slice(0,i), a=term[i], b=term[i+1], right=term.slice(i+1);
    variants.add(left+a+a+right);
    if (a===b) variants.add(left+right);
    else if (b) variants.add(left+b+a+right.slice(1));
  }

  // Only offer a built-in title. Any conflicting alias or other identity,
  // even one available only via a public lookup, vetoes the hint.
  let suggestion='';
  for (const row of names) {
    const title=row.title.toLowerCase();
    const labels=[title,...(row.aliases||[]).map(alias=>alias.toLowerCase())];
    if (labels.includes(term)) return '';
    if (!labels.some(label=>variants.has(label))) continue;
    if (suggestion || !row.cid || !row.hasStructure || !variants.has(title)) return '';
    suggestion=title;
  }
  return suggestion;
}
