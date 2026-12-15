import { search } from './search.js';

let data;
self.onmessage = async ({ data: { scope, filters, page, size, sequence } }) => {
  try {
    if (!data) data = fetch(scope==='knowledge'?'/v1/knowledge.json':'/v1/catalog.json',{
      credentials:'omit', referrerPolicy:'no-referrer', signal:AbortSignal.timeout(12000),
    }).then(res=>{
      if (!res.ok) throw new Error('Index missing');
      return res.json();
    });
    const rows=await data;
    let matches=search(rows,{...filters,scope,explain:true});
    if (filters.availability==='model') matches=matches.filter(r=>r.hasStructure);
    if (filters.availability==='family') matches=matches.filter(r=>r.generated);
    if (filters.availability==='record') matches=matches.filter(r=>!r.generated);
    const count=matches.length;
    const current=Math.max(1,Math.min(page,Math.ceil(count/size)));
    const start=(current-1)*size;
    const result=matches.slice(start,start+size);
    self.postMessage({sequence,result,count,current});
  } catch {
    data=null;
    self.postMessage({sequence,error:'Could not open the search index. Check your connection and retry.'});
  }
};
