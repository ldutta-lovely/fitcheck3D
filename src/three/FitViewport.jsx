import { refineIndependentFabric } from './independentFabricFit';
import {
  loadBlenderTshirt,
  attachBlenderTshirt,
  loadBlenderTrousers,
  attachBlenderTrousers,
} from './blenderGarment';

import {
  buildNativeModestyGarments,
} from './nativeGarmentGeometry';

import { useEffect, useRef, useState } from 'react';
import { collectV3Avatar } from './garmentBinding';
import { applyBodyVisibility } from './bodyVisibility';
import { buildV3Outfit } from './v3Outfit';
import { measureAvatarCircumferences } from './bodyCircumference';
import { applyRuntimeCalibration } from './runtimeCalibration';
import * as THREE from 'three';
import { calculateCameraFrame } from './cameraFraming';
import { Spinner } from '../components/resilience/Loading';
import { useGlb } from '../components/resilience/useGlb';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { buildHumanGroup, evaluateTorsoPoint, getTorsoSection } from './humanGeometry';
import { buildBottomGroup, buildDressGroup, buildTopGroup } from './garmentGeometry';
import {
  applyMorphTargets,
  applySkinToneToGlb,
  buildGlbModestyLayer,
  buildShellGarmentFromModel,
  cloneGlbScene,
  normalizeGlbAvatar,
} from './glbAvatar';
import { computeBodyMetrics, recommendSize } from '../utils/bodyMath';
import { STORE_MODELS } from '../types/schema';

function fitBarColor(info) {
  if (!info) return '#4a6b5b';
  if (info.label === 'Snug') return '#c45531';
  if (info.label === 'Roomy') return '#b87635';
  return '#4a6b5b';
}

