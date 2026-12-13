import {
  Color, CylinderGeometry, DirectionalLight, HemisphereLight, InstancedMesh, MeshStandardMaterial,
  Object3D, OrthographicCamera, Scene, SphereGeometry, Vector3, WebGLRenderer,
} from 'three';

// Instancing bounds draw calls independently of atom count. No animation loop.
export function createRenderer(canvas, structure, onFailure) {
  const context = canvas.getContext('webgl2', {alpha:true, antialias:true});
  if (!context) throw new Error('WebGL is unavailable.');
  const renderer = new WebGLRenderer({canvas,context,antialias:true,alpha:true});
  const scene = new Scene(), camera = new OrthographicCamera();
  camera.position.z = 100000;
  camera.near = 1;
  camera.far = 200000;
  const material = new MeshStandardMaterial({ roughness:.48, metalness:.07 });
  const spheres = new InstancedMesh(new SphereGeometry(1,36,26),material,structure.atoms.length);
  const rods = new InstancedMesh(new CylinderGeometry(1,1,1,20),material,Math.max(1,structure.bonds.length*6));
  const key = new DirectionalLight('#fffdf8', 2.25);
  key.position.set(-4,6,5);
  const rim = new DirectionalLight('#e6f1ff',1.65);
  rim.position.set(3,3,-4);
  scene.add(spheres,rods,new HemisphereLight('#ffffff','#b3c6d8',1.8),key,rim);
  const up = new Vector3(0,1,0);
  const dummy = new Object3D();
  const stamp = (mesh,i,color) => {
    dummy.updateMatrix();
    mesh.setMatrixAt(i,dummy.matrix);
    mesh.setColorAt(i,new Color(color));
  };
  function render({width,height,atoms,bonds,scale}) {
    if (context.isContextLost()) throw new Error('Lost context');
    renderer.setPixelRatio(Math.min(2,devicePixelRatio || 1));
    renderer.setSize(width,height,false);
    Object.assign(camera,{left:0,right:width,top:height,bottom:0});
    camera.updateProjectionMatrix();
    dummy.quaternion.identity();
    for (const [i,a] of atoms.entries()) {
      dummy.position.set(a.x,height-a.y,a.z);
      dummy.scale.setScalar(a.r);
      stamp(spheres,i,a.color);
    }
    let count = 0;
    for (const {start:a,end:b,order} of bonds) {
      const direction = new Vector3(b.x-a.x,a.y-b.y,b.z-a.z);
      const w = scale*(order===1 ? .112 : .059);
      dummy.scale.set(w,direction.length()/2+.2,w);
      const side = new Vector3(-direction.y,direction.x,0).normalize();
      dummy.quaternion.setFromUnitVectors(up,direction.clone().normalize());
      const offsets = order===1 ? [0] : order===3 ? [-.135,0,.135] : [-.09,.09];
      for (const d of offsets) for (const atom of [a,b]) {
        dummy.position.set(a.x,height-a.y,a.z).addScaledVector(direction,atom===a ? .25 : .75).addScaledVector(side,d*scale);
        stamp(rods,count++,atom.color);
      }
    }
    rods.count = count;
    for (const mesh of [spheres,rods]) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.frustumCulled = false;
    }
    renderer.render(scene,camera);
  }
  const lost = event => { event.preventDefault(); onFailure(); };
  canvas.addEventListener('webglcontextlost',lost);
  return {
    render, dispose() {
      canvas.removeEventListener('webglcontextlost',lost);
      for (const mesh of [spheres,rods]) { mesh.dispose(); mesh.geometry.dispose(); }
      material.dispose();
      renderer.dispose();
      if (!context.isContextLost()) renderer.forceContextLoss();
    }
  };
}
