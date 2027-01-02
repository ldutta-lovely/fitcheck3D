// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from './accountApi';
import { cloudLookBody, fromCloudLook, readAccountCache, readSession, storeSession } from './accountStorage';
import { createCloudSync } from './cloudSync';

vi.mock('./accountApi', () => ({
  readCloudProfile: vi.fn(), readCloudLooks: vi.fn(), writeCloudProfile: vi.fn(),
  createCloudLook: vi.fn(), deleteCloudLook: vi.fn(),
}));

const user = { id: 'shopper-a', name: 'Test Shopper' };
const session = { token: 'test-session', expiresAt: Date.now() + 60000, user };
const profile = { gender: 'female', heightCm: 161, weightKg: 67 };
const look = {
  ...profile,
  name: 'Cotton look', swatch: '#8f3d2e', activeOutfitMode: 'separates',
  topItem: {
    id: 'w-kurta-1', title: 'Cotton Kurta', brand: 'Anouk', platform: 'myntra', slot: 'top',
    style: 'kurta', pattern: 'cotton', color: '#8f3d2e', price: 499,
    url: 'https://www.myntra.com/kurtas/demo', customImage: 'data:image/png;base64,LOCALPHOTO',
  },
};

let engine;

function setup(overrides = {}) {
  const callbacks = { onChange: vi.fn(), onRestore: vi.fn(), onExpired: vi.fn(), ...overrides };
  engine = createCloudSync(session, profile, callbacks);
  return callbacks;
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  vi.resetAllMocks();
  api.readCloudProfile.mockResolvedValue({ ...profile, id: 'cloud-profile' });
  api.readCloudLooks.mockResolvedValue([]);
  api.writeCloudProfile.mockImplementation(async (id, body) => ({ ...body, id: id || 'cloud-profile' }));
  api.deleteCloudLook.mockResolvedValue(undefined);
});

afterEach(() => engine?.stop());

describe('account sync', () => {
  it('keeps missing imported prices unavailable when restoring legacy cloud snapshots', () => {
    const imported = { ...look, topItem: { ...look.topItem, id: 'parsed-sample', price: null } };
    const remote = { ...cloudLookBody(imported), id: 'cloud-look' };
    expect(remote.topItem.price).toBe(0);
    expect(fromCloudLook(remote).topItem.price).toBeNull();
    const freeItem = { ...imported, topItem: { ...imported.topItem, price: 0 } };
    expect(fromCloudLook(remote, freeItem).topItem.price).toBe(0);
  });

  it('hydrates account data without creating a second profile', async () => {
    api.readCloudProfile.mockResolvedValue({ ...profile, id: 'cloud-profile', weightKg: 82 });
    api.readCloudLooks.mockResolvedValue([{ ...cloudLookBody(look), id: 'cloud-look' }]);
    const { onRestore, onChange } = setup();
    await engine.start();
    expect(onRestore).toHaveBeenLastCalledWith(expect.objectContaining({ weightKg: 82 }));
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'synced', looks: [expect.objectContaining({ id: 'cloud-look' })] }));
    expect(api.writeCloudProfile).not.toHaveBeenCalled();
    expect(readAccountCache('shopper-b').looks).toEqual([]);
  });

  it('reconciles a look saved remotely after the create response was lost and retains the local photo', async () => {
    const { onChange } = setup();
    await engine.start();
    api.createCloudLook.mockRejectedValueOnce(new TypeError('Network interrupted'));
    engine.add([look]);
    await vi.waitFor(() => expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'paused' })));
    expect(api.createCloudLook.mock.calls[0][0].topItem).not.toHaveProperty('customImage');
    expect(readAccountCache(user.id).looks[0]).toMatchObject({ pending: true, topItem: { customImage: look.topItem.customImage } });

    const remote = { ...cloudLookBody(look), id: 'cloud-look' };
    api.readCloudLooks.mockResolvedValue([remote]);
    await engine.refresh();
    expect(api.createCloudLook).toHaveBeenCalledTimes(1);
    expect(readAccountCache(user.id).looks).toEqual([expect.objectContaining({ id: remote.id, topItem: expect.objectContaining({ customImage: look.topItem.customImage }) })]);
  });

  it('retains a deleted look tombstone across reload and retries against the account', async () => {
    const remote = { ...cloudLookBody(look), id: 'cloud-look' };
    api.readCloudLooks.mockResolvedValue([remote]);
    const { onChange } = setup();
    await engine.start();
    api.deleteCloudLook.mockRejectedValueOnce(new TypeError('Offline'));
    engine.remove(remote.id);
    await vi.waitFor(() => expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'paused', looks: [] })));
    expect(readAccountCache(user.id).deleted).toEqual([remote.id]);
    engine.stop();
    const next = setup();
    await engine.start();
    expect(next.onChange).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'synced', looks: [] }));
    expect(api.deleteCloudLook).toHaveBeenCalledTimes(2);
    expect(readAccountCache(user.id).deleted).toEqual([]);
  });

  it('keeps offline profile edits for a later sync', async () => {
    setup();
    await engine.start();
    const edited = { ...profile, weightKg: 77 };
    engine.observe(edited);
    expect(readAccountCache(user.id)).toMatchObject({ profileDirty: true, profile: { weightKg: 77 } });
    engine.stop();
    setup();
    await engine.start();
    expect(api.writeCloudProfile).toHaveBeenCalledWith('cloud-profile', expect.objectContaining({ weightKg: 77 }), expect.anything());
    expect(readAccountCache(user.id).profileDirty).toBe(false);
  });

  it('leaves an explicitly shared profile displayed during account hydration', async () => {
    api.readCloudProfile.mockResolvedValue({ ...profile, id: 'cloud-profile', weightKg: 82 });
    const { onRestore } = setup({ keepDisplayedProfile: true });
    await engine.start();
    expect(onRestore).not.toHaveBeenCalled();
    expect(readAccountCache(user.id).profile.weightKg).toBe(82);
    expect(api.writeCloudProfile).not.toHaveBeenCalled();
  });

  it('ignores a response that arrives after the account is closed', async () => {
    const response = Promise.withResolvers();
    api.readCloudLooks.mockReturnValue(response.promise);
    const { onRestore, onChange } = setup();
    const started = engine.start();
    engine.stop();
    response.resolve([{ ...cloudLookBody(look), id: 'cloud-look' }]);
    await started;
    expect(onRestore).not.toHaveBeenCalled();
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(readAccountCache(user.id).looks).toEqual([]);
  });

  it('uses tab-scoped sessions and releases an expired authorization', async () => {
    storeSession(session);
    expect(readSession()).toEqual(session);
    expect(Object.values(localStorage)).not.toContain(JSON.stringify(session));
    api.readCloudLooks.mockRejectedValue({ status: 401 });
    const { onExpired } = setup();
    await engine.start();
    expect(onExpired).toHaveBeenCalledTimes(1);
    storeSession(null);
    expect(readSession()).toBeNull();
  });
});
