// A projected view for the lightweight preview and for browsers without WebGL.
// The coordinates, hit targets, annotations and saved camera share one frame.
function shade(hex, mul, add = 0) {
  const rgb = hex.slice(1).match(/../g).map(x => Math.min(255, Math.round(parseInt(x,16)*mul+add)));
  return 'rgb(' + rgb.join(',') + ')';
}

function sphere(c,a) {
  const {x,y,r,color} = a;
  const surface = c.createRadialGradient(x-r*.34,y-r*.42,0,x,y,r);
  surface.addColorStop(0,shade(color,.82,64));
  surface.addColorStop(.31,shade(color,1,16));
  surface.addColorStop(.71,shade(color,.88));
  surface.addColorStop(.94,shade(color,.62));
  surface.addColorStop(1,shade(color,.66,12));
  c.fillStyle = surface;
  c.beginPath();
  c.arc(x,y,r,0,Math.PI*2);
  c.fill();
}

function rod(c, a, b, radius, offset, dashed) {
  const len = Math.hypot(a.x-b.x,a.y-b.y);
  if (len < .1) return;
  c.save();
  c.translate(a.x,a.y);
  c.rotate(Math.atan2(b.y-a.y,b.x-a.x));
  c.translate(0, offset);
  const g = c.createLinearGradient(0,-radius,0,radius);
  const color = a.color;
  const flip = b.x < a.x;
  g.addColorStop(flip ? 1 : 0,shade(color,.74));
  g.addColorStop(flip ? .66 : .34,shade(color,.85,53));
  g.addColorStop(flip ? .28 : .72,shade(color,.94));
  g.addColorStop(flip ? 0 : 1,shade(color,.57));
  c.strokeStyle=g;
  c.lineWidth=radius*2;
  if (dashed) c.setLineDash([radius*1.8,radius*1.3]);
  c.beginPath(); c.moveTo(0,0); c.lineTo(len+.4,0); c.stroke();
  c.restore();
}

export function paint(canvas,frame,style) {
  const {width,height,scale,atoms,bonds} = frame;
  const ratio = Math.min(2.5,Math.max(1,devicePixelRatio || 1));
  if (canvas.width !== Math.round(width*ratio) || canvas.height !== Math.round(height*ratio)) {
    canvas.width=Math.round(width*ratio);
    canvas.height=Math.round(height*ratio);
  }
  const c=canvas.getContext('2d');
  if (!c) throw new Error('Canvas is unavailable.');
  c.setTransform(ratio,0,0,ratio,0,0);
  c.clearRect(0,0,width,height);
  const draw = atoms.map(a=>({ z:a.z+a.r*.66, run:()=>sphere(c,a) }));
  for (const {start:a,end:b,order} of bonds) {
    const mid={x:(a.x+b.x)/2,y:(a.y+b.y)/2,z:(a.z+b.z)/2};
    const offsets = order===1 ? [0] : order===3 ? [-.135,0,.135] : [-.09,.09];
    const radius = scale*(order===1 ? .112 : .061);
    offsets.forEach((d,i)=>{
      const dash = order===4 && i===1;
      for (const atom of [a,b]) {
        draw.push({z:(atom.z+mid.z)/2,run:()=>rod(c,atom,mid,radius,(atom===a?d:-d)*scale,dash)});
      }
    });
  }
  draw.sort((a,b)=>a.z-b.z).forEach(x=>x.run());
}
