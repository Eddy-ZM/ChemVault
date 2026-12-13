export const esc = value => String(value ?? '').replace(/[&<>"']/g, c => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));
export const icon = (name, size = 19) =>
  `<svg class="ico" width="${size}" height="${size}" aria-hidden="true" focusable="false"><use href="/v1/icons.svg#${esc(name)}"></use></svg>`;
export const formula = text => esc(text).replace(/([A-Za-z)])(\d+)/g, '$1<sub>$2</sub>');
export const button = (action, name, glyph, cls = '', extra = '') =>
  `<button type="button" class="btn ${cls}" data-action="${action}" ${extra}>${glyph ? icon(glyph) : ''}${esc(name)}</button>`;
export const tool = (action, label, glyph, extra = '') =>
  `<button type="button" class="icon-btn" data-action="${action}" aria-label="${esc(label)}" title="${esc(label)}" ${extra}>${icon(glyph)}</button>`;

export function linkToSource({ label, url }) {
  if (/^\/(knowledge|molecules)\/[a-z0-9-]+(?:\/[a-z0-9-]+)?$/.test(url)) {
    return `<a class="source-link" href="${esc(url)}">${esc(label)}</a>`;
  }
  try {
    const parsed = new URL(url, 'https://chemvault.science');
    if (parsed.protocol === 'https:' && !parsed.username && !parsed.password) {
      return `<a class="source-link" href="${esc(parsed.href)}" rel="noopener noreferrer" target="_blank">${esc(label)} ${icon('arrow-up-right', 16)}</a>`;
    }
  } catch { /* Unusable addresses are kept as labels. */ }
  return esc(label);
}

export function workbenchURL(model, guide = false) {
  const opts = new URLSearchParams({record: model.source.recordKey, version: model.source.version});
  if (guide) opts.set('entry', model.guide.key);
  return '/workbench?' + opts.toString();
}
export const atomName = atom => atom.element + atom.id.slice(1);
export function atomDetail(atom) {
  const charge = atom.charge;
  return (atom.isotope || '') + atomName(atom) + (charge ? ' (' + (charge > 0 ? '+' : '−') + Math.abs(charge) + ')' : '');
}
export function labelAtoms(structure, ids) {
  return ids.map(id => atomName(structure.atoms.find(a => a.id === id))).join('–');
}
