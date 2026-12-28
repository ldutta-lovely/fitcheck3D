import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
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
    renderer.toneMappingExposure = 1.04;
    container.appendChild(renderer.domElement);

    // Subtle studio environment reflection map for natural skin & fabric sheen
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envRT = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envRT.texture;
    scene.environmentIntensity = 0.28;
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
    controls.maxDistance = 6.2;
    controls.minPolarAngle = 0.35;
    controls.maxPolarAngle = Math.PI * 0.495;
    controls.enablePan = false;

    // Soft editorial three-point studio lighting
    const hemi = new THREE.HemisphereLight('#fffdf9', '#d2c8ba', 1.15);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight('#fff8ee', 1.65);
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

    const rimLight = new THREE.DirectionalLight('#e3edf8', 0.82);
    rimLight.position.set(-2.6, 2.4, -2.5);
    scene.add(rimLight);

    const fillLight = new THREE.DirectionalLight('#faeadd', 0.48);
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

    // Gentle floating target camera coords
    const targetCamPos = new THREE.Vector3(0, 1.15, 3.35);
    const shouldLerpCam = { current: false };

    controls.addEventListener('start', () => {
      shouldLerpCam.current = false;
    });

    sceneStateRef.current = {
      scene,
      camera,
      controls,
      avatarRoot,
      ghostRoot,
      ruler,
      targetCamPos,
      shouldLerpCam,
    };

    const resizeObserver = new ResizeObserver(() => {
      if (!container) return;
      const w = container.clientWidth;
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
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

      if (shouldLerpCam.current) {
        camera.position.lerp(targetCamPos, 0.08);
        if (camera.position.distanceTo(targetCamPos) < 0.02) {
          shouldLerpCam.current = false;
        }
      }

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

    const { avatarRoot, ghostRoot, ruler, controls } = state;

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
      const matchedMorphs = applyMorphTargets(cloned, metrics);
      applySkinToneToGlb(cloned, skinTone, false);
      const wrapper = normalizeGlbAvatar(cloned, metrics.heightCm);
      avatarRoot.add(wrapper);
      avatarRoot.add(buildGlbModestyLayer(wrapper, metrics));

      if (!showBaseBody) {
        if (activeOutfitMode === 'dress' && dressItem) {
          avatarRoot.add(buildShellGarmentFromModel(wrapper, dressItem, metrics, fitPref));
        } else {
          if (bottomItem) {
            avatarRoot.add(buildShellGarmentFromModel(wrapper, bottomItem, metrics, fitPref));
          }
          if (topItem) {
            avatarRoot.add(buildShellGarmentFromModel(wrapper, topItem, metrics, fitPref));
          }
        }
      }

      onAvatarInfoChange?.({
        mode: 'glb',
        name: customGlb?.name || `${metrics.gender}.glb`,
        morphs: matchedMorphs,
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
        applySkinToneToGlb(gClone, skinTone, true);
        const ghostWrap = normalizeGlbAvatar(gClone, storeMetrics.heightCm);
        ghostWrap.position.x = -0.34;
        ghostRoot.add(ghostWrap);
      } else {
        const ghost = buildHumanGroup(storeMetrics, skinTone, { isGhost: true });
        ghost.position.x = -0.34;
        ghostRoot.add(ghost);
      }
    }

    // Smoothly keep vertical camera framing matched to user height
    const H = metrics.heightCm / 100;
    controls.target.y = H * 0.52;
  }, [metrics, skinTone, activeOutfitMode, topItem, bottomItem, dressItem, fitPref, compareMode, showFitMap, showBaseBody, customGlb, defaultGltf, onAvatarInfoChange]);

  // Camera preset transitions
  useEffect(() => {
    const state = sceneStateRef.current;
    if (!state) return;
    const H = metrics.heightCm / 100;
    const dist = compareMode ? 3.85 : Math.max(2.9, H * 1.98);
    const camY = H * 0.62;

    if (cameraPreset === 'front') {
      state.targetCamPos.set(0, camY, dist);
    } else if (cameraPreset === 'side') {
      state.targetCamPos.set(dist, camY, 0.15);
    } else if (cameraPreset === 'back') {
      state.targetCamPos.set(0, camY, -dist);
    } else if (cameraPreset === 'detail') {
      state.targetCamPos.set(0.35, H * 0.72, dist * 0.56);
    }
    state.shouldLerpCam.current = true;
  }, [cameraPreset, compareMode, metrics.heightCm]);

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
