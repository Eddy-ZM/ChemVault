# ChemVault

ChemVault is a chemistry knowledge and research-workflow product for finding scientific records, organizing research material, exploring molecular structures, and moving between connected laboratory tools.

## Website

Browse **Knowledge** to read about chemistry and **Molecules** to search by name, formula, synonym or identifier. Search results keep different chemical identities separate. A record shows its sources, review status and any available structural models. Generated catalogue entries are marked for review.

### Find a molecule to edit

Start typing an English or Chinese name (for example **ibuprofen** or **布洛芬**) on the homepage, in search, or with **Find molecule** in Workbench. Choose **Edit structure** to open the selected public CID in Molecule Studio. Use **Edit SMILES** and **Load SMILES** there. This leaves the Workbench notebook untouched. For measurements or annotations, choose **Open in Workbench** or **Open from PubChem**.

The [public name list](web/catalog/compound-names.json) maps 2,829 names and aliases to 731 CIDs. It includes 40 pinned structures. Other matches load a CID-checked SDF from PubChem on demand. If there is no 3D conformer, Workbench displays the 2D record with physical measurements disabled. To look beyond the list, choose **Search PubChem** with an English name or CID. Typing in the finder does not contact PubChem.

Names are editorial lookup aids. The identifiers were checked against [PubChem](https://pubchem.ncbi.nlm.nih.gov/docs/pug-rest), with [Wikidata CID](https://www.wikidata.org/wiki/Property:P662) and [InChIKey](https://www.wikidata.org/wiki/Property:P235) cross-checks where available. Verify the CID and stereochemistry before use. After a list change, regenerate the Studio and Chinese site copies with their sync scripts and rerun the search tests in all three repositories.

### Create or edit a molecule privately

When a name has no matching public entry, search can suggest a local structure. Try **carvone** and choose either the unspecified 2D structure or an explicit **(R)** or **(S)** isomer. Search terms appear in the page URL. For private input, open **Create molecule** in [Workbench](https://chemvault.science/workbench?create=1) and enter the structure there.

1. Use **Name** for supported common names or English systematic names. [Nazuchem](https://github.com/Ameyanagi/nazuchem) runs locally in a worker. Review the preview and stereochemistry. If a name cannot be resolved, use **SMILES** or **Draw** and put your own label in **Workspace name**.
2. Choose **Generate & open**. [OpenChemLib](https://cheminfo.github.io/openchemlib-js/) estimates a 3D conformer where possible. Coordinates are predictions. Use the 2D option for a drawing. A 2D fallback keeps physical measurements disabled.
3. Choose **Save** to keep a private copy in My Vault. Editing a structure creates a separate version with notes and extra files. Measurements and annotations stay with the original geometry. Export a `.cvault` backup to move the workspace to another browser.

Creating a draft leaves the public catalogue unchanged. The [local SMILES templates](web/create/public-smiles.json) are keyed by public CID. The build bundles the parser and library licences alongside their assets.

### Follow a structure into Workbench

1. Search for cyclohexane and read **The cyclohexane chair**. Choose **Open in Workbench** to load the article’s model and its two hydrogen labels.
2. Choose C1 and C2 in the atom list and select **Measure**. Clear the selection, then choose C2, C1 and C3 for the angle at C1. Add an annotation and notes, then save. On a phone use the **Atoms**, **Structure** and **Notes** panels.
3. Refresh and reopen the saved record in **My Vault**. Export a `.cvault` file and import it in a new browser profile. For all saved work, trash, attachments, favorites and recovered records, use **Export full backup**. Keep these unencrypted files private.

You can also open your own V2000 MOL or SDF. Pick a record from multi-record files. Physical measurements require a 3D model with coordinates in ångströms. The [format guide](docs/rebuild/chemistry.md) describes the limits.

No sign-in is needed. Clearing site data or switching browser, host or port can make [locally saved work](docs/rebuild/storage.md) inaccessible. External lookup sends the chosen public search term to PubChem only when requested.

See the [local preview guide](docs/rebuild/architecture.md) and [V1 review](docs/rebuild/STATUS.md) for setup, migration notes and test results.

## Connected services

### Research and product workspaces

- Move between Compound Search, File Library, Lab, Molecule Studio, Mail, Notifications, Forms, Downloads, User Center, and Documentation.
- Review public research directions, platform capabilities, publications, project notes, team information, and contact options.
- Submit support, feedback, early-access, newsletter, and enterprise enquiries through tracked website forms.
- Access account, plan, billing-management, and data-request entry points through ChemVault User Center.

### Plans and cloud services

- Free access covers the public knowledge site, basic connected-app entry points, and local-first Molecule Studio capabilities.
- Pro adds paid cloud services such as higher storage and analysis allowances, mail capacity, and optional metered cloud quantum calculation.
- Team/Lab remains an approved-pilot offering while organization membership, seat provisioning, and shared-resource controls are completed.
- Enterprise/Institution access is reviewed around capacity, procurement, support, data boundaries, and integration requirements.

Public checkout remains disabled until the production billing, legal, tax, support, and cross-service canaries are approved. Plan descriptions therefore represent the intended controlled service boundary rather than an invitation to make a live purchase today.

## Molecule Studio

ChemVault Model provides molecule search, 2D input, structure-file import, property inspection, 3D visualization, and local export. The Windows application adds local or user-licensed Gaussian, ORCA, PySCF, and xTB workflows with preflight checks, progress, cancellation, project history, result comparison, and report exports.

Local engines use the user's own computer and do not consume ChemVault cloud quota. Optional ChemVault-hosted quantum calculation is a separate Pro-or-higher service with a centrally enforced daily allowance.

## Apple App

The native ChemVault Apple app supports iPhone, iPad, and Mac without using a WebView shell.

- Search compounds by name, synonym, formula, identifier, or SMILES.
- Use the built-in compound index when live enrichment is unavailable.
- Review formula, domain, type, summaries, tags, and record links.
- Open connected Files, Documentation, Lab, Mail, Notifications, account, and settings surfaces.
- Use English or Simplified Chinese with automatic region selection and manual language control.

## Availability

ChemVault is in controlled beta. Public knowledge pages and explicitly marked local tools are available now; paid cloud services, Team collaboration, platform distribution, and provider-backed operations are enabled only after their documented release gates pass.

## License

This repository is source-available for review and reference, but it is not open source. No rights are granted to use, copy, modify, distribute, host, deploy, or create derivative works without prior written permission from Ziwen Mu or the repository owner. See [LICENSE](./LICENSE). All rights reserved.
