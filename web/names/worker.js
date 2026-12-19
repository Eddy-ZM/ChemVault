import init, { nameToSmiles } from 'nazuchem/web';
import { resolveName } from './resolver.js';

async function parse(name) {
  try {
    const response=await fetch(__CV_GRAMMAR__,{credentials:'omit',referrerPolicy:'no-referrer',redirect:'error'});
    if (!response.ok) throw new Error();
    const source=response.body.pipeThrough(new DecompressionStream('gzip'));
    await init({module_or_path:await new Response(source).arrayBuffer()});
  } catch {
    throw Object.assign(new Error(),{kind:'load'});
  }
  return nameToSmiles(name);
}

self.onmessage=async ({data})=>{
  try {
    self.postMessage({result:await resolveName(data.name,parse)});
  } catch (error) {
    self.postMessage({error:error.message});
  }
};
