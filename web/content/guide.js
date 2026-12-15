// Atom labels refer to the deposited atom order, never the clockwise ring order.
export const chair = {
  key: 'article:cyclohexane-chair', id: 'cyclohexane-chair', type: 'article',
  typeLabel: 'Study guide', article: true, generated: false, hasStructure: true,
  title: 'The cyclohexane chair', url: '/knowledge/cyclohexane-chair',
  formula: 'C6H12', topic: 'Stereochemistry',
  summary: 'Why does a six-membered ring fold? Locate axial and equatorial hydrogens, then measure a bond angle in a chair conformer.',
  aliases: ['cyclohexane conformation', 'chair flip', 'ring flip', 'axial', 'equatorial', '环己烷', '椅式构象'],
  identifiers: ['PubChem CID 8078'], status: 'Editorial draft · awaiting independent review',
  revision: { editor: 'Codex', updated: '2026-12-15', scientificReview: 'Pending' },
  moleculeKey: 'compound:cyclohexane', conformer: '00001F8E00000001',
  examples: [
    { atomIds: ['a7'], text: 'Axial H7 points approximately along the ring axis.' },
    { atomIds: ['a8'], text: 'Equatorial H8 extends outwards from C1.' },
  ],
  sections: [
    { title: 'Why the ring folds', items: [
      'A regular flat hexagon has internal angles of 120°. In cyclohexane each carbon forms four single bonds, with a preferred geometry close to tetrahedral (109.5°). A flat ring would also line up neighbouring C–H bonds when viewed down a C–C bond.',
      'Folding into a chair brings the C–C–C angles closer to tetrahedral and staggers adjacent bonds. Look along an edge of the model to see the offset. The flat hexagon in a structure drawing tells you which atoms connect, but it hides this shape. [1]',
    ] },
    { title: 'Find the two hydrogens', items: [
      'In Workbench, find C1 and its two hydrogen neighbours. The bond to H7 runs roughly parallel to the ring axis (axial). The bond to H8 points out around the rim (equatorial). Follow the ring to C2 and look for the reversal in the axial direction. [2, 3]',
      'Each carbon has one of each. During a chair flip, axial and equatorial positions exchange while a substituent on the upper face stays on the upper face. Rotating the whole model only changes your viewpoint. [2]',
    ] },
    { title: 'Measure the chair', exercise: true, items: [
      'In Workbench, choose C2, C1 and C3 in that order from the atom list, then choose Measure. C1 is the vertex. Compare the angle with 109.5°.',
      'Clear the selection. Choose C1 and C2, then Measure to find the bond length in ångströms (Å). The labels follow the atom order in this file, so consecutive labels need not be bonded. [3]',
      'Rotate the model. The apparent angle on screen changes while the angle calculated from the 3D coordinates stays the same.',
    ] },
    { title: 'What the model tells you', items: [
      'This example is one computed PubChem3D conformer. It can illustrate local geometry. A single set of coordinates cannot establish a solution population, a rate of interconversion or an experimentally measured bond length. [3, 4]',
    ] },
  ],
  sources: [
    { label: 'John McMurry, Organic Chemistry §4.5 · Conformations of cyclohexane', url: 'https://openstax.org/books/organic-chemistry/pages/4-5-conformations-of-cyclohexane' },
    { label: 'John McMurry, Organic Chemistry §4.6 · Axial and equatorial bonds', url: 'https://openstax.org/books/organic-chemistry/pages/4-6-axial-and-equatorial-bonds-in-cyclohexane' },
    { label: 'NCBI PubChem · Cyclohexane, CID 8078', url: 'https://pubchem.ncbi.nlm.nih.gov/compound/8078#section=3D-Conformer' },
    { label: 'NCBI · How PubChem3D conformers are generated', url: 'https://pubchem.ncbi.nlm.nih.gov/docs/pubchem3d' },
  ],
};
