import { page } from './shell.js';
import { icon } from '../ui/html.js';

export function help() {
  return page({path:'/help',kind:'help',title:'Using ChemVault',description:'How to read a guide, work with a structure, save and back up a local workspace.',
    content:`<article><h1>Using ChemVault</h1>
      <p class="lead">Start in Molecular Workbench without an account. <a href="/pages/molecular-modeling">Compare the three molecular tools</a> for structure input, storage and file exchange.</p>
      <p>Choose Search in the header or press Ctrl + K (⌘ + K on Mac) outside a text field. Press Escape to close a dialog.</p>
      <section id="find"><h2>Find and edit a compound</h2>
        <p>Type an English or Chinese name, such as <a href="/search?q=ibuprofen">ibuprofen</a> or 布洛芬, or a PubChem CID. Check the name and CID, especially for isomers. On a public result, <strong>Edit structure</strong> opens Molecule Studio in a new tab.</p>
        <p>If the search box shows no matching molecule, choose <strong>Create in 3D</strong>. On a generated draft, choose <strong>Edit in 3D</strong> or <strong>Edit drawing</strong>. For a custom name, draw the structure or enter SMILES. Use <code>SMILES: CCO</code> to identify a short string as a structure.</p>
        <p><a href="/workbench?create=1">Create a molecule</a> to work privately. Use an English systematic name, an exact known name, a SMILES string or a drawing. A nickname can label the workspace. Check the proposed structure and stereochemistry before opening. The first use of a systematic name downloads the local parser. The editor sends no input to a chemical service.</p>
        <p>The preview updates as you change the drawing or SMILES. Drag the estimated 3D model to rotate it. When stereochemistry is unspecified, compare example configurations or enter a known isomer. Measurements describe the displayed model. They cannot establish which isomer you have.</p>
        <p>Choose <strong>Generate &amp; open</strong>, then <strong>Save</strong> to keep the result in <a href="/vault">My Vault</a>. For an older generated drawing with unspecified stereochemistry, choose <strong>Generate 3D copy</strong>. Editing starts a copy with your notes and extra attachments. The original keeps its atom-specific annotations and measurements.</p>
        <p>For measurements and notes, choose <strong>Open in Workbench</strong> or <strong>Open from PubChem</strong>. In Workbench, <a href="/workbench?find=">Find molecule</a> lets you switch structures. If the name is missing, choose <strong>Search PubChem</strong> and try an English name or CID. Public lookups require a connection. Some compounds only have 2D drawings.</p>
      </section>
      <p><a href="#measure">Measure a model</a> · <a href="#files">Open a file</a> · <a href="#backup">Back up or restore</a></p>
      <section id="measure"><h2>Explore a structure</h2>
        <p>In a 3D view, select two atoms for distance (Å) or three for an angle (°). Select the vertex second. Select an atom again to remove it. <a data-cv-link href="https://docs.chemvault.science/manual/knowledge-records/#测量键长和键角" lang="zh-CN">中文测量教程</a></p>
        <ol><li>Open <a href="/knowledge/cyclohexane-chair">The cyclohexane chair</a>. Choose <strong>Open in Workbench</strong> to load the illustrated conformer with its two example annotations.</li>
        <li>Drag to rotate, or focus the structure and use the arrow keys. Use + and − to zoom. Reset view returns to the original angle.</li>
        <li>Select C1 and C2 on the model or in the atom list. Choose <strong>Measure</strong> for the distance. Clear, select C2, C1 and C3, then measure the angle at C1. Only a 3D model with ångström coordinates supports these measurements.</li>
        <li>Select one or more atoms, choose <strong>Annotate</strong> and add a label. Orange dots indicate annotations. Choose a measurement or label in the notebook to select its atoms again.</li>
        <li>Write in Notes and name your workspace. Choose <strong>Save</strong> or press Ctrl/⌘ + S. Wait for “Saved in this browser” before leaving. Open it again from <a href="/vault">My Vault</a>.</li></ol>
      </section>
      <section id="files"><h2>Bring your own file</h2>
        <p>Choose <a href="/workbench?open=file">Import file</a> for a UTF-8 V2000 MOL or SDF. A file may contain up to 100 records, with up to 500 atoms and 999 bonds each. The file limit is 2 MiB. Select a record to work on. The original file, including other records, stays with the workspace.</p>
        <p>Use standard 3D headers and coordinates in Å. An unmarked flat drawing is treated as 2D. No conformer or missing bond is inferred. Generated 2D drawings show connectivity. Refer to the original for stereo and radical details. Keep your own copy when exporting from another application.</p>
        <p>Add supporting files in Notebook. The total limit is 16 files and 8 MiB per workspace including its structure. Each additional file can be up to 5 MiB. Only download files you trust.</p>
      </section>
      <section id="backup"><h2>Keep a portable copy</h2>
        <p><strong>Opened</strong> marks a visit to a saved workspace in this browser. <strong>Updated</strong> marks a saved change. Reopening does not save new edits. <a data-cv-link href="https://docs.chemvault.science/manual/workspace-backup/#在新浏览器中恢复" lang="zh-CN">中文恢复步骤</a></p>
        <p>My Vault is private to this site and browser profile. It does not sync between devices. Browser settings, private sessions and storage limits can cause data loss. If a save fails, keep the tab open and export the workspace.</p>
        <p>Use <strong>Export</strong> in Workbench to download the current workspace as a .cvault file, including unsaved edits. MOL and SDF carry only the selected structure. SDF also retains record fields.</p>
        <p>Use <strong>Export full backup</strong> in My Vault for all saved work, original files, attachments, favorites, migrated records and trash. The backup is unencrypted. Keep it private. To restore, choose <strong>Import backup</strong> in the new browser. An existing workspace with the same ID is preserved and the incoming one becomes a separate copy.</p>
        <p>The vault holds up to 256 workspaces within a 64 MiB backup limit, subject to available storage. Restore deleted items from Trash. Only permanent deletion frees their space.</p>
      </section>
      <section><h2>Read the evidence</h2>
        <p>Catalogue descriptions await review. Generated series entries describe a family and may not identify a single molecule. A computer-generated conformer illustrates one possible geometry. Follow the source links before citing a scientific claim.</p>
        <p>Search runs on public records. An optional PubChem lookup sends only the query you approve to NCBI. Private notes, structures and files are never used for that lookup.</p>
        <div class="actions"><a class="btn primary" href="/knowledge">Browse knowledge ${icon('arrow-right')}</a><a class="btn" href="https://docs.chemvault.science/">Product documentation ${icon('arrow-up-right')}</a></div>
      </section></article>`});
}
