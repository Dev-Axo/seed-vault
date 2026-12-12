// Scanned models and textures (CC0, Poly Haven), shrunk for the web. See DESIGN.md for the list.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const MODELS = ['rock_07', 'moon_rock_01', 'moon_rock_03', 'steel_frame_shelves_01', 'cardboard_box_01', 'plastic_crate_02', 'mounted_fluorescent_lights'];
const TEX = { snowN: 'snow_02_nor', snowD: 'snow_02_diff', concD: 'concrete_wall_006_diff', concN: 'concrete_wall_006_nor', rockD: 'rock_face_03_diff', rockN: 'rock_face_03_nor' };

// every mesh of a model, with its node transform baked into the geometry
function parts(scene) {
  scene.updateMatrixWorld(true); const out = [];
  scene.traverse((o) => { if (o.isMesh) { const g = o.geometry.clone(); g.applyMatrix4(o.matrixWorld); out.push({ geometry: g, material: o.material }); } });
  return out;
}

export async function loadAssets(onProgress) {
  const gl = new GLTFLoader(), tl = new THREE.TextureLoader();
  const total = MODELS.length + Object.keys(TEX).length; let done = 0;
  const tick = () => { done++; if (onProgress) onProgress(done / total); };
  const models = {}, tex = {};
  await Promise.all([
    ...MODELS.map((n) => gl.loadAsync(`assets/m/${n}.glb`).then((g) => { models[n] = parts(g.scene); tick(); })),
    ...Object.entries(TEX).map(([k, f]) => tl.loadAsync(`assets/tex/${f}.webp`).then((t) => {
      t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; if (k.endsWith('D')) t.colorSpace = THREE.SRGBColorSpace; tex[k] = t; tick();
    })),
  ]);
  // the dusk sky: a photographed panorama, upper part only
  await Promise.all([['sky', 'sky'], ['skyEnv', 'sky_env']].map(([k, f]) => tl.loadAsync(`assets/tex/${f}.webp`).then((t) => {
    t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; if (k === 'skyEnv') t.mapping = THREE.EquirectangularReflectionMapping; tex[k] = t;
  })));
  return { models, tex };
}
