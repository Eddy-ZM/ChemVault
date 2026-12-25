import { esc } from '../ui/html.js';
import { diagram } from '../view/drawing.js';

export function isomerChoices(candidate) {
  if (!candidate.isomers?.length) return '';
  return `<div class="isomer-options"><span class="small">Named stereoisomers (optional)</span>
    ${candidate.isomers.map(({name},index)=>`<button type="button" data-action="isomer" data-index="${index}" class="btn quiet">${esc(name)}</button>`).join('')}</div>`;
}

export function configurationCaption(stereo) {
  return stereo ? `Example configuration ${stereo.index+1} of ${stereo.count}` : 'Estimated 3D';
}

export function configurationHint(stereo) {
  const example=stereo.label ? ` (${stereo.label})` : '';
  const more=stereo.truncated?' More configurations are possible.':'';
  return 'Stereochemistry is unspecified at one or more positions. '+
    `This 3D model shows an example configuration${example}. Your input is unchanged.${more}`;
}

export function previewImage(candidate,caption) {
  if (!candidate.image) return diagram(candidate.structure,caption);
  return `<img class="diagram" alt="${esc(caption)}" src="data:image/svg+xml;charset=utf-8,${esc(encodeURIComponent(candidate.image))}">`;
}
