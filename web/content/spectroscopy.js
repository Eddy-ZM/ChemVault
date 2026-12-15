// The linked snapshot preserves the original exercises. Its editorial scores
// are not measurements and play no part in either assignment.
const exercises = 'https://github.com/Eddy-ZM/ChemVault/blob/d2095756bf8b4a58d0fa25a557833a938a05e6b3/data/spectroscopy-data.js';
const text = 'https://openstax.org/books/organic-chemistry/pages/';
const fractions = 'https://physics.nist.gov/cgi-bin/Compositions/stand_alone.pl?ele=';

// Model only the halogen substitution. Keep the NIST central values as
// fractions and round once, after normalising the light-isotope peak to 100.
function isotopeRow(pair, light, heavy) {
  return [pair, light.toFixed(4), heavy.toFixed(4), (100 * heavy / light).toFixed(1)];
}

const proton = 'δ 9.8 ppm';
const pair = 'M : M+2 ≈ 1 : 1';
const revision = { editor: 'Codex', updated: '2026-12-15', scientificReview: 'Pending' };

export const spectroscopyCases = new Map([
  ['spectroscopy:aldehyde-vs-ketone', {
    title: 'Aldehyde or ketone?',
    aliases: ['Aldehyde vs ketone discrimination', '醛与酮', '醛酮鉴别'],
    summary: 'An infrared band points to a carbonyl group. Use two NMR signals to decide whether the carbonyl carbon carries a hydrogen.',
    provenance: 'ChemVault teaching scenario',
    caseStudy: {
      revision,
      kind: 'Teaching scenario',
      question: 'Which signal distinguishes an aldehyde from a ketone?',
      clue: '¹H NMR · ' + proton,
      conditions: 'Assume a single pure compound. The exercise gives three hypothetical signals without a solvent, temperature, NMR reference or IR sampling method. [1]',
      table: {
        caption: 'Selected signals for the hypothetical unknown [1]',
        columns: ['Method', 'Quantity', 'Given value'],
        rows: [
          ['IR', 'Wavenumber', '1718 cm⁻¹'],
          ['¹H NMR', 'Chemical shift and integral', proton + ', 1 H'],
          ['¹³C NMR', 'Chemical shift', 'δ ≈ 200 ppm'],
        ],
      },
      next: { label: 'Compare with benzaldehyde', url: '/molecules/benzaldehyde',
        identifier: 'PubChem CID 240', formula: 'C7H6O', reference: 5 },
    },
    sections: [
      { title: 'Set up the comparison', items: [
        'Limit the candidates to a simple aldehyde (R–CHO) and a ketone (R–CO–R′). Only the aldehyde has a hydrogen atom attached directly to the carbonyl carbon. [2]',
      ] },
      { title: 'Observations', items: [
        'The proton resonance lies far downfield and integrates to one hydrogen. The exercise gives no splitting pattern or experimental spectrum. [1, 3]',
      ] },
      { title: 'Interpret the signals', items: [
        'The IR band is close to 1715 cm⁻¹, typical of a saturated aliphatic ketone. Conjugation can shift a carbonyl band, so one wavenumber cannot settle the assignment. Both classes can give a ¹³C signal near 200 ppm. [3]',
        'The one-proton signal at ' + proton + ' fits the usual position of a formyl hydrogen near 10 ppm. A ketone has no such hydrogen. [2, 3]',
      ] },
      { title: 'Conclusion', items: [
        'The proton evidence favours an aldehyde. The three signals leave the rest of the structure undetermined.',
      ] },
      { title: 'Limits and checks', items: [
        'An aldehyde impurity could supply the downfield signal in a mixture. Check the full spectrum and integration. Look for aldehyde C–H bands around 2700–2760 and 2800–2860 cm⁻¹. The exercise leaves both regions unreported. [1, 3]',
      ] },
      { title: 'Check a known example', items: [
        'Open benzaldehyde in Workbench. Find C8 bonded to H14 and double-bonded to O1. These labels follow the atom order in the computed PubChem conformer 000000F000000001. [5]',
        'NIST provides an experimental gas-phase IR spectrum of benzaldehyde. Use it for comparison only. The identity of the hypothetical unknown remains open. [4]',
      ] },
    ],
    sources: [
      { label: 'ChemVault · Original carbonyl exercise and signal values', url: exercises + '#L8-L13' },
      { label: 'McMurry, Organic Chemistry §19.3 · Hydrogen on an aldehyde carbonyl', url: text + '19-3-oxidation-of-aldehydes-and-ketones' },
      { label: 'McMurry, Organic Chemistry §19.14 · Carbonyl IR and NMR ranges', url: text + '19-14-spectroscopy-of-aldehydes-and-ketones' },
      { label: 'NIST Chemistry WebBook · Benzaldehyde, experimental gas-phase IR', url: 'https://webbook.nist.gov/cgi/cbook.cgi?ID=C100527&Index=0&Type=IR-SPEC#IR-SPEC' },
      { label: 'NCBI PubChem · Benzaldehyde, CID 240 and 3D conformer', url: 'https://pubchem.ncbi.nlm.nih.gov/compound/240' },
    ],
  }],
  ['spectroscopy:halogen-isotope', {
    title: 'Chlorine or bromine?',
    aliases: ['Halogen isotope pattern audit', '卤素同位素', '氯与溴', '同位素峰'],
    summary: 'Two peaks in a mass spectrum have nearly equal heights. Calculate the expected isotope pattern for one chlorine atom and for one bromine atom.',
    provenance: 'ChemVault calculation using NIST isotope fractions',
    caseStudy: {
      revision,
      kind: 'Calculated example',
      question: 'Which halogen gives two nearly equal peaks?',
      clue: pair,
      conditions: 'Assume a singly charged molecular ion (z = +1) with one Cl or Br atom. Use natural isotope fractions and equal detector response. Ignore isotope variation in other elements.',
      table: {
        caption: 'NIST isotope fractions [2, 3] and calculated relative intensity (M = 100, unitless)',
        columns: ['Isotope pair', 'Light fraction', 'Heavy fraction', 'M+2 intensity'],
        rows: [
          isotopeRow('³⁵Cl / ³⁷Cl', 0.7576, 0.2424),
          isotopeRow('⁷⁹Br / ⁸¹Br', 0.5069, 0.4931),
        ],
      },
      next: { label: 'Check the bromobenzene formula', url: '/molecules/bromobenzene',
        identifier: '108-86-1', formula: 'C6H5Br', reference: 5 },
    },
    sections: [
      { title: 'Calculate a reference pair', items: [
        'Call the lighter peak M. Replacing its halogen isotope with the heavier one increases the nominal m/z by 2 for this charge. Set the intensity of M to 100. [2, 3, 4]',
        'Relative intensity of M+2 = 100 × heavy isotope fraction / light isotope fraction. Round the result to one decimal place.',
      ] },
      { title: 'Observations', items: [
        'The teaching exercise gives ' + pair + ', without absolute m/z values or measured intensities. The calculated intensities use the central values of the NIST fractions and omit their uncertainties. [1, 2, 3]',
      ] },
      { title: 'Interpret the pair', items: [
        'For chlorine the heavier peak is about a third as high as the lighter one. For bromine the two are almost level. These ratios compare two peaks within each pair, independently of the tallest peak in the full spectrum. [4]',
      ] },
      { title: 'Conclusion', items: [
        'One bromine atom gives the closer match. Peak spacing alone cannot distinguish chlorine from bromine.',
      ] },
      { title: 'Limits and checks', items: [
        'A fragment retaining bromine can show the same pair. Check the molecular-ion assignment and charge before using this clue to constrain a formula. Overlapping peaks, isotope enrichment or multiple halogens require a fuller isotope calculation. [4]',
      ] },
      { title: 'Check a known example', items: [
        'Count the Br atoms in the bromobenzene formula. For C₆H₅Br, the light isotope gives nominal m/z 156 (6 × 12 + 5 × 1 + 79). Replacing ⁷⁹Br with ⁸¹Br gives 158. Compare this prediction with the separate NIST electron ionization spectrum. Its experimental peak heights were not used in the calculation. [5]',
      ] },
    ],
    sources: [
      { label: 'ChemVault · Original teaching question and approximate intensity ratio', url: exercises + '#L36-L40' },
      { label: 'NIST · Isotopic composition of chlorine, ³⁵Cl and ³⁷Cl', url: fractions + 'Cl' },
      { label: 'NIST · Isotopic composition of bromine, ⁷⁹Br and ⁸¹Br', url: fractions + 'Br' },
      { label: 'McMurry, Organic Chemistry §12.3 · Halide molecular and fragment ions', url: text + '12-3-mass-spectrometry-of-some-common-functional-groups' },
      { label: 'NIST Chemistry WebBook · Bromobenzene formula, CAS RN and experimental EI spectrum 291408', url: 'https://webbook.nist.gov/cgi/cbook.cgi?ID=C108861&Mask=200#Mass-Spec' },
    ],
  }],
]);
