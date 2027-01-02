import { useCallback, lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import {
  Box,
  Columns2,
  Link2,
  LayoutGrid,
  RotateCw,
  Ruler,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import TopBar from './components/TopBar';
import AccountModal from './components/AccountModal';
import ModalSurface from './components/ModalSurface';
import BodyPanel from './components/BodyPanel';
import OutfitPanel from './components/OutfitPanel';
import PhotoTryOn from './components/PhotoTryOn';
import FitViewport from './three/FitViewport';
import WebGLGate, { WebGLFallback } from './components/resilience/WebGLGate';
import AppErrorBoundary from './components/resilience/AppErrorBoundary';
import { Spinner, ViewLoadError, ViewSkeleton } from './components/resilience/Loading';
import { loadLocalGlbFile } from './three/glbAvatar';
import { CATALOG_ITEMS, DEFAULT_OUTFITS } from './data/catalog';
import { FIT_OPTIONS, SKIN_TONES, STORE_MODELS } from './types/schema';
import { cmToFeetInches, computeBodyMetrics, recommendItemSize } from './utils/bodyMath';
import { normalizeProfile, readStudioProfile } from './utils/accountStorage';
import { isCatalogItemId } from './utils/catalogId';
import { useCloudAccount } from './utils/useCloudAccount';
import {
  clearClickLog,
  loadClickLog,
  loadPartnerConfig,
  recordAffiliateClick,
  savePartnerConfig,
} from './utils/affiliate';

const CatalogView = lazy(() => import('./components/CatalogView'));
const PasteLinkView = lazy(() => import('./components/PasteLinkView'));
const PartnerModal = lazy(() => import('./components/PartnerModal'));

function PartnerFeedback({ onDismiss, failed = false }) {
  return (
    <ModalSurface
      label={failed ? 'Partner Console unavailable' : 'Loading Partner Console'}
      className="flex items-center justify-center p-4"
      onDismiss={onDismiss}
    >
      <div className="relative w-full max-w-sm rounded-2xl bg-[#fdfcfa] px-6 pt-12 pb-6 shadow-xl">
        <button
          type="button"
          aria-label={failed ? 'Close Partner Console' : 'Close loading dialog'}
          data-initial-focus
          onClick={onDismiss}
          className="absolute right-3 top-3 inline-flex h-11 w-11 items-center justify-center rounded-full"
        >
          <X aria-hidden="true" className="h-5 w-5" />
        </button>
        {failed
          ? <ViewLoadError heading="The Partner Console didn't load" />
          : <Spinner label="Loading Partner Console" />}
      </div>
    </ModalSurface>
  );
}

function getItemById(id, expectedGender = null, expectedSlot = null) {
  const found = CATALOG_ITEMS.find((i) => i.id === id) || null;
  if (!found) return null;
  if (expectedGender && found.gender !== expectedGender) return null;
  if (expectedSlot && found.slot !== expectedSlot) return null;
  return found;
}

function readInitialState() {
  const saved = readStudioProfile() || {};
  const fallbackGender = saved.gender === 'male' ? 'male' : 'female';
  const fallbackH =
    Number(saved.heightCm) >= 122 && Number(saved.heightCm) <= 198
      ? Number(saved.heightCm)
      : fallbackGender === 'female'
      ? 160
      : 173;
  const fallbackW =
    Number(saved.weightKg) >= 35 && Number(saved.weightKg) <= 150
      ? Number(saved.weightKg)
      : fallbackGender === 'female'
      ? 62
      : 74;
  const fallbackFit = FIT_OPTIONS.some((f) => f.id === saved.fitPref) ? saved.fitPref : 'regular';

  try {
    const p = new URLSearchParams(window.location.search);
    const hasQueryGender = p.get('g') === 'male' || p.get('g') === 'female';
    const g = hasQueryGender ? p.get('g') : fallbackGender;
    const h = Number(p.get('h'));
    const w = Number(p.get('w'));
    const fitQ = p.get('fit');
    const modeQ = p.get('mode');
    return {
      gender: g,
      fromShare: hasQueryGender,
      heightCm: h >= 122 && h <= 198 ? h : hasQueryGender ? (g === 'female' ? 160 : 173) : fallbackH,
      weightKg: w >= 35 && w <= 150 ? w : hasQueryGender ? (g === 'female' ? 62 : 74) : fallbackW,
      shape: p.get('b') || saved.shape || 'balanced',
      skinToneId: p.get('s') || saved.skinToneId || 'wheatish',
      fitPref: FIT_OPTIONS.some((f) => f.id === fitQ) ? fitQ : fallbackFit,
      activeOutfitMode: modeQ === 'dress' && g === 'female' ? 'dress' : 'separates',
      customMeasurements: hasQueryGender ? null : saved.customMeasurements || null,
      topId: p.get('top') || DEFAULT_OUTFITS[g].topId,
      bottomId: p.get('bot') || DEFAULT_OUTFITS[g].bottomId,
      dressId: p.get('dress') || DEFAULT_OUTFITS.female.dressId,
    };
  } catch {
    return {
      gender: fallbackGender,
      heightCm: fallbackH,
      weightKg: fallbackW,
      shape: saved.shape || 'balanced',
      skinToneId: saved.skinToneId || 'wheatish',
      fitPref: fallbackFit,
      activeOutfitMode: 'separates',
      customMeasurements: saved.customMeasurements || null,
      topId: DEFAULT_OUTFITS[fallbackGender].topId,
      bottomId: DEFAULT_OUTFITS[fallbackGender].bottomId,
      dressId: DEFAULT_OUTFITS.female.dressId,
    };
  }
}

export default function App() {
  const init = useMemo(() => readInitialState(), []);

  const [activeView, setActiveView] = useState('studio'); // 'studio' | 'catalog' | 'paste'
  const [gender, setGender] = useState(init.gender);
  const [heightCm, setHeightCm] = useState(init.heightCm);
  const [weightKg, setWeightKg] = useState(init.weightKg);
  const [shape, setShape] = useState(init.shape);
  const [skinToneId, setSkinToneId] = useState(init.skinToneId);
  const [fitPref, setFitPref] = useState(init.fitPref);
  const [customMeasurements, setCustomMeasurements] = useState(init.customMeasurements);

  const [activeOutfitMode, setActiveOutfitMode] = useState(init.activeOutfitMode); // 'separates' | 'dress'
  const [topItem, setTopItem] = useState(
    () =>
      getItemById(init.topId, init.gender, 'top') ||
      getItemById(DEFAULT_OUTFITS[init.gender].topId)
  );
  const [bottomItem, setBottomItem] = useState(
    () =>
      getItemById(init.bottomId, init.gender, 'bottom') ||
      getItemById(DEFAULT_OUTFITS[init.gender].bottomId)
  );
  const [dressItem, setDressItem] = useState(
    () =>
      getItemById(init.dressId, 'female', 'dress') ||
      getItemById(DEFAULT_OUTFITS.female.dressId)
  );

  useEffect(() => {
    if (gender !== init.gender) return;
    const defaults = DEFAULT_OUTFITS[gender];
    const selections = [
      { id: init.topId, slot: 'top', setItem: setTopItem, defaultId: defaults.topId },
      { id: init.bottomId, slot: 'bottom', setItem: setBottomItem, defaultId: defaults.bottomId },
      ...(gender === 'female' ? [{ id: init.dressId, slot: 'dress', setItem: setDressItem, defaultId: defaults.dressId }] : []),
    ];
    const requests = selections.filter(({ id }) => isCatalogItemId(id));
    if (!requests.length) return;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 12000);
    import('./utils/catalogApi').then(({ fetchCatalogItem }) => {
      if (controller.signal.aborted) return;
      return Promise.allSettled(requests.map(async ({ id, slot, defaultId, setItem }) => {
        const fallback = getItemById(defaultId);
        const item = await fetchCatalogItem(id, { gender, slot, signal: controller.signal });
        if (!controller.signal.aborted) setItem(previous => previous === fallback ? item : previous);
      }));
    }).catch(() => {
      // Keep studio defaults when the linked product or catalog is unavailable.
    }).finally(() => window.clearTimeout(timeout));
    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [gender, init]);

  useEffect(() => {
    const selections = [
      { item: topItem, setItem: setTopItem },
      { item: bottomItem, setItem: setBottomItem },
      { item: dressItem, setItem: setDressItem },
    ].filter(({ item }) => item?.gender === gender && isCatalogItemId(item.id) && !item.affiliateUrl);
    if (!selections.length) return;

    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 8000);
    import('./utils/catalogApi').then(async ({ restoreCatalogMetadata }) => {
      const restored = await Promise.allSettled(selections.map(async ({ item, setItem }) => ({
        item, setItem, enriched: await restoreCatalogMetadata(item, controller.signal),
      })));
      if (controller.signal.aborted) return;
      for (const result of restored) {
        if (result.status !== 'fulfilled') continue;
        const { item, setItem, enriched } = result.value;
        if (item !== enriched) setItem(current => current === item ? enriched : current);
      }
    }).catch(() => {
      // Saved snapshots still have their original retailer links and local sizing.
    }).finally(() => window.clearTimeout(timeout));
    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [topItem, bottomItem, dressItem, gender]);

  const [cameraPreset, setCameraPreset] = useState('front');
  const [photoMode, setPhotoMode] = useState(false);
  const [cameraRevision, setCameraRevision] = useState(0);
  const [compareMode, setCompareMode] = useState(false);
  const [showFitMap, setShowFitMap] = useState(false);
  const [showBaseBody, setShowBaseBody] = useState(false);
  const [autoRotate, setAutoRotate] = useState(false);
  const [customGlb, setCustomGlb] = useState(null); // { gltf, name }
  const [avatarInfo, setAvatarInfo] = useState({ mode: 'procedural', name: null, morphs: [] });

  const handleAvatarInfoChange = useCallback((info) => {
    setAvatarInfo((prev) =>
      prev.mode === info.mode &&
      prev.name === info.name &&
      JSON.stringify(prev.morphs) === JSON.stringify(info.morphs) &&
      JSON.stringify(prev.measurementReport ?? null) ===
        JSON.stringify(info.measurementReport ?? null)
        ? prev
        : info
    );
  }, []);

  const handleUploadGlb = async (file) => {
    try {
      const gltf = await loadLocalGlbFile(file);
      setCustomGlb({ gltf, name: file.name });
      showToast(`Loaded "${file.name}" — garments now wrap its real surface!`);
    } catch {
      showToast('Could not read that .glb file. Check it is valid glTF 2.0.');
    }
  };

  const handleClearGlb = () => {
    setCustomGlb(null);
    showToast('Switched back to default body model.');
  };

  const [mobileDrawer, setMobileDrawer] = useState(null); // null | 'body' | 'outfit'
  const [partnerOpen, setPartnerOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const dialogTriggerRef = useRef(null);
  const previewRef = useRef(null);
  const [previewAttempt, setPreviewAttempt] = useState(0);

  function retryPreview() {
    previewRef.current?.focus({ preventScroll: true });
    setPreviewAttempt((attempt) => attempt + 1);
  }

  const closePartner = () => setPartnerOpen(false);

  function openPartner(event) {
    dialogTriggerRef.current = event.currentTarget;
    setPartnerOpen(true);
  }

  function openAccount(event) {
    dialogTriggerRef.current = event.currentTarget;
    setAccountOpen(true);
  }

  function openMobileDrawer(kind, event) {
    dialogTriggerRef.current = event.currentTarget;
    setMobileDrawer(kind);
  }

  useEffect(() => {
    if (partnerOpen || accountOpen || mobileDrawer || !dialogTriggerRef.current) return;

    const trigger = dialogTriggerRef.current;
    dialogTriggerRef.current = null;

    if (trigger.isConnected && trigger.getClientRects().length > 0) {
      trigger.focus({ preventScroll: true });
    } else {
      document.getElementById('fitcheck-main')?.focus();
    }
  }, [partnerOpen, accountOpen, mobileDrawer]);
  const [toast, setToast] = useState('');

  const [partnerConfig, setPartnerConfig] = useState(() => loadPartnerConfig());
  const [clickLog, setClickLog] = useState(() => loadClickLog());

  const showToast = (msg) => {
    setToast(msg);
  };

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  const profile = useMemo(() => ({ gender, heightCm, weightKg, shape, skinToneId, fitPref, customMeasurements }),
    [gender, heightCm, weightKg, shape, skinToneId, fitPref, customMeasurements]);
  const restoreProfile = useCallback((next, resetOutfit = false) => {
    setGender(next.gender);
    setHeightCm(next.heightCm);
    setWeightKg(next.weightKg);
    setShape(next.shape);
    setSkinToneId(next.skinToneId);
    setFitPref(next.fitPref);
    setCustomMeasurements(next.customMeasurements);
    const defaults = DEFAULT_OUTFITS[next.gender];
    setTopItem(item => !resetOutfit && item?.gender === next.gender ? item : getItemById(defaults.topId));
    setBottomItem(item => !resetOutfit && item?.gender === next.gender ? item : getItemById(defaults.bottomId));
    setDressItem(item => !resetOutfit && item?.gender === next.gender ? item : getItemById(defaults.dressId));
    if (resetOutfit || next.gender === 'male') setActiveOutfitMode('separates');
    if (resetOutfit) setCustomGlb(null);
  }, []);
  const account = useCloudAccount(profile, restoreProfile, init.fromShare);

  // Close mobile drawer when switching to desktop layout
  useEffect(() => {
    if (!mobileDrawer) return;

    const desktop = window.matchMedia('(min-width: 64rem)');

    const handleBreakpointChange = (event) => {
      if (event.matches) setMobileDrawer(null);
    };

    desktop.addEventListener('change', handleBreakpointChange);

    return () => {
      desktop.removeEventListener('change', handleBreakpointChange);
    };
  }, [mobileDrawer]);

  const metrics = useMemo(
    () => computeBodyMetrics({ gender, heightCm, weightKg, shape, customMeasurements }),
    [gender, heightCm, weightKg, shape, customMeasurements]
  );

  const [chartData, setChartData] = useState(null);
  const sizeCharts = chartData?.gender === gender ? chartData.charts : null;
  useEffect(() => {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 8000);
    import('./utils/catalogApi')
      .then(({ fetchSizeCharts }) => fetchSizeCharts(gender, controller.signal))
      .then(charts => {
        if (!controller.signal.aborted) setChartData({ gender, charts });
      })
      .catch(() => {
        // Keep the generic estimate available when public charts cannot load.
      })
      .finally(() => window.clearTimeout(timeout));
    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [gender]);

  const skinTone = useMemo(
    () => SKIN_TONES.find((t) => t.id === skinToneId) || SKIN_TONES[2],
    [skinToneId]
  );

  const quickRec = useMemo(() => {
    const focus = activeOutfitMode === 'dress' && dressItem ? dressItem : topItem;
    if (!focus) return null;
    return recommendItemSize(metrics, focus, fitPref, sizeCharts);
  }, [metrics, activeOutfitMode, dressItem, topItem, fitPref, sizeCharts]);

  const handleGenderChange = (nextGender) => {
    if (nextGender === gender) return;
    setGender(nextGender);
    setCustomMeasurements(null);
    const defaults = DEFAULT_OUTFITS[nextGender];
    setActiveOutfitMode('separates');
    setTopItem(getItemById(defaults.topId));
    setBottomItem(getItemById(defaults.bottomId));
    setDressItem(defaults.dressId ? getItemById(defaults.dressId) : null);
    if (nextGender === 'female') {
      setHeightCm((h) => (h > 180 ? 160 : h));
      setShape((s) => (s === 'broad' ? 'balanced' : s));
    } else {
      setHeightCm((h) => (h < 162 ? 173 : h));
      setShape((s) => (s === 'pear' ? 'balanced' : s));
    }
  };

  const handleResetBody = () => {
    setHeightCm(gender === 'female' ? 160 : 173);
    setWeightKg(gender === 'female' ? 62 : 74);
    setShape('balanced');
    setFitPref('regular');
    setCustomMeasurements(null);
    showToast('Body profile reset to everyday defaults.');
  };

  const handleCustomizeItem = (slot, patch) => {
    if (slot === 'top') setTopItem((prev) => (prev ? { ...prev, ...patch } : prev));
    if (slot === 'bottom') setBottomItem((prev) => (prev ? { ...prev, ...patch } : prev));
    if (slot === 'dress') setDressItem((prev) => (prev ? { ...prev, ...patch } : prev));
  };

  const handleTryItem = (item) => {
    if (item.slot === 'dress') {
      setDressItem(item);
      setActiveOutfitMode('dress');
    } else if (item.slot === 'top') {
      setTopItem(item);
      setActiveOutfitMode('separates');
    } else if (item.slot === 'bottom') {
      setBottomItem(item);
      setActiveOutfitMode('separates');
    }
    setActiveView('studio');
    showToast(`Trying "${item.title}" on your 3D model.`);
  };

  const handleApplyCustomItem = (customItem) => {
    if (customItem.gender !== gender) handleGenderChange(customItem.gender);
    handleTryItem(customItem);
  };

  const handleAffiliateClick = (item, size) => {
    const next = recordAffiliateClick(item, size);
    setClickLog(next);
    showToast(`Opened tracked affiliate link · logged in Partner Console.`);
  };

  const handleSaveLook = () => {
    const activeTop = activeOutfitMode === 'dress' ? dressItem : topItem;
    const hLabel = cmToFeetInches(heightCm).label;
    const look = {
      id: `look-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      name: `${hLabel} · ${weightKg}kg · ${activeTop?.title?.split(' ').slice(0, 2).join(' ') || 'Look'}`,
      swatch: activeTop?.color || '#1a1917',
      ...profile,
      activeOutfitMode,
      topItem,
      bottomItem,
      dressItem,
    };
    const result = account.saveLook(look);
    if (account.user) {
      if (!result) showToast('Account is still loading. Try saving again.');
      else if (result.added === 0) showToast('This look is already saved to your account.');
      else showToast(result.stored ? 'Look saved. Account sync will finish when available.' : 'Look queued for sync in this tab.');
    } else if (result.saved) {
      showToast('Look saved to your browser!');
    } else if (result.error === 'quota') {
      showToast('Browser storage full — remove a saved look or clear custom photos.');
    } else {
      showToast('Could not save look in this browser.');
    }
  };

  const handleLoadLook = (look) => {
    restoreProfile(normalizeProfile(look));
    setActiveOutfitMode(look.gender === 'female' && look.activeOutfitMode === 'dress' ? 'dress' : 'separates');
    if (look.topItem) setTopItem(look.topItem);
    if (look.bottomItem) setBottomItem(look.bottomItem);
    if (look.dressItem) setDressItem(look.dressItem);
    showToast(`Loaded "${look.name}"`);
  };

  const handleShare = async () => {
    const params = new URLSearchParams({
      g: gender,
      h: String(heightCm),
      w: String(weightKg),
      b: shape,
      s: skinToneId,
      fit: fitPref,
      mode: activeOutfitMode,
      top: topItem?.id || '',
      bot: bottomItem?.id || '',
      dress: dressItem?.id || '',
    });
    const shareUrl = `${window.location.origin}${window.location.pathname}?${params.toString()}`;
    try {
      window.history.replaceState(null, '', `?${params.toString()}`);
    } catch {
      // ignore history errors
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      showToast('Shareable try-on link copied!');
    } catch {
      showToast('Link updated in address bar.');
    }
  };

  const equippedIds = [
    activeOutfitMode === 'dress' ? dressItem?.id : topItem?.id,
    activeOutfitMode === 'separates' ? bottomItem?.id : null,
  ].filter(Boolean);

  const heightLabel = cmToFeetInches(heightCm).label;

  const drawerClose = (
    <button
      type="button"
      onClick={() => setMobileDrawer(null)}
      aria-label="Close drawer"
      data-initial-focus
      className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[#e5ded2] bg-[#fdfcfa]"
    >
      <X aria-hidden="true" className="h-5 w-5" />
    </button>
  );

  return (
    <div
      className={`flex min-h-screen flex-col bg-[#f5f2ec] text-[#1a1917] ${
        activeView === 'studio' ? 'lg:h-screen lg:overflow-hidden' : ''
      }`}
    >
      <a
        href="#fitcheck-main"
        className="sr-only rounded-lg bg-[#fdfcfa] px-4 py-3 font-semibold focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50"
      >
        Skip to main content
      </a>
      <TopBar
        gender={gender}
        onGenderChange={handleGenderChange}
        activeView={activeView}
        onViewChange={setActiveView}
        onShare={handleShare}
        onOpenAccount={openAccount}
        onOpenPartner={openPartner}
        clickCount={clickLog.length}
      />

      {/* Mobile View Switcher */}
      <nav aria-label="Primary navigation" className="flex items-center justify-center gap-1 border-b border-[#e5ded2] bg-[#faf7f2] px-3 py-1.5 md:hidden">
        {[
          { id: 'studio', label: '3D Studio', icon: Box },
          { id: 'catalog', label: 'Catalog', icon: LayoutGrid },
          { id: 'paste', label: 'Paste Link', icon: Link2 },
        ].map((nav) => {
          const Icon = nav.icon;
          const active = activeView === nav.id;
          return (
            <button
              key={nav.id}
              onClick={() => setActiveView(nav.id)}
              aria-current={active ? 'page' : undefined}
              className={`flex flex-1 items-center justify-center gap-1 rounded-full py-1.5 text-[11px] font-semibold cursor-pointer ${
                active ? 'bg-[#1a1917] text-white' : 'text-[#5b554c]'
              }`}
            >
              <Icon aria-hidden="true" className="h-3 w-3" />
              {nav.label}
            </button>
          );
        })}
      </nav>

      {/* Main Content */}
      {activeView === 'studio' && (
        <main id="fitcheck-main" tabIndex={-1} className="relative flex flex-1 flex-col lg:min-h-0 lg:flex-row lg:overflow-hidden lg:p-3.5 lg:gap-3.5">
          {/* Desktop Left Panel: Body Profile */}
          <div className="hidden h-full w-[290px] shrink-0 lg:block xl:w-[310px]">
            <BodyPanel
              gender={gender}
              heightCm={heightCm}
              weightKg={weightKg}
              shape={shape}
              skinToneId={skinToneId}
              customMeasurements={customMeasurements}
              metrics={metrics}
              onHeightChange={setHeightCm}
              onWeightChange={setWeightKg}
              onShapeChange={setShape}
              onSkinToneChange={setSkinToneId}
              onCustomMeasurementsChange={setCustomMeasurements}
              onResetBody={handleResetBody}
              avatarInfo={avatarInfo}
              onUploadGlb={handleUploadGlb}
              onClearGlb={handleClearGlb}
            />
          </div>

          {/* Mobile drawer controls */}
          <div className="grid grid-cols-2 gap-2 bg-[#faf7f2] px-3 py-2 lg:hidden">
            <button
              type="button"
              onClick={(event) => openMobileDrawer('body', event)}
              aria-haspopup="dialog"
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[#dfd8cc] bg-[#fdfcfa] px-3 text-sm font-semibold text-[#1a1917]"
            >
              <SlidersHorizontal aria-hidden="true" className="h-4 w-4 text-[#c45531]" />
              Body
            </button>
            <button
              type="button"
              onClick={(event) => openMobileDrawer('outfit', event)}
              aria-haspopup="dialog"
              className="min-h-11 rounded-xl bg-[#1a1917] px-3 text-sm font-semibold text-white"
            >
              Outfit &amp; Buy
            </button>
          </div>

          {/* Center Hero: Interactive 3D Viewport */}
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <div role="group" aria-label="Preview mode" className="flex flex-wrap gap-2 px-3 lg:px-0">
              {[false, true].map(mode => (
                <button key={String(mode)} type="button" aria-pressed={photoMode === mode} onClick={() => setPhotoMode(mode)}
                  className={`min-h-11 rounded-full border border-[#dfd8cc] px-4 text-sm font-semibold ${photoMode === mode ? 'bg-[#1a1917] text-white' : 'bg-[#fdfcfa] text-[#1a1917]'}`}>
                  {mode ? 'AI Photo Try-On' : '3D Studio'}
                </button>
              ))}
            </div>
            <div hidden={!photoMode}>
              <PhotoTryOn active={photoMode} metrics={metrics} items={(activeOutfitMode === 'dress' ? [dressItem] : [topItem, bottomItem]).filter(Boolean)} />
            </div>
            {!photoMode && (
          <section ref={previewRef} tabIndex={-1} aria-label="3D fitting preview" className="relative flex-1 min-h-[66vh] overflow-hidden border-y border-[#e5ded2] bg-[#efeae1] lg:min-h-0 lg:rounded-2xl lg:border lg:shadow-sm">
            <AppErrorBoundary key={previewAttempt} fallback={<WebGLFallback onRetry={retryPreview} />}>
              <WebGLGate onRetry={retryPreview}>
                <FitViewport
                  metrics={metrics}
                  skinTone={skinTone}
                  activeOutfitMode={activeOutfitMode}
                  topItem={topItem}
                  bottomItem={bottomItem}
                  dressItem={dressItem}
                  fitPref={fitPref}
                  cameraPreset={cameraPreset}
                  cameraRevision={cameraRevision}
                  compareMode={compareMode}
                  autoRotate={autoRotate}
                  showFitMap={showFitMap}
                  showBaseBody={showBaseBody}
                  customGlb={customGlb}
                  onAvatarInfoChange={handleAvatarInfoChange}
                  onRetryPreview={retryPreview}
                />
              </WebGLGate>
            </AppErrorBoundary>

            {/* Floating Live Summary Pill */}
            <div className="pointer-events-none absolute left-3.5 top-3.5 flex flex-wrap items-center gap-1.5">
              <div className="rounded-full border border-[#dfd8cc] bg-[#fdfcfa]/90 px-3 py-1.5 text-[11px] font-semibold text-[#1a1917] shadow-xs backdrop-blur-md">
                {heightLabel} · {weightKg} kg · BMI {metrics.bmi}
              </div>
              {quickRec && (
                <div className="rounded-full border border-[#4a6b5b]/30 bg-[#f0f5f2]/95 px-3 py-1.5 text-[11px] font-bold text-[#3f5c4e] shadow-xs backdrop-blur-md">
                  {quickRec.size ? `Est. size ${quickRec.size}` : 'Check size chart'}
                </div>
              )}
            </div>

            {/* Compare mode legend */}
            {compareMode && (
              <div className="pointer-events-none absolute right-3.5 top-3.5 rounded-xl border border-[#dfd8cc] bg-[#fdfcfa]/92 px-3 py-2 text-[10px] shadow-xs backdrop-blur-md">
                <div className="flex items-center gap-1.5 font-semibold text-[#5b554c]">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#88929b]/50" />
                  {STORE_MODELS[gender].label}
                </div>
                <div className="mt-1 flex items-center gap-1.5 font-bold text-[#1a1917]">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#c45531]" />
                  Your Body ({heightLabel}, {weightKg} kg)
                </div>
              </div>
            )}

            {/* Fit Rings legend */}
            {showFitMap && !compareMode && (
              <div className="pointer-events-none absolute right-3.5 top-3.5 rounded-xl border border-[#dfd8cc] bg-[#fdfcfa]/92 px-3 py-2 text-[10px] shadow-xs backdrop-blur-md">
                <div className="font-bold text-[#1a1917]">3D Fit Ease Rings</div>
                <div className="mt-1 flex items-center gap-2 font-medium text-[#5b554c]">
                  <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-[#4a6b5b]" />Just right</span>
                  <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-[#b87635]" />Roomy</span>
                  <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-[#c45531]" />Snug</span>
                </div>
              </div>
            )}

            {/* Drag hint + Camera Controls Bar */}
            <div role="group" aria-label="Camera and fit controls" className="absolute bottom-3.5 left-1/2 flex max-w-[calc(100%-1.5rem)] -translate-x-1/2 flex-nowrap items-center justify-center-safe gap-0.5 overflow-x-auto whitespace-nowrap rounded-full border border-[#dfd8cc] bg-[#fdfcfa]/92 p-1 shadow-md backdrop-blur-md">
              {[
                { id: 'front', label: 'Front' },
                { id: 'side', label: 'Side' },
                { id: 'back', label: 'Back' },
                { id: 'detail', label: 'Fit Close' },
              ].map((cam) => (
                <button
                  key={cam.id}
                  onClick={() => {
                    setCameraPreset(cam.id);
                    setCameraRevision((value) => value + 1);
                  }}
                  aria-pressed={cameraPreset === cam.id}
                  className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                    cameraPreset === cam.id
                      ? 'bg-[#1a1917] text-white'
                      : 'text-[#5b554c] hover:bg-[#f0ebe2] hover:text-[#1a1917]'
                  }`}
                >
                  {cam.label}
                </button>
              ))}

              <div className="mx-0.5 h-4 w-px shrink-0 bg-[#e0d8cb]" />

              <button
                onClick={() => setCompareMode((v) => !v)}
                aria-label="Compare with store model"
                aria-pressed={compareMode}
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                  compareMode
                    ? 'bg-[#c45531] text-white'
                    : 'text-[#5b554c] hover:bg-[#f0ebe2] hover:text-[#1a1917]'
                }`}
                title="Compare side-by-side against a typical store catalog model"
              >
                <Columns2 className="h-3 w-3 shrink-0" />
                <span className="hidden sm:inline">Compare</span>
              </button>

              <button
                onClick={() => setShowBaseBody((v) => !v)}
                aria-pressed={showBaseBody}
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                  showBaseBody
                    ? 'bg-[#1a1917] text-white'
                    : 'text-[#5b554c] hover:bg-[#f0ebe2] hover:text-[#1a1917]'
                }`}
                title="Toggle bare anatomical base form to inspect body & muscle scaling"
              >
                <span>Base Form</span>
              </button>

              <button
                onClick={() => setShowFitMap((v) => !v)}
                aria-label="Fit rings"
                aria-pressed={showFitMap}
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                  showFitMap
                    ? 'bg-[#4a6b5b] text-white'
                    : 'text-[#5b554c] hover:bg-[#f0ebe2] hover:text-[#1a1917]'
                }`}
                title="Show color-coded chest, waist & hip fit rings"
              >
                <Ruler className="h-3 w-3 shrink-0" />
                <span className="hidden sm:inline">Fit Rings</span>
              </button>

              <button
                onClick={() => setAutoRotate((v) => !v)}
                aria-label="Auto-rotate model"
                aria-pressed={autoRotate}
                className={`inline-flex shrink-0 items-center justify-center rounded-full p-1.5 transition cursor-pointer ${
                  autoRotate
                    ? 'bg-[#4a6b5b] text-white'
                    : 'text-[#5b554c] hover:bg-[#f0ebe2] hover:text-[#1a1917]'
                }`}
                title="Toggle 360° auto-rotate"
              >
                <RotateCw className={`h-3.5 w-3.5 ${autoRotate ? 'animate-spin' : ''}`} style={{ animationDuration: '6s' }} />
              </button>
            </div>
          </section>

            )}
          </div>
          {/* Desktop Right Panel: Outfit, Size & Buy */}
          <div className="hidden h-full w-[305px] shrink-0 lg:block xl:w-[325px]">
            <OutfitPanel
              gender={gender}
              metrics={metrics}
              sizeCharts={sizeCharts}
              activeOutfitMode={activeOutfitMode}
              topItem={topItem}
              bottomItem={bottomItem}
              dressItem={dressItem}
              fitPref={fitPref}
              partnerConfig={partnerConfig}
              savedLooks={account.looks}
              onOutfitModeChange={setActiveOutfitMode}
              onFitPrefChange={setFitPref}
              onCustomizeItem={handleCustomizeItem}
              onAffiliateClick={handleAffiliateClick}
              onSaveLook={handleSaveLook}
              onLoadLook={handleLoadLook}
              onDeleteLook={account.deleteLook}
              onBrowseCatalog={() => setActiveView('catalog')}
              onOpenPaste={() => setActiveView('paste')}
            />
          </div>

          {/* Mobile bottom summary strip */}
          <div className="flex items-center justify-between bg-[#fdfcfa] px-4 py-3 lg:hidden">
            <div>
              <div className="text-[11px] font-bold text-[#1a1917]">
                {activeOutfitMode === 'dress' ? dressItem?.title : topItem?.title}
              </div>
              <div className="text-[10px] text-[#6e6961]">
                Drag 3D model to rotate · {quickRec?.size ? `Est. size ${quickRec.size}` : 'Check size chart'}
              </div>
            </div>
            <button
              onClick={(event) => openMobileDrawer('outfit', event)}
              aria-haspopup="dialog"
              className="min-h-11 shrink-0 rounded-xl bg-[#c45531] px-4 py-2 text-xs font-bold text-white cursor-pointer"
            >
              Shop Look
            </button>
          </div>
        </main>
      )}

      {activeView === 'catalog' && (
        <main id="fitcheck-main" tabIndex={-1} className="flex-1">
          <AppErrorBoundary fallback={<ViewLoadError heading="The catalog didn't load" onBack={() => setActiveView('studio')} />}>
            <Suspense fallback={<ViewSkeleton />}>
              <CatalogView
                key={gender}
                gender={gender}
                metrics={metrics}
                sizeCharts={sizeCharts}
                fitPref={fitPref}
                partnerConfig={partnerConfig}
                equippedIds={equippedIds}
                onTryItem={handleTryItem}
                onAffiliateClick={handleAffiliateClick}
              />
            </Suspense>
          </AppErrorBoundary>
        </main>
      )}

      {activeView === 'paste' && (
        <main id="fitcheck-main" tabIndex={-1} className="flex-1">
          <AppErrorBoundary fallback={<ViewLoadError heading="Paste Link didn't load" onBack={() => setActiveView('studio')} />}>
            <Suspense fallback={<ViewSkeleton />}>
              <PasteLinkView
                gender={gender}
                metrics={metrics}
                sizeCharts={sizeCharts}
                fitPref={fitPref}
                partnerConfig={partnerConfig}
                onApplyCustomItem={handleApplyCustomItem}
                onAffiliateClick={handleAffiliateClick}
              />
            </Suspense>
          </AppErrorBoundary>
        </main>
      )}

      {/* Mobile Drawer Overlay */}
      {mobileDrawer && (
        <ModalSurface
          label={mobileDrawer === 'body' ? 'Body Profile' : 'Outfit and Buy'}
          className="studio-drawer-overlay flex items-end lg:hidden"
          onDismiss={() => setMobileDrawer(null)}
        >
          <div
            className="studio-mobile-drawer relative flex w-full flex-col rounded-t-3xl bg-[#f5f2ec] px-2 pt-2 shadow-2xl"
          >
            <div className="min-h-0 flex-1">
              {mobileDrawer === 'body' ? (
                <BodyPanel
                  gender={gender}
                  heightCm={heightCm}
                  weightKg={weightKg}
                  shape={shape}
                  skinToneId={skinToneId}
                  customMeasurements={customMeasurements}
                  metrics={metrics}
                  onHeightChange={setHeightCm}
                  onWeightChange={setWeightKg}
                  onShapeChange={setShape}
                  onSkinToneChange={setSkinToneId}
                  onCustomMeasurementsChange={setCustomMeasurements}
                  onResetBody={handleResetBody}
                  headerAction={drawerClose}
                  avatarInfo={avatarInfo}
                  onUploadGlb={handleUploadGlb}
                  onClearGlb={handleClearGlb}
                />
              ) : (
                <OutfitPanel
                  gender={gender}
                  metrics={metrics}
                  sizeCharts={sizeCharts}
                  activeOutfitMode={activeOutfitMode}
                  topItem={topItem}
                  bottomItem={bottomItem}
                  dressItem={dressItem}
                  fitPref={fitPref}
                  partnerConfig={partnerConfig}
                  savedLooks={account.looks}
                  headerAction={drawerClose}
                  onOutfitModeChange={setActiveOutfitMode}
                  onFitPrefChange={setFitPref}
                  onCustomizeItem={handleCustomizeItem}
                  onAffiliateClick={handleAffiliateClick}
                  onSaveLook={handleSaveLook}
                  onLoadLook={(look) => {
                    handleLoadLook(look);
                    setMobileDrawer(null);
                  }}
                  onDeleteLook={account.deleteLook}
                  onBrowseCatalog={() => {
                    setMobileDrawer(null);
                    setActiveView('catalog');
                  }}
                  onOpenPaste={() => {
                    setMobileDrawer(null);
                    setActiveView('paste');
                  }}
                />
              )}
            </div>
          </div>
          {mobileDrawer && toast && (
            <div
              role="status"
              className="pointer-events-none fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-full bg-[#1a1917] px-5 py-2.5 text-xs font-semibold text-[#fdfcfa] shadow-xl"
            >
              {toast}
            </div>
          )}
        </ModalSurface>
      )}

      {accountOpen && <AccountModal account={account} onClose={() => setAccountOpen(false)} />}

      {/* Partner / Affiliate Settings Modal */}
      {partnerOpen && (
        <AppErrorBoundary fallback={<PartnerFeedback onDismiss={closePartner} failed />}>
          <Suspense fallback={<PartnerFeedback onDismiss={closePartner} />}>
            <PartnerModal
              open={partnerOpen}
              notification={toast}
              config={partnerConfig}
              clickLog={clickLog}
              onSaveConfig={(next) => {
                setPartnerConfig(next);
                savePartnerConfig(next);
                showToast('Affiliate tracking IDs updated.');
              }}
              onClearLogs={() => {
                setClickLog(clearClickLog());
                showToast('Demo click log cleared.');
              }}
              onClose={closePartner}
            />
          </Suspense>
        </AppErrorBoundary>
      )}

      {/* Toast Notification */}
      {toast && !mobileDrawer && !partnerOpen && !accountOpen && (
        <div role="status" className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-full bg-[#1a1917] px-5 py-2.5 text-xs font-semibold text-[#fdfcfa] shadow-xl">
          {toast}
        </div>
      )}
    </div>
  );
}