function buildFitOverlayGroup(metrics, activeOutfitMode, topItem, bottomItem, dressItem, fitPref) {
  const group = new THREE.Group();
  const H = metrics.heightCm / 100;
  const isF = metrics.gender === 'female';

  const topRec =
    activeOutfitMode === 'dress' && dressItem
      ? recommendSize(metrics, 'dress', fitPref, dressItem.style)
      : topItem
      ? recommendSize(metrics, 'top', fitPref, topItem.style)
      : null;
  const bottomRec =
    activeOutfitMode === 'dress'
      ? topRec
      : bottomItem
      ? recommendSize(metrics, 'bottom', fitPref, bottomItem.style)
      : null;

  const zones = [
    { t: isF ? 0.728 : 0.742, info: topRec?.bars?.chest, extra: 0.036 },
    { t: isF ? 0.630 : 0.642, info: (activeOutfitMode === 'dress' ? topRec : bottomRec)?.bars?.waist || topRec?.bars?.waist, extra: 0.038 },
    { t: isF ? 0.508 : 0.512, info: (activeOutfitMode === 'dress' ? topRec : bottomRec)?.bars?.hip || topRec?.bars?.hip, extra: 0.04 },
  ];

  for (const zone of zones) {
    if (!zone.info) continue;
    const sec = getTorsoSection(zone.t, metrics);
    const pts = [];
    for (let j = 0; j < 48; j++) {
      const theta = (j / 48) * Math.PI * 2;
      const p = evaluateTorsoPoint(sec, theta, metrics, zone.extra, zone.extra);
      p.y = zone.t * H;
      pts.push(p);
    }
    const curve = new THREE.CatmullRomCurve3(pts, true);
    const ringMat = new THREE.MeshBasicMaterial({
      color: fitBarColor(zone.info),
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(new THREE.TubeGeometry(curve, 48, 0.0045, 6, true), ringMat);
    group.add(ring);
  }
  return group;
}

function createHeightRulerGroup() {
  const group = new THREE.Group();
  const poleMat = new THREE.MeshStandardMaterial({ color: '#c8bfb0', roughness: 0.7 });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 2.02, 10), poleMat);
  pole.position.set(-0.62, 1.01, -0.22);
  group.add(pole);

  // Build crisp canvas texture for height ruler ticks (4'0" to 6'6")
  const canvas = document.createElement('canvas');
  canvas.width = 192;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  for (let inches = 48; inches <= 78; inches += 2) {
    const meters = inches * 0.0254;
    const y = canvas.height - (meters / 2.05) * canvas.height;
    const isFoot = inches % 12 === 0;
    const isHalf = inches % 6 === 0;

    ctx.strokeStyle = isFoot ? 'rgba(26,25,23,0.75)' : isHalf ? 'rgba(26,25,23,0.45)' : 'rgba(26,25,23,0.22)';
    ctx.lineWidth = isFoot ? 4 : 2;
    ctx.beginPath();
    ctx.moveTo(canvas.width - (isFoot ? 42 : isHalf ? 26 : 14), y);
    ctx.lineTo(canvas.width, y);
    ctx.stroke();

    if (isFoot || isHalf) {
      const ft = Math.floor(inches / 12);
      const inc = inches % 12;
      ctx.fillStyle = isFoot ? '#1a1917' : '#6e6961';
      ctx.font = isFoot ? 'bold 34px sans-serif' : '500 24px sans-serif';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${ft}'${inc}"`, canvas.width - 50, y);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const labelPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(0.32, 2.05),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide })
  );
  labelPlane.position.set(-0.79, 1.025, -0.22);
  group.add(labelPlane);

  return group;
}

function disposeObject(obj) {
  obj.traverse((child) => {
    if (child.isMesh) {
      if (child.geometry) child.geometry.dispose();
      if (child.material) {
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        mats.forEach((m) => {
          // Keep cached procedural textures alive; only dispose material shell
          if (m && m.dispose) m.dispose();
        });
      }
    }
  });
}

export default function FitViewport({
  metrics,
  skinTone,
  activeOutfitMode,
  topItem,
  bottomItem,
  dressItem,
  fitPref,
  cameraPreset,
  cameraRevision = 0,
  compareMode,
  autoRotate,
  showFitMap = false,
  showBaseBody = false,
  customGlb = null, // { gltf, name } uploaded by user
  onAvatarInfoChange = null,
}) {
  const containerRef = useRef(null);
  const sceneStateRef = useRef(null);
  const [contextLost, setContextLost] = useState(false);
  const [webglError, setWebglError] = useState('');
  const {
    status: avatarStatus,
    gltf: defaultGltf,
    percent: avatarPercent,
    retry: retryAvatar,
  } = useGlb(customGlb?.gltf ? null : metrics.gender);

  const [blenderTshirt, setBlenderTshirt] = useState(null);
  const [blenderTrousers, setBlenderTrousers] = useState(null);

  const blenderPreview =
    new URLSearchParams(window.location.search)
      .get('blender') === '1';

  useEffect(() => {
    if (!blenderPreview || metrics.gender !== 'female') return;

    let active = true;

    loadBlenderTrousers()
      .then((gltf) => {
        if (active) setBlenderTrousers(gltf);
      })
      .catch((error) => {
        console.warn('[FitCheck] Blender trousers unavailable', error);
      });

    loadBlenderTshirt()
      .then((gltf) => {
        if (active) setBlenderTshirt(gltf);
      })
      .catch((error) => {
        console.warn('[FitCheck] Blender garment unavailable', error);
      });

    return () => {
      active = false;
    };
  }, [blenderPreview, metrics.gender]);

  // Initialize Three.js Studio Scene once
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let renderer;
    let isFallbackContext = false;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    } catch {
      try {
        renderer = new THREE.WebGLRenderer({
          antialias: false,
          alpha: false,
          powerPreference: 'default',
          failIfMajorPerformanceCaveat: false,
        });
        isFallbackContext = true;
      } catch (err) {
        setWebglError(err?.message || 'Error creating WebGL context.');
        return;
      }
    }

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#efeae1');
    scene.fog = new THREE.Fog('#efeae1', 5.2, 11.5);

    const camera = new THREE.PerspectiveCamera(
      34,
      container.clientWidth / Math.max(1, container.clientHeight),
      0.1,
      40
    );
    camera.position.set(0, 1.15, 3.35);

    renderer.setPixelRatio(isFallbackContext ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.shadowMap.enabled = !isFallbackContext;
    if (!isFallbackContext) {
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    }
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.95;
    container.appendChild(renderer.domElement);

    // Subtle studio environment reflection map for natural skin & fabric sheen
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envRT = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envRT.texture;
    scene.environmentIntensity = 0.34;
    roomEnv.dispose();

    const handleContextLost = (e) => {
      e.preventDefault();
      setContextLost(true);
    };
    const handleContextRestored = () => {
      setContextLost(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.target.set(0, 0.88, 0);
    controls.minDistance = 1.65;
    controls.maxDistance = 20;
    controls.minPolarAngle = 0.35;
    controls.maxPolarAngle = Math.PI * 0.5;
    controls.enablePan = false;

    // Soft editorial three-point studio lighting
    const hemi = new THREE.HemisphereLight('#fffdf9', '#d5cfc8', 0.80);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight('#fff8f2', 1.30);
    keyLight.position.set(2.4, 3.9, 3.1);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.width = 2048;
    keyLight.shadow.mapSize.height = 2048;
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 10;
    const d = 1.65;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = 2.4;
    keyLight.shadow.camera.bottom = -0.3;
    keyLight.shadow.bias = -0.0005;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#eaf2ff', 0.55);
    rimLight.position.set(-2.6, 2.4, -2.5);
    scene.add(rimLight);

    const fillLight = new THREE.DirectionalLight('#f4f7ff', 0.78);
    fillLight.position.set(-2.2, 1.3, 2.4);
    scene.add(fillLight);

    // Seamless cyclorama floor + circular studio podium
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(18, 18),
      new THREE.MeshStandardMaterial({ color: '#ebe4d9', roughness: 0.96 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    const podium = new THREE.Mesh(
      new THREE.CylinderGeometry(0.95, 1.02, 0.045, 64),
      new THREE.MeshStandardMaterial({ color: '#f8f5ef', roughness: 0.82 })
    );
    podium.position.y = -0.0225;
    podium.receiveShadow = true;
    scene.add(podium);

    const ringLine = new THREE.Mesh(
      new THREE.RingGeometry(0.84, 0.855, 64),
      new THREE.MeshBasicMaterial({ color: '#d4cab9', side: THREE.DoubleSide })
    );
    ringLine.rotation.x = -Math.PI / 2;
    ringLine.position.y = 0.001;
    scene.add(ringLine);

    // Studio height ruler pole
    const ruler = createHeightRulerGroup();
    scene.add(ruler);

    // Dynamic avatar container
    const avatarRoot = new THREE.Group();
    scene.add(avatarRoot);

    const ghostRoot = new THREE.Group();
    scene.add(ghostRoot);

    // Bounds-based camera framing.
    const frameAvatar = (preset = 'front') => {
      avatarRoot.updateWorldMatrix(true, true);
      ghostRoot.updateWorldMatrix(true, true);

      const bounds = new THREE.Box3();

      for (const root of [avatarRoot, ghostRoot]) {
        root.traverseVisible((mesh) => {
          if (!mesh.isMesh || !mesh.geometry) return;

          mesh.geometry.computeBoundingBox();

          const localBounds = mesh.geometry.boundingBox;

          if (localBounds && !localBounds.isEmpty()) {
            bounds.union(
              localBounds.clone().applyMatrix4(mesh.matrixWorld)
            );
          }
        });
      }

      if (bounds.isEmpty()) return;

      const frame = calculateCameraFrame({
        bounds,
        aspect: camera.aspect,
        fov: camera.fov,
        preset,
      });

      controls.maxDistance = Math.max(
        20,
        frame.distance * 2
      );

      camera.far = Math.max(
        40,
        frame.distance * 4
      );

      camera.updateProjectionMatrix();

      controls.target.copy(frame.target);
      camera.position.copy(frame.position);

      // Clear residual damping before applying the preset.
      const damping = controls.enableDamping;
      const rotating = controls.autoRotate;

      controls.enableDamping = false;
      controls.autoRotate = false;
      controls.update();

      controls.target.copy(frame.target);
      camera.position.copy(frame.position);
      controls.update();

      controls.enableDamping = damping;
      controls.autoRotate = rotating;

      console.debug('[FitCheck] Camera frame', {
        preset,
        distance: frame.distance,
        aspect: camera.aspect,
        target: frame.target.toArray(),
        position: camera.position.toArray(),
      });
    };

    sceneStateRef.current = {
      scene,
      camera,
      controls,
      avatarRoot,
      ghostRoot,
      ruler,
      frameAvatar,
      activePreset: 'front',
    };

    const resizeObserver = new ResizeObserver(() => {
      if (!container) return;
      const w = container.clientWidth;
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);

      if (w > 0 && h > 0) {
        frameAvatar(
          sceneStateRef.current?.activePreset || 'front'
        );
      }
    });
    resizeObserver.observe(container);

    const clock = new THREE.Clock();
    let rafId = 0;

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const t = clock.getElapsedTime();

      // Subtle living breath
      const breath = 1 + Math.sin(t * 1.9) * 0.004;
      avatarRoot.scale.set(1, breath, 1);

      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);
      disposeObject(scene);
      envRT.dispose();
      pmremGenerator.dispose();
      controls.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      if (container.contains(renderer.domElement)) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  // Rebuild parametric avatar + clothing whenever parameters change
  useEffect(() => {
    const state = sceneStateRef.current;
    if (!state) return;

    const { avatarRoot, ghostRoot, ruler } = state;

    // Clear old avatar
    while (avatarRoot.children.length > 0) {
      const child = avatarRoot.children[0];
      avatarRoot.remove(child);
      disposeObject(child);
    }

    // Choose active GLB source: user-uploaded > public/models/{gender}.glb > procedural fallback
    const activeGltf =
      customGlb?.gltf || defaultGltf;

    if (activeGltf) {
      const cloned = cloneGlbScene(activeGltf);

      let independentTshirt = null;
      let independentTrousers = null;

      console.info('[Blender] Activation status', {
        preview: blenderPreview,
        assetLoaded: Boolean(blenderTshirt),
        customAvatar: Boolean(customGlb?.gltf),
        gender: metrics.gender,
        outfitMode: activeOutfitMode,
        showBaseBody,
        topStyle: topItem?.style,
        bottomSelected: Boolean(bottomItem),
        nativeAvatar: Boolean(collectV3Avatar(cloned)),
      });

      if (
        blenderPreview &&
        blenderTshirt &&
        !customGlb?.gltf &&
        metrics.gender === 'female' &&
        activeOutfitMode !== 'dress' &&
        !showBaseBody &&
        ['tshirt', 'oversized_tee'].includes(topItem?.style) &&
        bottomItem &&
        collectV3Avatar(cloned)
      ) {
        independentTshirt = attachBlenderTshirt(
          cloned,
          blenderTshirt,
          topItem
        );
      }

      if (
        blenderPreview &&
        blenderTrousers &&
        !customGlb?.gltf &&
        metrics.gender === 'female' &&
        activeOutfitMode !== 'dress' &&
        !showBaseBody &&
        topItem &&
        bottomItem?.style === 'trousers' &&
        collectV3Avatar(cloned)
      ) {
        independentTrousers = attachBlenderTrousers(
          cloned,
          blenderTrousers,
          bottomItem
        );
      }

      const matchedMorphs = applyMorphTargets(cloned, metrics);
      const fittedAvatar = collectV3Avatar(cloned);

      if (fittedAvatar) {
        const visibility = applyBodyVisibility(
          fittedAvatar.body,
          true
        );

        fittedAvatar.garment.visible = true;

        console.info('[FitCheck] V3 fitted avatar', {
          gender: fittedAvatar.gender,
          bodyBaked:
            fittedAvatar.body.userData.fitCheckVolumeBaked,
          garmentBaked:
            fittedAvatar.garment.userData.fitCheckVolumeBaked,
          visibility,
        });
      }

      // Temporary Day 6 runtime diagnostics.
      console.group('[FitCheck] Active avatar');

      console.log(
        'Source:',
        customGlb?.gltf ? 'CUSTOM GLB' : 'DEFAULT GLB'
      );

      console.log('Gender:', metrics.gender);
      console.log('Weight:', metrics.weightKg);
      console.log('Height:', metrics.heightCm);
      console.log('BMI:', metrics.bmi);
      console.log('Matched morphs:', matchedMorphs);

      cloned.traverse((obj) => {
        if (!obj.isMesh) return;

        console.log({
          meshName: obj.name,
          geometryName: obj.geometry?.name,
          vertexCount: obj.geometry?.attributes?.position?.count,
          nativeVolumeApplied:
            obj.userData.fitCheckVolumeBaked === true,
          remainingMorphs:
            obj.morphTargetDictionary,
        });
      });

      console.groupEnd();

      applySkinToneToGlb(cloned, skinTone, false);
      const wrapper = normalizeGlbAvatar(cloned, metrics.heightCm);

      let calibration = null;
      let measurementReport = null;

      if (fittedAvatar && !customGlb?.gltf) {
        try {
          calibration = applyRuntimeCalibration(
            wrapper,
            fittedAvatar,
            metrics
          );
        } catch (error) {
          console.warn(
            '[FitCheck] Runtime calibration failed',
            error
          );
        }

        const report = measureAvatarCircumferences(
          wrapper,
          fittedAvatar.body
        );

        measurementReport = {
          status: calibration?.status || 'unavailable',
          measurements: report?.measurements || null,
          targets: {
            chest: metrics.measurementsCm.chest,
            waist: metrics.measurementsCm.waist,
            hip: metrics.measurementsCm.hip,
          },
        };

        console.groupCollapsed(
          '[FitCheck] Geometric circumference audit'
        );

        console.log('Body configuration', {
          gender: metrics.gender,
          heightCm: metrics.heightCm,
          weightKg: metrics.weightKg,
          shape: metrics.shape,
          bmi: metrics.bmi,
        });

        console.log('Estimated body metrics', metrics);
        console.log('Geometric report', report);

        console.log('V8 calibration', calibration
          ? {
              status: calibration.status,
              iterations: calibration.iterations,
              durationMs: calibration.durationMs,
              initialError: calibration.initialError,
              finalError: calibration.finalError,
              displacementCm: calibration.totalDisplacementCm,
              reason: calibration.reason,
            }
          : null
        );

        if (report) {
          console.table(report.measurements);
        }

        console.groupEnd();
      }

      if (!fittedAvatar) {
        // Construct legacy clothing while the wrapper is
        // detached to avoid inherited comparison transforms.
        const nativeModesty =
          buildNativeModestyGarments(wrapper, metrics);

        if (nativeModesty) {
          wrapper.add(nativeModesty);
        } else {
          avatarRoot.add(
            buildGlbModestyLayer(wrapper, metrics)
          );
        }

        if (!showBaseBody) {
          if (activeOutfitMode === 'dress' && dressItem) {
            avatarRoot.add(
              buildShellGarmentFromModel(
                wrapper, dressItem, metrics, fitPref
              )
            );
          } else {
            if (bottomItem) {
              avatarRoot.add(
                buildShellGarmentFromModel(
                  wrapper, bottomItem, metrics, fitPref
                )
              );
            }

            if (topItem) {
              avatarRoot.add(
                buildShellGarmentFromModel(wrapper, topItem, metrics, fitPref, { bottomItem })
              );
            }
          }
        }
      }

      if (fittedAvatar) {
        const catalogOutfit = buildV3Outfit({
          avatar: fittedAvatar,
          wrapper,
          metrics,
          fitPref,
          selection: {
            activeOutfitMode,
            topItem,
            bottomItem,
            dressItem,
            showBaseBody,
          },
          buildShell: (model, item, bodyMetrics, preference, options) => {
            const independentGarment =
              item === topItem
                ? independentTshirt
                : item === bottomItem
                  ? independentTrousers
                  : null;

            if (independentGarment) {
              const result = new THREE.Group();

              independentGarment.updateWorldMatrix(true, true);

              independentGarment.traverse((mesh) => {
                if (!mesh.isMesh) return;

                const geometry = mesh.geometry.clone();
                geometry.applyMatrix4(mesh.matrixWorld);

                const garment = new THREE.Mesh(
                  geometry,
                  mesh.material.clone()
                );

                result.add(garment);
              });

              console.info(
                item === topItem
                  ? '[FitCheck] Blender T-shirt active'
                  : '[FitCheck] Blender trousers active'
              );

              return refineIndependentFabric(
                result,
                fittedAvatar.body,
                item,
                preference
              );
            }

            return buildShellGarmentFromModel(model, item, bodyMetrics, preference, options);
          },
        });

        // Shell coordinates are generated while the
        // normalized wrapper is detached.
        avatarRoot.add(catalogOutfit);
      }

      avatarRoot.add(wrapper);

      onAvatarInfoChange?.({
        mode: 'glb',
        name: customGlb?.name || `${metrics.gender}.glb`,
        morphs: matchedMorphs,
        measurementReport,
      });
    } else {
      // Build user's live parametric 3D human (automatic fallback when no GLB is present)
      const userHuman = buildHumanGroup(metrics, skinTone, { showModestyTop: showBaseBody });
      avatarRoot.add(userHuman);

      // Build active garments on top of user's exact body geometry (hidden in Base Form view)
      if (!showBaseBody) {
        if (activeOutfitMode === 'dress' && dressItem) {
          avatarRoot.add(buildDressGroup(dressItem, metrics, fitPref));
        } else {
          if (bottomItem) {
            avatarRoot.add(buildBottomGroup(bottomItem, metrics, fitPref));
          }
          if (topItem) {
            avatarRoot.add(buildTopGroup(topItem, metrics, fitPref));
          }
        }
      }

      onAvatarInfoChange?.({ mode: 'procedural', name: null, morphs: [] });
    }

    // Optional color-coded 3D fit measurement rings (chest / waist / hip)
    if (showFitMap) {
      avatarRoot.add(buildFitOverlayGroup(metrics, activeOutfitMode, topItem, bottomItem, dressItem, fitPref));
    }

    // Position offset when Compare Mode is on
    avatarRoot.position.x = compareMode ? 0.31 : 0;
    ruler.position.x = compareMode ? -0.32 : 0;

    // Rebuild ghost catalog model for comparison
    while (ghostRoot.children.length > 0) {
      const child = ghostRoot.children[0];
      ghostRoot.remove(child);
      disposeObject(child);
    }

    if (compareMode) {
      const sm = STORE_MODELS[metrics.gender];
      const storeMetrics = computeBodyMetrics({
        gender: metrics.gender,
        heightCm: sm.heightCm,
        weightKg: sm.weightKg,
        shape: sm.shape,
      });
      if (activeGltf) {
        const gClone = cloneGlbScene(activeGltf);
        applyMorphTargets(gClone, storeMetrics);

        const ghostFittedAvatar = collectV3Avatar(gClone);

        if (ghostFittedAvatar) {
          applyBodyVisibility(
            ghostFittedAvatar.body,
            true
          );

          ghostFittedAvatar.garment.visible = true;
        }

        applySkinToneToGlb(gClone, skinTone, true);
        const ghostWrap = normalizeGlbAvatar(gClone, storeMetrics.heightCm);

        if (ghostFittedAvatar && !customGlb?.gltf) {
          try {
            const ghostCalibration = applyRuntimeCalibration(
              ghostWrap,
              ghostFittedAvatar,
              storeMetrics
            );

            console.debug(
              '[FitCheck] Comparison calibration',
              ghostCalibration
            );
          } catch (error) {
            console.warn(
              '[FitCheck] Comparison calibration failed',
              error
            );
          }
        }

        ghostWrap.position.x = -0.34;
        ghostRoot.add(ghostWrap);
      } else {
        const ghost = buildHumanGroup(storeMetrics, skinTone, { isGhost: true });
        ghost.position.x = -0.34;
        ghostRoot.add(ghost);
      }
    }

    // Reframe after body or outfit geometry changes.
    state.frameAvatar(state.activePreset);
  }, [metrics, skinTone, activeOutfitMode, topItem, bottomItem, dressItem, fitPref, compareMode, showFitMap, showBaseBody, customGlb, defaultGltf, onAvatarInfoChange, blenderPreview, blenderTshirt, blenderTrousers]);

  // Apply camera presets without crossing the avatar.
  useEffect(() => {
    const state = sceneStateRef.current;
    if (!state) return;

    state.activePreset = cameraPreset;
    state.frameAvatar(cameraPreset);
  }, [cameraPreset, cameraRevision]);

  // Auto-rotate toggle
  useEffect(() => {
    const state = sceneStateRef.current;
    if (!state) return;
    state.controls.autoRotate = Boolean(autoRotate);
    state.controls.autoRotateSpeed = 1.8;
  }, [autoRotate]);

  return (
    <div className="absolute inset-0">
      <div
        ref={containerRef}
        className="h-full w-full cursor-grab active:cursor-grabbing select-none"
        aria-label="Interactive 3D body try-on viewport"
      />
      {!contextLost && !webglError && avatarStatus === 'loading' && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-[#efeae1]/95">
          <Spinner
            label="Loading avatar"
            percent={avatarPercent}
          />
        </div>
      )}

      {!contextLost && !webglError && avatarStatus === 'error' && (
        <div className="pointer-events-none absolute inset-x-3 bottom-16 z-10 flex justify-center">
          <div
            role="alert"
            className="pointer-events-auto w-full max-w-sm rounded-2xl border border-[#dfd8cc] bg-[#fdfcfa] p-4 text-center shadow-lg"
          >
            <h2 className="text-sm font-semibold text-[#1a1917]">
              The avatar didn't load.
            </h2>

            <p className="mt-2 text-xs leading-relaxed text-[#6e6961]">
              Check your connection and try again.
              A basic avatar is available in the meantime.
            </p>

            <button
              type="button"
              onClick={retryAvatar}
              className="mt-3 min-h-11 cursor-pointer rounded-xl bg-[#1a1917] px-5 py-2 text-sm font-semibold text-white"
            >
              Try again
            </button>
          </div>
        </div>
      )}

      {(contextLost || webglError) && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#efeae1]/95 p-6 text-center">
          <div className="max-w-sm rounded-2xl border border-[#dfd8cc] bg-[#fdfcfa] p-5 shadow-sm">
            <p className="text-sm font-bold text-[#1a1917]">
              {webglError ? '3D Viewport Unavailable' : '3D Viewport Paused'}
            </p>
            <p className="mt-1.5 text-xs leading-relaxed text-[#6e6961]">
              {webglError
                ? 'Chrome could not create a WebGL 3D context. Open chrome://settings/system, turn on "Use graphics acceleration when available", and relaunch Chrome.'
                : 'WebGL graphics context was interrupted. Waiting for it to restore, or reload the page.'}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
