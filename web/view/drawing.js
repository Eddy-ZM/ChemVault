import { esc, atomName } from '../ui/html.js';
import { frameFor } from './geometry.js';

const ink = '#263c56';
const r = n => Math.round(n * 100) / 100;
const path = (a,b) => `M${r(a.x)},${r(a.y)}L${r(b.x)},${r(b.y)}`;
const shift = (p,x,y) => ({x:p.x+x,y:p.y+y});
const offsets = order => order === 3 ? [-1,0,1] : order === 2 || order === 4 ? [-.52,.52] : [0];

function drawBond({start:a, end:b, order, stereo}, scale, imported) {
  const distance = Math.hypot(a.x-b.x, a.y-b.y) || 1;
  const vx = (a.y-b.y) / distance * scale, vy = (b.x-a.x) / distance * scale;
  if (imported && order === 1 && (stereo === 1 || stereo === 6)) {
    if (stereo === 1) return `<path fill="currentColor" stroke="none" d="${path(a,shift(b,vx*.13,vy*.13))}L${b.x-vx*.13} ${b.y-vy*.13}Z"/>`;
    const lines = Array.from({length:9},(_,i)=>{
      const f = (i+1)/10;
      const p = {x:a.x+(b.x-a.x)*f,y:a.y+(b.y-a.y)*f};
      return path(shift(p,-vx*.13*f,-vy*.13*f),shift(p,vx*.13*f,vy*.13*f));
    });
    return `<path d="${lines.join('')}"/>`;
  }
  if (imported && stereo === 4) {
    const parts = Array.from({length:13},(_,i)=>{
      const d = i%2 ? .045 : -.045;
      return [a.x+(b.x-a.x)*i/12+vx*d,a.y+(b.y-a.y)*i/12+vy*d].join(',');
    });
    return `<polyline points="${parts.join(' ')}"/>`;
  }
  return offsets(order).map((d, i) => {
    const dx = d*vx*.13, dy = d*vy*.13;
    const cross = imported && stereo === 3 ? -1 : 1;
    const dash = order === 4 && i ? `stroke-dasharray="${scale*.09} ${scale*.09}"` : '';
    return `<path ${dash} d="${path(shift(a,dx,dy),shift(b,cross*dx,cross*dy))}"/>`;
  }).join('');
}

export function drawFlat(frame, structure, { compact = false, labels = false } = {}) {
  const { scale, atoms, bonds } = frame;
  const omit = new Set();
  if (compact) for (const {start,end} of bonds) {
    if (start.element === 'C' && end.element === 'H') omit.add(end.id);
    if (end.element === 'C' && start.element === 'H') omit.add(start.id);
  }
  const size = Math.max(6, Math.min(scale * (compact ? .43 : .32), compact ? 34 : 22));
  const lines = bonds.filter(b => !omit.has(b.a) && !omit.has(b.b)).map(b =>
    drawBond(b,scale,structure.dimension === 2)).join('');
  const names = atoms.map(a => {
    if (omit.has(a.id) || (compact && a.element === 'C' && !a.charge && !a.isotope)) return '';
    const name = labels ? atomName(a) : a.element;
    const extra = a.charge ? (Math.abs(a.charge) === 1 ? '' : Math.abs(a.charge)) + (a.charge > 0 ? '+' : '−') : '';
    const element = { O:'#b22d32', N:'#1a4aba', Cl:'#167450', Br:'#8f3523', H:'#55677a' }[a.element] || ink;
    return `<text x="${r(a.x)}" y="${r(a.y+size*.35)}" fill="${element}" stroke="var(--canvas,#fff)" stroke-width="${size*.43}" paint-order="stroke">${a.isotope ? `<tspan dy="${-size*.42}" font-size="70%">${a.isotope}</tspan><tspan dy="${size*.42}">${esc(name)}</tspan>` : esc(name)}${extra ? `<tspan dy="${-size*.45}" font-size="70%">${extra}</tspan>` : ''}</text>`;
  }).join('');
  return `<g color="${ink}" stroke="currentColor" stroke-linecap="round" stroke-width="${r(Math.max(1.2,scale*(compact ? .047 : .028)))}" fill="none">${lines}</g>
    <g text-anchor="middle" font-family="Arial,sans-serif" font-size="${size}" font-weight="600">${names}</g>`;
}

export function diagram(structure, caption, compact = true) {
  if (!structure?.layout) return '';
  if (structure.atoms.filter(a=>a.element!=='H').length<2) compact=false;
  const view = { mode:'2d', rotation:[0,0,0,1], zoom: compact ? 1.13 : 1 };
  const frame = frameFor(structure,view,360,240);
  return `<svg class="diagram" viewBox="0 0 360 240" role="img" aria-label="${esc(caption)}">${drawFlat(frame,structure,{compact})}</svg>`;
}
