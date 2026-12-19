import { esc } from '../ui/html.js';
import { diagram } from '../view/drawing.js';

export function isomerChoices(candidate) {
  if (!candidate.isomers?.length) return '';
  return `<div class="isomer-options"><span class="small">For 3D, choose a stereoisomer</span>
    ${candidate.isomers.map(({name},index)=>`<button type="button" data-action="isomer" data-index="${index}" class="btn quiet">${esc(name)}</button>`).join('')}</div>`;
}

export function previewImage(candidate,caption) {
  if (!candidate.image) return diagram(candidate.structure,caption);
  return `<img class="diagram" alt="${esc(caption)}" src="data:image/svg+xml;charset=utf-8,${esc(encodeURIComponent(candidate.image))}">`;
}
