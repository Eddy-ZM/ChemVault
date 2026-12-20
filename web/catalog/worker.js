import { search } from './search.js';
import { compoundNames } from './names.js';
import { suggestSpelling } from './spelling.js';

let data;
self.onmessage = async ({ data: { scope, filters, page, size, sequence } }) => {
  try {
    if (!data) data = fetch(scope==='knowledge'?'/v1/knowledge.json':'/v1/catalog.json',{
      credentials:'omit', referrerPolicy:'no-referrer', signal:AbortSignal.timeout(12000),
    }).then(res=>{
      if (!res.ok) throw new Error('Index missing');
      return res.json();
    });
    const includeNames=filters.q && !filters.availability && !filters.topic && (!filters.type || filters.type==='compound');
    const [rows,names]=await Promise.all([data,includeNames?compoundNames().catch(()=>[]):[]]);
    const extra=scope==='knowledge'?[]:names.filter(r=>r.publicOnly);
    let matches=search(extra.length?rows.concat(extra):rows,{...filters,scope,explain:true});
    const related=scope==='knowledge' && names.length?
      search(names,{q:filters.q,explain:true,exact:true}).slice(0,3):[];
    if (filters.availability==='model') matches=matches.filter(r=>r.hasStructure);
    if (filters.availability==='family') matches=matches.filter(r=>r.generated);
    if (filters.availability==='record') matches=matches.filter(r=>!r.generated);
    const count=matches.length;
    const current=Math.max(1,Math.min(page,Math.ceil(count/size)));
    const start=(current-1)*size;
    const result=matches.slice(start,start+size);
    const spelling=count?'':suggestSpelling(names,{...filters,scope});
    self.postMessage({sequence,result,count,current,related,spelling});
  } catch {
    data=null;
    self.postMessage({sequence,error:'Could not open the search index. Check your connection and retry.'});
  }
};
