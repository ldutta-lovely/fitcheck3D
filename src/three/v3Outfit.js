import * as THREE from 'three';
import { applyBodyVisibility } from './bodyVisibility';

export function resolveV3OutfitItems({
  activeOutfitMode,
  topItem,
  bottomItem,
  dressItem,
  showBaseBody,
}) {
  if (showBaseBody) return [];

  if (activeOutfitMode === 'dress') {
    return dressItem ? [dressItem] : [];
  }

  // The native outfit is a single mesh.
  // Replace it only when both separates are available.
  return topItem && bottomItem
    ? [bottomItem, topItem]
    : [];
}

function disposeGarments(group) {
  const materials = new Set();

  group.traverse((mesh) => {
    if (!mesh.isMesh) return;

    mesh.geometry?.dispose();

    const list = Array.isArray(mesh.material)
      ? mesh.material
      : [mesh.material];

    list.forEach((material) => {
      if (material) materials.add(material);
    });
  });

  materials.forEach((material) => material.dispose());
}

export function buildV3Outfit({
  avatar,
  wrapper,
  metrics,
  fitPref,
  selection,
  buildShell,
}) {
  const group = new THREE.Group();
  group.name = 'v3-catalog-outfit';

  const items = resolveV3OutfitItems(selection);

  // Start with the known native outfit.
  avatar.garment.visible = true;
  applyBodyVisibility(avatar.body, true);

  if (!items.length) {
    return group;
  }

  // Restore full body topology before shell extraction.
  applyBodyVisibility(avatar.body, false);

  try {
    for (const item of items) {
      const garment = (item.slot === 'top'
        ? buildShell(wrapper, item, metrics, fitPref, {
            bottomItem: selection.bottomItem,
            bottomShell: group.children[0],
          })
        : buildShell(wrapper, item, metrics, fitPref));

      group.add(garment);

      let vertexCount = 0;

      garment.traverse((mesh) => {
        if (mesh.isMesh) {
          vertexCount +=
            mesh.geometry?.attributes?.position?.count || 0;
        }
      });

      if (vertexCount < 3) {
        throw new Error(
          `Empty catalog garment: ${item.id}`
        );
      }
    }

    // Hide native clothing only after replacement
    // geometry has been generated successfully.
    avatar.garment.visible = false;

    group.userData.fitCheckOutfitMode = 'catalog';
    group.userData.fitCheckItemIds =
      items.map((item) => item.id);

    return group;
  } catch (error) {
    disposeGarments(group);
    group.clear();

    applyBodyVisibility(avatar.body, true);
    avatar.garment.visible = true;

    group.userData.fitCheckOutfitMode = 'fallback';

    console.warn(
      '[FitCheck] Catalog outfit generation failed',
      error
    );

    return group;
  }
}
