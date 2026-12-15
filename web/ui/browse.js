import { workerURL } from '../worker-url.js';
import { $, $$, onAction, errorMessage, fmt, updateStatus } from './common.js';
import { icon, button, esc, formula } from './html.js';
import { rowsMarkup, size } from '../pages/browse.js';
import { lookupCompound } from '../catalog/pubchem.js';
import { queryText } from '../catalog/search.js';
import { suggestCompounds } from './name-suggestions.js';
import { compoundActions, compoundHelp, compoundChoices } from './compound.js';

export function startBrowse(root,kind) {
  const scope=kind==='search'?'all':kind;
  const form=$('#catalog-form'), input=$('input[name=q]',form), filters=$$('.filters select',root);
  const heading=$('#result-count'), list=$('#match-list'), pager=$('.pager',root), external=$('#external');
  const reveal=()=>$('.catalog-pending',root)?.remove();
  let worker, sequence=0, timer, active, displayedQuery='';
  const clearSuggestions=suggestCompounds(form,
    q=>q!==displayedQuery && !filters.some(f=>f.value), $('.browse-controls',root));
  function stop() {
    active?.abort();
    worker?.terminate();
    worker=null;
    clearTimeout(timer);
  }
  function externalOption() {
    const q=displayedQuery;
    external.innerHTML=q && scope!=='knowledge'?`<details class="public-query panel">
      <summary>Search PubChem for more structures</summary>
      <p>Choosing Search PubChem sends ${/\p{Script=Han}/u.test(q)?'the matching CID or “'+esc(queryText(q))+'”':'“'+esc(queryText(q))+'”'} to NCBI PubChem. No files, notes or local results are included.</p>
      <div class="actions">${button('pubchem','Search PubChem','external-link')+button('cancel-lookup','Cancel',null,'','hidden')}</div>
      <p class="lookup-state small" role="status"></p><ul></ul>
    </details>`:'';
  }
  async function externalSearch(btn) {
    active?.abort();
    active=new AbortController();
    const {signal}=active, status=$('.lookup-state',external), results=$('ul',external), cancel=$('[data-action=cancel-lookup]',external);
    updateStatus(status,'Contacting PubChem…');
    btn.disabled=true;cancel.hidden=false;
    results.innerHTML='';
    try {
      const rows=await lookupCompound(displayedQuery,signal);
      signal.throwIfAborted();
      updateStatus(status,rows.length?'PubChem records · up to 10 results':'No matching name or CID found in PubChem.');
      results.innerHTML=rows.map(row=>`<li><a class="source-link" href="https://pubchem.ncbi.nlm.nih.gov/compound/${row.cid}" target="_blank" rel="noopener noreferrer">${esc(row.title)} · CID ${row.cid} ${icon('arrow-up-right',16)}</a>
        <span>${formula(row.formula)} · ${esc(row.key)}</span>
        ${compoundActions({type:'compound',title:row.title,publicCid:row.cid})}</li>`).join('');
    } catch(error) {
      updateStatus(status,signal.aborted?'Lookup cancelled.':errorMessage(error),signal.aborted?'':'error');
    } finally {btn.disabled=false;cancel.hidden=true;}
  }
  function link(page,label,arrow) {
    const query=new URLSearchParams(location.search);
    if (page>1) query.set('page',page); else query.delete('page');
    return `<a class="btn" href="${esc(location.pathname+(query.size?'?'+query:''))}" data-pager="${page}">${arrow==='left'?icon('chevron-left'):''}${label}${arrow==='right'?icon('chevron-right'):''}</a>`;
  }
  function render({count,result,current,related=[]},focus) {
    reveal();
    list.removeAttribute('aria-busy');
    const totalPages=Math.ceil(count/size);
    updateStatus(heading,fmt.format(count)+(count===1?' record':' records')+(displayedQuery?' for “'+displayedQuery+'”':''));
    const limited=scope!=='all'||filters.some(f=>f.value);
    const supplement=$('#related-compounds',root);
    supplement.innerHTML=related.length?`<section aria-label="Matching molecules"><h2>Matching molecules</h2>${compoundChoices(related)}${compoundHelp}</section>`:'';
    $('#compound-help',root).innerHTML=result.some(r=>r.type==='compound' && (r.cid||r.publicCid))?compoundHelp:'';
    const lookup=$('details',external);
    if (lookup && current===1 && !result.some(r=>r.cid||r.publicCid) &&
        !filters.some(f=>f.value) && !/[\\/]/.test(displayedQuery)) lookup.open=true;
    list.innerHTML=count?rowsMarkup(result,scope):`<div class="panel empty">
      ${icon('search-x',30)}<h2>${related.length?'No matching reading material':'No matching records'}</h2>
      <p>${limited?'Try the same query across all public records.':'Try an English name or CID in PubChem above, or search the catalogue with another name or formula.'}</p>
      <div class="actions">
        ${limited&&displayedQuery?button('broaden','Search all records','search','primary'):''}
        <a class="btn" href="/${kind}">Clear search and filters</a>
      </div></div>`;
    pager.innerHTML=totalPages>1?`${current>1?link(current-1,'Previous','left'):''}<span>Page ${current} of ${totalPages}</span>${current<totalPages?link(current+1,'Next','right'):''}`:'';
    if (focus) heading.focus();
  }
  function fail(message) {
    reveal();
    stop();
    list.removeAttribute('aria-busy');
    updateStatus(heading,message,'error');
    list.innerHTML=button('retry-search','Retry search','refresh-cw');
  }
  function run(focus=false) {
    clearSuggestions();
    const params=new URLSearchParams(location.search);
    const page=Math.max(1,parseInt(params.get('page'),10)||1);
    const values={q:(params.get('q')||'').trim().slice(0,300)};
    input.value=displayedQuery=values.q;
    for (const field of filters) {
      const key=field.name;
      const wanted=params.get(key)||'';
      field.value=wanted;
      if (field.selectedIndex===-1) {
        field.add(new Option(wanted,wanted));
        field.value=wanted;
      }
      values[key]=field.value;
    }
    active?.abort();
    $('#related-compounds',root).replaceChildren();
    $('#compound-help',root).replaceChildren();
    externalOption();
    const id=++sequence;
    clearTimeout(timer);
    if (page!==1 || Object.values(values).some(Boolean)) {
      list.innerHTML='';
      updateStatus(heading,'Searching public records…');
    } else reveal();
    list.setAttribute('aria-busy','true');
    pager.innerHTML='';
    try {
      worker ||= new Worker(workerURL('catalog'),{type:'module'});
      worker.onmessage=({data})=>{
        if (data.sequence!==sequence || data.sequence!==id) return;
        clearTimeout(timer);
        if (data.error) fail(data.error);
        else render(data,focus);
      };
      worker.onerror=event=>{ event.preventDefault(); fail('Could not start search. Reload or retry.'); };
      timer=setTimeout(()=>fail('Search timed out. Retry the search.'),15000);
      worker.postMessage({scope,filters:values,page,size,sequence:id});
    } catch { fail('Search is unavailable. Retry in this browser.'); }
  }
  const submit=()=>{
    const params=new URLSearchParams();
    for (const [key,val] of new FormData(form)) if (val.trim()) params.set(key,val.trim());
    const url=location.pathname+(params.size?'?'+params:'');
    if (url!==location.pathname+location.search) history.pushState(null,'',url);
    run();
  };
  form.onsubmit=e=>{e.preventDefault();submit();};
  // A changed field must never send the previous search to the public API.
  input.oninput=()=>{
    active?.abort();
    if (input.value.trim()!==displayedQuery) external.replaceChildren();
    else externalOption();
  };
  filters.forEach(field=>{field.disabled=false; field.onchange=submit;});
  pager.onclick=event=>{
    const link=event.target.closest('a[data-pager]');
    if (!link || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    history.pushState(null,'',link.href);
    run(true);
  };
  onAction(root,{
    'retry-search':submit,
    broaden:()=>{
      if (kind!=='search') {
        location.assign('/search?'+new URLSearchParams({q:input.value.trim()}));
        return;
      }
      for (const filter of filters) filter.value='';
      submit();
    },
    pubchem:externalSearch,'cancel-lookup':()=>active?.abort()
  });
  window.addEventListener('popstate',()=>run());
  window.addEventListener('pagehide',stop);
  window.addEventListener('pageshow',e=>{ if(e.persisted) run(); });
  run();
}
