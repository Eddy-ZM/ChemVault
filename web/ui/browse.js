import { workerURL } from '../worker-url.js';
import { $, $$, onAction, errorMessage, fmt, updateStatus } from './common.js';
import { icon, button, esc, formula } from './html.js';
import { rowsMarkup, size } from '../pages/browse.js';
import { lookupPublicName } from '../catalog/pubchem.js';

export function startBrowse(root,kind) {
  const scope=kind==='search'?'all':kind;
  const form=$('#catalog-form'), input=$('input[name=q]',form), filters=$$('.filters select',root);
  const heading=$('#result-count'), list=$('#match-list'), pager=$('.pager',root), external=$('#external');
  let worker, sequence=0, timer, active, displayedQuery='';
  function stop() {
    active?.abort();
    worker?.terminate();
    worker=null;
    clearTimeout(timer);
  }
  function externalOption() {
    const q=displayedQuery;
    external.innerHTML=q && scope!=='knowledge'?`<details class="public-query panel">
      <summary>Look up a name or CID in PubChem</summary>
      <p>Choosing Search PubChem sends “${esc(q)}” to NCBI PubChem. Only the public query is sent. No files, notes or local results are included.</p>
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
      const rows=await lookupPublicName(displayedQuery,signal);
      signal.throwIfAborted();
      updateStatus(status,rows.length?'PubChem records · up to 10 results':'No matching name or CID found in PubChem.');
      results.innerHTML=rows.map(row=>`<li><a class="source-link" href="https://pubchem.ncbi.nlm.nih.gov/compound/${row.cid}" target="_blank" rel="noopener noreferrer">${esc(row.title)} · CID ${row.cid} ${icon('arrow-up-right',16)}</a>
        <span>${formula(row.formula)} · ${esc(row.key)}</span></li>`).join('');
    } catch(error) {
      updateStatus(status,signal.aborted?'Lookup cancelled.':errorMessage(error),signal.aborted?'':'error');
    } finally {btn.disabled=false;cancel.hidden=true;}
  }
  function link(page,label,arrow) {
    const query=new URLSearchParams(location.search);
    if (page>1) query.set('page',page); else query.delete('page');
    return `<a class="btn" href="${esc(location.pathname+(query.size?'?'+query:''))}" data-pager="${page}">${arrow==='left'?icon('chevron-left'):''}${label}${arrow==='right'?icon('chevron-right'):''}</a>`;
  }
  function render({count,result,current},focus) {
    list.removeAttribute('aria-busy');
    const totalPages=Math.ceil(count/size);
    updateStatus(heading,fmt.format(count)+(count===1?' record':' records')+(displayedQuery?' for “'+displayedQuery+'”':''));
    const limited=scope!=='all'||filters.some(f=>f.value);
    list.innerHTML=count?rowsMarkup(result,scope):`<div class="panel empty">
      ${icon('search-x',30)}<h2>No matching records</h2>
      <p>${limited?'Try the same query across all public records.':'Check the spelling, or try a formula such as C8H10N4O2 or an identifier such as CID 2519.'}</p>
      <div class="actions">
        ${limited&&displayedQuery?button('broaden','Search all records','search','primary'):''}
        <a class="btn" href="/${kind}">Clear search and filters</a>
      </div></div>`;
    pager.innerHTML=totalPages>1?`${current>1?link(current-1,'Previous','left'):''}<span>Page ${current} of ${totalPages}</span>${current<totalPages?link(current+1,'Next','right'):''}`:'';
    if (focus) heading.focus();
  }
  function fail(message) {
    stop();
    list.removeAttribute('aria-busy');
    updateStatus(heading,message,'error');
    list.innerHTML=button('retry-search','Retry search','refresh-cw');
  }
  function run(focus=false) {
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
    externalOption();
    const id=++sequence;
    clearTimeout(timer);
    if (page!==1 || Object.values(values).some(Boolean)) {
      list.innerHTML='';
      updateStatus(heading,'Searching public records…');
    }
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
