import { BODY_SHAPES, FIT_OPTIONS, SKIN_TONES } from '../types/schema';
import { isValidProductUrl, loadBodyProfile } from './affiliate';

const sessionKey = 'fitcheck3d_account_session_v1';
const cacheKey = id => `fitcheck3d_account_data_v1:${id}`;

export function readSession() {
  try {
    const session = JSON.parse(sessionStorage.getItem(sessionKey));
    if (session?.user?.id && typeof session.token === 'string' && session.expiresAt > Date.now()) return session;
    if (session) sessionStorage.removeItem(sessionKey);
    return null;
  } catch {
    return null;
  }
}

export function storeSession(session) {
  try {
    if (session) sessionStorage.setItem(sessionKey, JSON.stringify(session));
    else sessionStorage.removeItem(sessionKey);
  } catch {
    // An active session can still be used in memory.
  }
}

export function readAccountCache(id) {
  try {
    const cache = JSON.parse(localStorage.getItem(cacheKey(id)));
    if (Array.isArray(cache?.looks) && Array.isArray(cache.deleted)) return cache;
  } catch {
    // A corrupt or unavailable cache can be rebuilt from the account.
  }
  return { profile: null, profileId: null, profileDirty: false, looks: [], deleted: [] };
}

export function storeAccountCache(id, cache) {
  try {
    localStorage.setItem(cacheKey(id), JSON.stringify(cache));
    return true;
  } catch {
    return false;
  }
}

export function readStudioProfile() {
  const session = readSession();
  return (session && readAccountCache(session.user.id).profile) || loadBodyProfile();
}

export function normalizeProfile(value = {}) {
  const gender = value.gender === 'male' ? 'male' : 'female';
  const height = Number(value.heightCm);
  const weight = Number(value.weightKg);
  const ranges = { chest: [66, 150], waist: [50, 145], hip: [72, 160] };
  const customMeasurements = {};
  for (const [region, [min, max]] of Object.entries(ranges)) {
    const cm = value.customMeasurements?.[region];
    if (Number.isFinite(cm) && cm >= min && cm <= max) customMeasurements[region] = Math.round(cm);
  }
  return {
    gender,
    heightCm: height >= 122 && height <= 198 ? Math.round(height) : gender === 'male' ? 173 : 160,
    weightKg: weight >= 35 && weight <= 150 ? Math.round(weight * 10) / 10 : gender === 'male' ? 74 : 62,
    shape: BODY_SHAPES[gender].some(shape => shape.id === value.shape) ? value.shape : 'balanced',
    skinToneId: SKIN_TONES.some(tone => tone.id === value.skinToneId) ? value.skinToneId : 'wheatish',
    fitPref: FIT_OPTIONS.some(fit => fit.id === value.fitPref) ? value.fitPref : 'regular',
    customMeasurements: Object.keys(customMeasurements).length ? customMeasurements : null,
  };
}

const garmentKeys = ['topItem', 'bottomItem', 'dressItem'];

function snapshot(item, slot) {
  if (!item || item.slot !== slot) return null;
  return {
    id: item.id?.slice(0, 80) ?? null,
    title: item.title?.slice(0, 160) ?? 'Outfit Item',
    brand: item.brand?.slice(0, 80) ?? null,
    platform: item.platform ?? 'other',
    slot,
    style: item.style?.slice(0, 40) ?? 'tshirt',
    color: item.color ?? '#4b6e8c',
    pattern: item.pattern?.slice(0, 32) ?? 'cotton',
    price: Math.round(Math.max(0, Number(item.price) || 0)),
    url: isValidProductUrl(item.url) ? item.url.trim() : null,
  };
}

export function cloudLookBody(look) {
  const profile = normalizeProfile(look);
  return {
    ...profile,
    name: look.name.trim().slice(0, 120),
    swatch: /^#[0-9a-f]{3,8}$/i.test(look.swatch) ? look.swatch : '#1a1917',
    activeOutfitMode: profile.gender === 'female' && look.activeOutfitMode === 'dress' ? 'dress' : 'separates',
    topItem: snapshot(look.topItem, 'top'),
    bottomItem: snapshot(look.bottomItem, 'bottom'),
    dressItem: profile.gender === 'female' ? snapshot(look.dressItem, 'dress') : null,
  };
}

export function fromCloudLook(remote, local) {
  const look = cloudLookBody(remote);
  for (const key of garmentKeys) {
    if (!look[key]) continue;
    const localItem = local?.[key];
    const item = { ...localItem, ...look[key], gender: look.gender };
    // Legacy cloud snapshots use zero for absent prices. Preserve the original value on this device.
    if (item.price === 0 && /^(parsed|custom)-/.test(item.id)) item.price = localItem?.price ?? null;
    look[key] = item;
  }
  return { ...look, id: remote.id, createdAt: remote.createdAt };
}
