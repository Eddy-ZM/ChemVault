// Only explicitly paired public routes cross origins. Never forward a complete
// URL, fragment, authentication state, local workspace ID or an imported record.
const types = new Set([
  'compound','reagent','reaction','reactant','material','mechanism','method',
  'concept','source','dossier','route','research-case','spectroscopy'
]);
const pages = new Set(['about','team','developer','contact','projects','notes','public-data']);
const localModels = new Set(['compound:water','compound:cyclohexane']);

export function languageTarget(site, current, recordKey = '') {
  if (site !== 'main' && site !== 'zh') return null;
  const english = site === 'zh';
  const target = english ? 'main' : 'zh';
  const page = current.pathname.replace(/(?:\.html|\/)$/u,'');
  const params = current.searchParams;
  const result = (path,kind,more={}) => ({ site:target, path, kind, ...more });
  const slug = page.match(/^\/pages\/([a-z-]+)$/u)?.[1];
  if (pages.has(slug)) return result('/pages/'+slug,'page');

  // The English article and the Chinese manual are related lessons, not translations.
  if (!english && page === '/knowledge/cyclohexane-chair')
    return {site:'docs',path:'/manual/knowledge-records/',kind:'guide'};

  // recordKey is provided by the successfully rendered catalogue entry.
  const key = /^([a-z-]+):([a-z0-9]+(?:-[a-z0-9]+)*)$/u.exec(recordKey);
  if (key && types.has(key[1]) && key[2].length<=120 && !localModels.has(recordKey)) {
    const [,type,id] = key;
    const route = type==='compound' ? '/molecules/'+id : '/knowledge/'+type+'/'+id;
    if (english && page==='/pages/record') return result(route,'record');
    if (!english && page===route) return result('/pages/record?'+new URLSearchParams({type,id}),'record');
  }
  if (english ? page!=='/pages/search' : !['/search','/knowledge','/molecules'].includes(page)) return null;
  if (english && params.get('source')==='imported') return null;
  const scope = english ? (params.get('scope')||'').replace(' ','-') :
    page==='/molecules' ? 'compound' : params.get('type');
  if (scope==='article') return null;
  const query = new URLSearchParams();
  const text = (params.get('q')||'').trim();
  // The option names the submitted query before navigation. Free-form text,
  // identifiers resembling credentials, URLs and contact details stay local.
  if (/^(?=.*\p{L})[\p{L}\p{M}\p{N} .,()·+\-−]{1,72}$/u.test(text) &&
      !/(?:\d[ -]*){9}|[a-z0-9]{24,}|(?:password|token|secret|private|@|www\.)/iu.test(text))
    query.set('q',text);
  if (types.has(scope)) query.set(english?'type':'scope',english?scope:scope.replace('-',' '));
  return result((english?'/search':'/pages/search')+(query.size?'?'+query:''),'search',
    { query:query.get('q')||'', omitted:!!text && !query.has('q') });
}
