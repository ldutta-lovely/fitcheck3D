import { createCloudLook, deleteCloudLook, readCloudLooks, readCloudProfile, writeCloudProfile } from './accountApi';
import { cloudLookBody, fromCloudLook, normalizeProfile, readAccountCache, storeAccountCache } from './accountStorage';

const bodyKey = look => JSON.stringify(cloudLookBody(look));

export function createCloudSync(session, initialProfile, { onChange, onRestore, onExpired, keepDisplayedProfile = false }) {
  const controller = new AbortController();
  const options = { token: session.token, signal: controller.signal };
  const owner = session.user.id;
  let data = readAccountCache(owner);
  let shownProfile = normalizeProfile(initialProfile);
  let status = 'syncing';
  let stored = true;
  let busy = false;
  let again = false;
  let needsPull = true;
  let sharedPreview = keepDisplayedProfile;
  let timer;

  function publish() {
    if (controller.signal.aborted) return;
    onChange({ status, stored, looks: data.looks.filter(look => !look.discarded) });
  }

  function update(patch) {
    if (controller.signal.aborted) return;
    data = { ...data, ...patch };
    stored = storeAccountCache(owner, data);
    publish();
  }

  function restore(profile) {
    if (sharedPreview) return;
    shownProfile = normalizeProfile(profile);
    onRestore(shownProfile);
  }

  async function pull() {
    const [profile, looks] = await Promise.all([readCloudProfile(options), readCloudLooks(options)]);
    if (controller.signal.aborted) return;

    const known = new Map(data.looks.filter(look => !look.pending).map(look => [look.id, look]));
    const pending = new Map(data.looks.filter(look => look.pending).map(look => [bodyKey(look), look]));
    const deleted = new Set(data.deleted);
    const reconciled = [];
    for (const remote of looks) {
      if (deleted.has(remote.id)) continue;
      const key = bodyKey(remote);
      const queued = pending.get(key);
      pending.delete(key);
      if (queued?.discarded && !known.has(remote.id)) deleted.add(remote.id);
      else reconciled.push(fromCloudLook(remote, known.get(remote.id) ?? queued));
    }

    const remoteProfile = profile && normalizeProfile(profile);
    if (remoteProfile && !data.profileDirty) restore(remoteProfile);
    update({
      profile: data.profileDirty ? data.profile : remoteProfile ?? (sharedPreview ? null : shownProfile),
      profileId: profile?.id ?? null,
      profileDirty: data.profileDirty || (!profile && !sharedPreview),
      looks: [...pending.values()].filter(look => !look.discarded).concat(reconciled),
      deleted: [...deleted],
    });
  }

  async function push() {
    if (data.profileDirty) {
      const profile = data.profile;
      const saved = await writeCloudProfile(data.profileId, { ...profile, isDefault: true }, options);
      update({ profileId: saved.id, profileDirty: profile !== data.profile });
    }
    for (const queued of data.looks.filter(look => look.pending)) {
      if (controller.signal.aborted) return;
      const current = data.looks.find(look => look.id === queued.id);
      if (!current || current.discarded) continue;
      update({ looks: data.looks.map(look => look.id === current.id ? { ...look, attempted: true } : look) });
      const saved = await createCloudLook(cloudLookBody(current), options);
      const discarded = data.looks.find(look => look.id === current.id)?.discarded;
      update({
        looks: discarded ? data.looks.filter(look => look.id !== current.id)
          : data.looks.map(look => look.id === current.id ? fromCloudLook(saved, current) : look),
        deleted: discarded ? [...data.deleted, saved.id] : data.deleted,
      });
    }
    for (const id of data.deleted) {
      if (controller.signal.aborted) return;
      await deleteCloudLook(id, options);
      update({ deleted: data.deleted.filter(entry => entry !== id) });
    }
  }

  async function sync() {
    if (controller.signal.aborted) return;
    window.clearTimeout(timer);
    if (busy) {
      again = true;
      return;
    }
    if (session.expiresAt <= Date.now()) {
      onExpired();
      return;
    }

    busy = true;
    status = 'syncing';
    publish();
    try {
      if (needsPull) {
        needsPull = false;
        await pull();
      }
      if (controller.signal.aborted) return;
      await push();
      status = 'synced';
    } catch (error) {
      if (controller.signal.aborted) return;
      if (error.status === 401) {
        onExpired();
        return;
      }
      needsPull = true;
      again = false;
      status = 'paused';
    } finally {
      busy = false;
      publish();
      if (again && status === 'synced') {
        again = false;
        void sync();
      }
    }
  }

  function refresh() {
    needsPull = true;
    return sync();
  }

  return {
    start() {
      if (data.profile) restore(data.profile);
      return sync();
    },
    stop() {
      window.clearTimeout(timer);
      controller.abort();
    },
    refresh,
    observe(profile) {
      const next = normalizeProfile(profile);
      if (JSON.stringify(next) === JSON.stringify(shownProfile)) return;
      sharedPreview = false;
      shownProfile = next;
      status = 'syncing';
      update({ profile: next, profileDirty: true });
      window.clearTimeout(timer);
      timer = window.setTimeout(sync, 650);
    },
    add(looks) {
      const signatures = new Set(data.looks.filter(look => !look.discarded).map(bodyKey));
      const additions = [];
      for (const look of looks) {
        const signature = bodyKey(look);
        if (signatures.has(signature)) continue;
        signatures.add(signature);
        const key = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
        additions.push({ ...look, id: `pending-${key}`, pending: true });
      }
      if (!additions.length) return { added: 0, stored };
      update({ looks: additions.concat(data.looks) });
      void sync();
      return { added: additions.length, stored };
    },
    remove(id) {
      const selected = data.looks.find(look => look.id === id);
      if (!selected) return;
      const looks = selected.pending && selected.attempted
        ? data.looks.map(look => look.id === id ? { ...look, discarded: true } : look)
        : data.looks.filter(look => look.id !== id);
      update({ looks, deleted: selected.pending ? data.deleted : [...data.deleted, id] });
      void sync();
    },
  };
}
