import { useCallback, useEffect, useRef, useState } from 'react';
import { loadBodyProfile, loadSavedLooks, saveBodyProfile, saveLook, deleteLook } from './affiliate';
import { normalizeProfile, readSession, storeSession } from './accountStorage';
import { createCloudSync } from './cloudSync';

export function useCloudAccount(profile, restoreProfile, fromShare = false) {
  const [session, setSession] = useState(readSession);
  const initialSession = useRef(session);
  const [guestLooks, setGuestLooks] = useState(loadSavedLooks);
  const [view, setView] = useState(null);
  const [expired, setExpired] = useState(false);
  const syncRef = useRef(null);
  const currentProfile = useRef(profile);

  const signOut = useCallback(() => {
    syncRef.current?.stop();
    syncRef.current = null;
    storeSession(null);
    setSession(null);
    setView(null);
    restoreProfile(normalizeProfile(loadBodyProfile() ?? {}), true);
  }, [restoreProfile]);

  useEffect(() => {
    currentProfile.current = profile;
    if (!session) saveBodyProfile(profile);
    else syncRef.current?.observe(profile);
  }, [profile, session]);

  useEffect(() => {
    if (!session) return;
    const handleExpiry = () => {
      setExpired(true);
      signOut();
    };
    const engine = createCloudSync(session, currentProfile.current, {
      onChange: state => setView({ ...state, owner: session.user.id }),
      onRestore: restoreProfile,
      onExpired: handleExpiry,
      keepDisplayedProfile: fromShare && session === initialSession.current,
    });
    syncRef.current = engine;
    void engine.start();
    window.addEventListener('online', engine.refresh);
    const expiry = window.setTimeout(handleExpiry, Math.max(0, session.expiresAt - Date.now()));
    return () => {
      window.removeEventListener('online', engine.refresh);
      window.clearTimeout(expiry);
      engine.stop();
      if (syncRef.current === engine) syncRef.current = null;
    };
  }, [session, restoreProfile, signOut, fromShare]);

  const cloudView = session && view?.owner === session.user.id ? view : null;
  return {
    user: session?.user ?? null,
    expired,
    status: cloudView?.status ?? 'syncing',
    stored: cloudView?.stored ?? true,
    looks: session ? cloudView?.looks ?? [] : guestLooks,
    importCount: guestLooks.length,
    signIn(next) {
      storeSession(next);
      setExpired(false);
      setSession(next);
    },
    signOut,
    refresh: () => syncRef.current?.refresh(),
    importLooks: () => syncRef.current?.add(guestLooks),
    saveLook(look) {
      if (session) return syncRef.current?.add([look]);
      const result = saveLook(look);
      setGuestLooks(result.looks);
      return result;
    },
    deleteLook(id) {
      if (session) syncRef.current?.remove(id);
      else setGuestLooks(deleteLook(id));
    },
  };
}
