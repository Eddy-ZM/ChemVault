// Local regression. Name and geometry workers, IndexedDB, import and download
// all run against the real build. Only the PubChem response is controlled.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium, firefox, webkit } from 'playwright';
import { Molecule } from 'openchemlib';

const baseURL=process.env.CV_PREVIEW||'http://127.0.0.1:8788';
const {origin,hostname}=new URL(baseURL);
assert.ok(['localhost','127.0.0.1','[::1]'].includes(hostname));
const pubchem='https://pubchem.ncbi.nlm.nih.gov';
const carvone={CID:7439,Title:'Carvone, (+-)-',MolecularFormula:'C10H14O',InChIKey:'ULDHMXUKGWMISQ-UHFFFAOYSA-N'};
const smiles='CC1=CC[C@H](CC1=O)C(=C)C';
const label='Private test A-4371';
const note='Local observation 8137';
const systematic='4-bromo-3,5-difluorobenzaldehyde';
const flag=async route=>route.fulfill({status:200,headers:{'access-control-allow-origin':'*'},
  json:{PropertyTable:{Properties:[carvone]}}});

async function run(engine,width) {
  const browser=await engine.launch();
  const unexpected=[],errors=[],publicRequests=[];
  async function page() {
    const pg=await browser.newPage({baseURL,viewport:{width,height:900},serviceWorkers:'block'});
    pg.setDefaultTimeout(18000);
    pg.on('pageerror',e=>errors.push(e.message));
    await pg.route('**/*',async route=>{
      const request=route.request(),url=new URL(request.url());
      if (url.origin===pubchem && url.pathname.includes('/name/carvone/')) {
        const headers=await request.allHeaders();
        assert.equal(headers.cookie,undefined);
        assert.equal(headers.referer,undefined);
        publicRequests.push(url.pathname);
        return flag(route);
      }
      if (url.origin!==origin || request.method()!=='GET' ||
          [label,smiles,note].some(t=>decodeURIComponent(url.href).includes(t))) {
        unexpected.push(url.pathname);
        return route.abort();
      }
      return route.continue();
    });
    return pg;
  }
  let p=await page();
  const $=selector=>p.locator(selector);
  const action=id=>$('[data-action="'+id+'"]');
  const submit=()=>$('.builder button[type=submit]').click();
  const fit=async()=>assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);
  const download=async()=>{
    await action('export').click();
    const pending=p.waitForEvent('download');
    await action('workspace').click();
    return readFile(await (await pending).path());
  };
  const save=async()=>{
    await action('save').click();
    await $('#save-state').filter({hasText:'Saved in this browser'}).waitFor();
  };
  try {
    await p.goto('/search?q=carvone');
    await action('edit-draft').waitFor();
    assert.match(await $('#generated-result').innerText(),/CID 7439/);
    assert.deepEqual(await action('isomer').allTextContents(),['(R)-carvone','(S)-carvone']);
    assert.equal(publicRequests.length,0);
    assert.equal(await $('#match-list .empty').isVisible(),false);
    await action('pubchem').click();
    await $('#external [data-cid="7439"]').waitFor();
    assert.equal(publicRequests.length,1);
    assert.match(await $('#result-count').innerText(),/1 PubChem result/);
    assert.doesNotMatch(await $('#main').innerText(),/No matching records|0 records/);
    await fit();
    await $('#catalog-form input').fill('test-change');
    assert.equal(await $('#external li, .draft-result').count(),0);
    assert.doesNotMatch(await $('#result-count').innerText(),/PubChem|draft/);
    // A newly submitted query supersedes any in-flight parser or lookup.
    await $('#catalog-form input').fill('4-ethyl-2-methoxyphenol');
    await $('#catalog-form input').press('Enter');
    await $('#generated-result .draft-check, #generated-result .draft-result').first().waitFor();
    await $('#catalog-form input').fill(systematic);
    await $('#catalog-form input').press('Enter');
    await action('open-draft').waitFor();
    assert.match(await $('#generated-result').textContent(),/C7H3OBrF2/);
    await action('open-draft').click();
    await $('#work-title').waitFor();
    assert.equal(await $('#work-title').inputValue(),systematic);
    assert.ok(await action('measure').isEnabled());
    await action('edit-copy').click();
    await $('.preview-description strong').waitFor();
    await $('#molecule-smiles').fill('C1CC');
    await submit();
    await $('.builder-status[data-tone=error]').waitFor();
    assert.equal(await $('#work-title').inputValue(),systematic);
    await $('#molecule-smiles').fill(smiles);
    await $('#molecule-label').fill(label);
    await $('.preview-description strong').filter({hasText:'C10H14O'}).waitFor();
    await submit();
    await $('#work-title').filter({visible:true}).waitFor();
    await $('dialog.creator').waitFor({state:'detached'});
    assert.equal(await $('#work-title').inputValue(),label);
    assert.equal(await $('[data-atom]').count(),25);
    assert.equal(await action('measure').isEnabled(),true);
    if (width<=1000) await $('.mobile-panels [data-action=objects]').click();
    await $('[data-atom=a1]').click();
    await $('[data-atom=a2]').click();
    await action('measure').click();
    await $('#notes').fill(note);
    await save();
    await p.reload();
    await $('#notes').waitFor({state:'attached'});
    assert.equal(await $('#notes').inputValue(),note);
    assert.equal(await $('#measurements .observation').count(),1);
    const bytes=await download(), item=JSON.parse(bytes).workspaces[0];
    assert.equal(item.structure.dimension,3);
    assert.ok(item.structure.sdf.includes('\n'+smiles+'\n'));
    await p.context().close();
    p=await page();
    await p.goto('/vault');
    await action('restore-backup').click();
    await $('#local-file').setInputFiles({name:'private.cvault',mimeType:'application/octet-stream',buffer:bytes});
    await action('read').click();
    await p.getByRole('link',{name:label,exact:true}).click();
    await $('#notes').waitFor({state:'attached'});
    assert.ok((await download()).equals(bytes));
    await action('edit-copy').click();
    await $('.preview-description strong').waitFor();
    assert.equal(await $('#molecule-smiles').inputValue(),smiles);
    await $('#molecule-smiles').fill('[Na+].[Cl-]');
    await $('#molecule-label').fill('New salt');
    await submit();
    await $('dialog.creator').waitFor({state:'detached'});
    assert.equal(await $('#notes').inputValue(),note);
    assert.equal(await $('#measurements .observation').count(),0);
    assert.equal(await action('measure').isDisabled(),true);
    await save();
    await p.goto('/vault');
    await $('.vault-tools input').fill('A-4371');
    assert.equal(await $('.vault-item').count(),1);
    await p.getByRole('link',{name:label,exact:true}).click();
    await $('#notes').waitFor({state:'attached'});
    assert.equal(await $('#measurements .observation').count(),1);
    await fit();
    await p.goto('/workbench?create=1');
    await $('#chemical-name').fill('C2H6O');
    await submit();
    await $('.builder-status[data-tone=error]').waitFor();
    await p.context().close();
    p=await page();
    await p.goto('/search?q=Project-Q-143');
    await action('custom-draw').click();
    await $('.sketch canvas').first().waitFor();
    assert.equal(await $('#molecule-label').inputValue(),'Project-Q-143');
    await $('.sketch').scrollIntoViewIfNeeded();
    const rect=await $('.sketch').boundingBox();
    const x=rect.x+rect.width*.42,y=rect.y+rect.height*.38;
    await p.mouse.move(x,y);
    await p.mouse.down();
    await p.mouse.move(x+60,y+30,{steps:8});
    await p.mouse.up();
    await $('.sketch-value').filter({hasText:'CC'}).waitFor();
    await action('by-smiles').click();
    assert.equal(await $('#molecule-smiles').inputValue(),'CC');
    await $('#molecule-label').fill('Drawn ethane');
    await submit();
    await $('#work-title').waitFor();
    assert.equal(await $('[data-atom]').count(),8);
    await fit();
    await p.context().close();
    p=await page();
    await p.goto('/search?q=carvone');
    await action('isomer').nth(0).click();
    await $('#work-title').waitFor();
    assert.equal(await $('#work-title').inputValue(),'(R)-carvone');
    const r=JSON.parse(await download()).workspaces[0].structure;
    assert.equal(r.dimension,3);
    assert.equal(Molecule.fromMolfile(r.sdf).getIDCode(),Molecule.fromSmiles(smiles).getIDCode());
    await p.context().close();
    p=await page();
    await p.goto('/workbench?create=1');
    await $('#chemical-name').fill('carvone');
    await action('isomer').nth(1).click();
    await $('.preview-description').filter({hasText:'CID 16724'}).waitFor();
    await submit();
    await $('#work-title').waitFor();
    assert.equal(await $('#work-title').inputValue(),'(S)-carvone');
    const s=JSON.parse(await download()).workspaces[0].structure;
    assert.equal(s.dimension,3);
    assert.equal(Molecule.fromMolfile(s.sdf).getIDCode(),Molecule.fromSmiles(smiles.replace('@','@@')).getIDCode());
    assert.notEqual(Molecule.fromMolfile(s.sdf).getIDCode(),Molecule.fromMolfile(r.sdf).getIDCode());
    await fit();
    assert.deepEqual(errors,[]);
    assert.deepEqual(unexpected,[]);
    assert.equal(publicRequests.length,1);
    console.log('PASS',engine.name(),width,'name and direct draft, edit, save, fresh restore, measured original, 2D copy, draw, R/S round trip');
  } finally { await browser.close(); }
}

for (const [engine,width] of [[chromium,1440],[webkit,390],[firefox,768]]) await run(engine,width);
