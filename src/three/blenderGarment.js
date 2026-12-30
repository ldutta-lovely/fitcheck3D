import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { makeFabricMaterial } from './garmentGeometry';

const loader = new GLTFLoader();
let garmentPromise = null;

export function loadBlenderTshirt() {
  if (!garmentPromise) {
    garmentPromise = loader.loadAsync(
      '/models/garments/female-tshirt-v1.glb'
    ).catch((error) => {
      garmentPromise = null;
      throw error;
    });
  }

  return garmentPromise;
}

export function attachBlenderTshirt(root, gltf, item) {
  const garment = gltf.scene.clone(true);

  garment.name = 'FitCheck_Independent_Tshirt';

  garment.traverse((mesh) => {
    if (!mesh.isMesh) return;

    mesh.geometry = mesh.geometry.clone();

    mesh.material = makeFabricMaterial(
      item,
      item.customImage ? 1 : 2.1,
      item.customImage ? 1 : 1.7,
      true
    );

    mesh.userData.fitCheckIndependentGarment = true;
    mesh.visible = false;
  });

  root.add(garment);
  root.updateMatrixWorld(true);

  return garment;
}

let trousersPromise = null;

export function loadBlenderTrousers() {
  if (!trousersPromise) {
    trousersPromise = loader.loadAsync(
      '/models/garments/female-trousers-v1.glb'
    ).catch((error) => {
      trousersPromise = null;
      throw error;
    });
  }

  return trousersPromise;
}

export function attachBlenderTrousers(root, gltf, item) {
  const garment = attachBlenderTshirt(root, gltf, item);

  garment.name = 'FitCheck_Independent_Trousers';

  return garment;
}
