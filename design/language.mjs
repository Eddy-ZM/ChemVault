// Only explicitly paired public routes cross origins. Never forward a complete
// URL, fragment, authentication state, local workspace ID or an imported record.
const types = new Set([
  'compound','reagent','reaction','reactant','material','mechanism','method',
  'concept','source','dossier','route','research-case','spectroscopy'
]);
const pages = new Set(['about','team','developer','contact','projects','notes','public-data']);
const localModels = new Set(['compound:water','compound:cyclohexane']);
// A query that looks like a word can still be a private compound code, a
// SMILES string or a person's name. Only offer known catalogue examples.
const publicTerms = new Set([
  'aspirin','caffeine','acetaminophen','benzaldehyde','acetophenone','styrene',
  'salicylic acid','acetonitrile','tetrahydrofuran','naphthalene','nitrobenzene',
  'ethyl acetate','triethylamine','methanol','ethanol','acetone','diethyl ether',
  'toluene','dichloromethane','chloroform','hexane','benzene','phenol','formaldehyde',
  'acetic acid','ammonia','hydrogen peroxide','iodine','aniline','dimethyl sulfoxide',
  'dimethylformamide','pyridine','acetic anhydride','benzoic acid','bromine','chlorine',
  'dopamine','cyclohexanone','cyclohexane','water','aldehyde','ketone','isotope',
  'suzuki','suzuki coupling','ir','nmr','spectroscopy','c8h8o','c6h12','c8h10n4o2',
  '阿司匹林','咖啡因','对乙酰氨基酚','苯甲醛','苯乙酮','苯乙烯','水杨酸','乙腈','四氢呋喃',
  '萘','硝基苯','乙酸乙酯','三乙胺','甲醇','乙醇','丙酮','乙醚','甲苯','二氯甲烷','三氯甲烷',
  '正己烷','苯','苯酚','甲醛','乙酸','氨','过氧化氢','碘单质','苯胺','二甲基亚砜','n,n-二甲基甲酰胺',
  '吡啶','乙酸酐','苯甲酸','溴单质','氯气','多巴胺','环己酮','环己烷','水','醛与酮','卤素同位素',
  '单分子亲核取代','氧化石墨烯','石墨烯氧化物','氯苯','溴苯','醛与酮的鉴别','醛酮鉴别','醛和酮',
  '卤素同位素峰','氯溴同位素','氯和溴','铃木偶联','铃木宫浦偶联','sn1','graphene oxide',
  'chlorobenzene','bromobenzene','suzuki-miyaura','aldehyde vs ketone','halogen isotope'
]);

// Choose a verified public manual section. Never interpolate a file, account
// identifier, search string or the current hash into the outbound URL.
export function helpTarget(site, current, fallback) {
  const page = current.pathname.replace(/(?:\.html|\/)$/u,'');
  const knowledge = '/manual/knowledge-records/#';
  if (site === 'main') {
    if (page === '/knowledge/cyclohexane-chair') return knowledge+'从环己烷开始';
    if (page === '/workbench') return current.searchParams.get('open')==='file'
      ? '/manual/workspace-backup/#在新浏览器中恢复' : knowledge+'测量键长和键角';
    if (page === '/vault') return '/manual/workspace-backup/#选择要导出的内容';
    if (['/search','/knowledge','/molecules'].includes(page)) return knowledge+'查找其他分子';
    if (/^\/(knowledge|molecules)\//u.test(page)) return knowledge+'记录阅读顺序';
  }
  if (site==='zh' && page==='/pages/search') return knowledge+'查找其他分子';
  if (site==='zh' && page==='/pages/record') return knowledge+'记录阅读顺序';
  if (site==='model' && page==='/molecule') return '/manual/molecule-studio/#选择输入方式';
  if (site==='download' && page.startsWith('/apps/')) return '/manual/download-center/#安全下载检查';
  if (site==='user' && page==='/login') return '/manual/user-center/#无法登录时';
  if (site==='files' && page==='/files') return '/manual/files/#入口';
  if (site==='mail' && page==='/login') return '/manual/mail/#账户与安全';
  if (site==='notify' && page==='/notifications') return '/manual/notifications/#通知中心';
  if (site==='notify' && page==='/settings/notifications') return '/manual/notifications/#通知偏好';
  return fallback;
}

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
    return {site:'docs',path:helpTarget(site,current),kind:'guide'};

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
  if (publicTerms.has(text.toLowerCase())) query.set('q',text);
  if (types.has(scope)) query.set(english?'type':'scope',english?scope:scope.replace('-',' '));
  return result((english?'/search':'/pages/search')+(query.size?'?'+query:''),'search',
    { query:query.get('q')||'', omitted:!!text && !query.has('q') });
}
