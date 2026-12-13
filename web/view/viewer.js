import { frameFor, turn } from './geometry.js';
import { drawFlat } from './drawing.js';
import { paint } from './paint.js';
import { atomName, esc } from '../ui/html.js';

function overlay(frame, view, selection, annotated) {
  const parts = [];
  if (selection.length > 1 && selection.length <= 3) {
    const poly = selection.map(id => frame.byId.get(id)).map(a=>a.x+','+a.y).join(' ');
    parts.push(`<polyline points="${poly}" fill="none" stroke="#fff" stroke-width="4"/><polyline points="${poly}" fill="none" stroke="#124fb7" stroke-width="2.5" stroke-dasharray="5 3"/>`);
  }
  for (const a of frame.atoms) {
    const n = selection.indexOf(a.id), x = a.x, y = a.y, r = Math.max(a.r+4,12);
    if (n !== -1) parts.push(`<circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="white" stroke-width="5"/>
      <circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="#1354be" stroke-width="2.8"/>`);
    if (annotated.has(a.id)) parts.push(`<circle cx="${x-r*.75}" cy="${y-r*.75}" r="5.5" stroke="white" stroke-width="2" fill="#b75a00"/>`);
    if (n !== -1 || (view.labels && !frame.flat)) {
      const text = (n !== -1 ? n+1+' · ' : '') + atomName(a);
      const w=text.length*7.6+12, px=Math.min(frame.width-w/2,Math.max(w/2,x)), py=y-r<24 ? y+r+14 : y-r-13;
      parts.push(`<g transform="translate(${px},${py})"><rect x="${-w/2}" y="-10" width="${w}" height="21" rx="5" fill="${n!==-1?'#154ea1':'#22384d'}"/><text fill="white" font-size="12" font-family="Arial,sans-serif" font-weight="bold" text-anchor="middle" y="4">${esc(text)}</text></g>`);
    }
  }
  return parts.join('');
}

/** The host owns dimensions. Camera and selection live in the editor, not inside the renderer. */
export function viewer(host, structure, view, { onPick, onChange, onWarning, enhanced = false }) {
  host.innerHTML = '<canvas hidden aria-hidden="true"></canvas><canvas hidden aria-hidden="true"></canvas><svg aria-hidden="true"></svg>';
  const [cpu, gpu, svg] = host.children;
  const abort = new AbortController();
  const listen = (name, fn, options={}) => host.addEventListener(name,fn,{...options,signal:abort.signal});
  let frame, gl, inert = false, canvasFailed = false, start, selected = [], marked = new Set(), pending = 0;
  function draw() {
    pending = 0;
    if (inert || (canvasFailed && !structure.layout)) return;
    const width=host.clientWidth, height=host.clientHeight;
    if (!width || !height) return;
    frame = frameFor(structure, view, width, height);
    const flat=frame.flat;
    cpu.hidden=flat||!!gl;
    gpu.hidden=flat||!gl;
    svg.setAttribute('viewBox',`0 0 ${width} ${height}`);
    let diagram = '';
    if (flat) diagram=drawFlat(frame,structure,{labels:view.labels});
    else if (gl) {
      try { gl.render(frame); } catch { return fallback(); }
    } else {
      try { paint(cpu,frame,view.style); }
      catch {
        canvasFailed=true;
        if (structure.layout) {
          view.mode='2d';
          onWarning('3D display is unavailable. The 2D view, notes and export are still available.',true);
          return draw();
        }
        frame=null;
        cpu.hidden=true;
        svg.innerHTML='';
        onWarning('The drawing is unavailable. Use the atom list, notes and export.',true);
        return;
      }
    }
    svg.innerHTML = diagram + overlay(frame, view, selected, marked);
  }
  const refresh = () => { if (!pending) pending=requestAnimationFrame(draw); };
  function fallback() {
    gl?.dispose(); gl=null;
    if (!inert && !canvasFailed) {
      onWarning('Using a software view. Coordinates and measurements are unchanged.');
      refresh();
    }
  }
  function change(patch) {
    if (canvasFailed && patch.mode==='3d') return;
    Object.assign(view,patch);
    onChange();
    refresh();
  }
  function zoom(factor) { change({ zoom:Math.min(6,Math.max(.32,view.zoom*factor)) }); }
  function rotate(pitch,yaw) {
    if (view.mode==='3d') change({rotation:turn(view.rotation,pitch,yaw)});
  }
  function pick(e) {
    if (!frame) return;
    const rect=host.getBoundingClientRect(), x=e.clientX-rect.left, y=e.clientY-rect.top;
    const candidates=frame.atoms.map(a=>({a,d:Math.hypot(x-a.x,y-a.y)}))
      .filter(({a,d})=>d<=Math.max(13,a.r+3))
      .sort((a,b)=> a.d<a.a.r && b.d<b.a.r ? b.a.z-a.a.z : a.d-b.d);
    if (candidates.length) onPick(candidates[0].a.id);
  }
  listen('pointerdown',e=>{
    if (!e.isPrimary || e.button!==0) return;
    host.setPointerCapture(e.pointerId);
    start={id:e.pointerId,x:e.clientX,y:e.clientY,rotation:view.rotation,drag:false};
  });
  listen('pointermove',e=>{
    if (!start || start.id!==e.pointerId) return;
    const dx=e.clientX-start.x, dy=e.clientY-start.y;
    if (!start.drag && Math.hypot(dx,dy)<5) return;
    start.drag=true;
    if (view.mode==='3d') change({rotation:turn(start.rotation,dy*.012,dx*.012)});
  });
  listen('pointerup',e=>{
    if (start?.id!==e.pointerId) return;
    if (!start.drag) pick(e);
    start=null;
  });
  listen('pointercancel',()=>{start=null;});
  listen('wheel',e=>{
    if (e.ctrlKey || (!enhanced && document.activeElement!==host)) return;
    e.preventDefault();
    zoom(e.deltaY<0?1.09:1/1.09);
  },{passive:false});
  listen('keydown',e=>{
    const actions={ArrowLeft:()=>rotate(0,-.2),ArrowRight:()=>rotate(0,.2),
      ArrowUp:()=>rotate(-.2,0),ArrowDown:()=>rotate(.2,0),'+':()=>zoom(1.15),'=':()=>zoom(1.15),'-':()=>zoom(1/1.15)};
    if (e.ctrlKey || e.metaKey || !Object.hasOwn(actions,e.key)) return;
    e.preventDefault(); actions[e.key]();
  });
  const resize = new ResizeObserver(refresh);
  resize.observe(host);
  draw();
  if (enhanced && !canvasFailed && structure.dimension===3 && structure.atoms.length<=500 &&
      !structure.bonds.some(b=>b.order===4)) {
    import('./gl.js').then(({createRenderer})=>{
      if (inert || canvasFailed) return;
      gl=createRenderer(gpu,structure,fallback);
      refresh();
    }).catch(fallback);
  }
  return {
    rotate, zoom, change,
    update(ids, annotations=[]) {
      selected=ids;
      marked=new Set(annotations.flatMap(a=>a.atomIds));
      refresh();
    },
    dispose() {
      inert=true;
      abort.abort();
      if (pending) cancelAnimationFrame(pending);
      resize.disconnect();
      gl?.dispose();
    },
  };
}
