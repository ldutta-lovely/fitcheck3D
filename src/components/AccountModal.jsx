import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import ModalSurface from './ModalSurface';
import { authenticate } from '../utils/accountApi';

const fieldClass = 'mt-1 w-full rounded-lg border border-[#dfd8cc] bg-white px-3 py-2 text-base text-[#1a1917]';
const buttonClass = 'min-h-11 rounded-xl border border-[#dfd8cc] px-3 py-2 text-sm font-semibold text-[#1a1917] hover:border-[#1a1917] disabled:opacity-50';
const syncLabels = {
  syncing: 'Syncing your profile and looks…',
  synced: 'Profile and looks synced.',
  paused: 'Sync paused. Use Sync now to retry.',
};

export default function AccountModal({ account, onClose }) {
  const [register, setRegister] = useState(false);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState('');
  const requestRef = useRef(null);
  const closeRef = useRef(null);
  useEffect(() => () => requestRef.current?.abort(), []);
  useEffect(() => {
    if (account.user) closeRef.current?.focus();
  }, [account.user]);

  async function submit(event) {
    event.preventDefault();
    if (requestRef.current) return;
    const controller = new AbortController();
    requestRef.current = controller;
    setPending(true);
    setError('');
    try {
      const fields = Object.fromEntries(new FormData(event.currentTarget));
      const session = await authenticate(register ? 'register' : 'login', fields, controller.signal);
      if (controller.signal.aborted) return;
      account.signIn(session);
    } catch (failure) {
      if (!controller.signal.aborted) {
        setError(failure.status ? failure.message : 'The account service is unavailable. Try again when you’re online.');
      }
    } finally {
      requestRef.current = null;
      if (!controller.signal.aborted) setPending(false);
    }
  }

  return (
    <ModalSurface label="FitCheck account" className="flex items-center justify-center p-3 sm:p-5" onDismiss={onClose}>
      <section className="relative max-h-[85dvh] w-full max-w-sm overflow-y-auto rounded-2xl bg-[#fdfcfa] p-5 shadow-xl">
        <button
          ref={closeRef} type="button" aria-label="Close account" data-initial-focus onClick={onClose}
          className="absolute right-3 top-3 inline-flex h-11 w-11 items-center justify-center rounded-full hover:bg-[#f4efe7]"
        >
          <X aria-hidden="true" className="h-5 w-5" />
        </button>
        <h2 className="pr-12 font-display text-2xl text-[#1a1917]">{account.user ? 'Your account' : register ? 'Create an account' : 'Sign in'}</h2>
        {account.user ? (
          <div className="mt-4 space-y-3 text-sm text-[#5b554c]">
            <p className="break-words"><strong>{account.user.name}</strong><br />{account.user.email}</p>
            <p role="status">{syncLabels[account.status]}</p>
            {!account.stored && <p role="alert">Browser storage is unavailable. Unsynced changes are only available in this tab.</p>}
            <p>Uploaded photos stay on this device. You can import looks saved before you signed in.</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={account.refresh} disabled={account.status === 'syncing'} className={buttonClass}>Sync now</button>
              {account.importCount > 0 && (
                <button type="button" className={buttonClass} onClick={() => {
                  const result = account.importLooks();
                  if (!result) setNotice('Account is still loading. Try importing again.');
                  else setNotice(result.added ? 'Browser looks added to your account sync.' : 'Your browser looks are already in your account.');
                }}>Import browser looks</button>
              )}
              <button type="button" className={buttonClass} onClick={() => { account.signOut(); onClose(); }}>Sign out</button>
            </div>
            {notice && <p role="status">{notice}</p>}
          </div>
        ) : (
          <form onSubmit={submit} className="mt-3 space-y-3 text-sm text-[#5b554c]">
            <p>Sync your body profile and saved looks across devices. A new account starts with your current body profile. You can import browser looks after sign-in.</p>
            {account.expired && <p role="status">Your session expired. Sign in to resume sync.</p>}
            {register && (
              <label className="block font-semibold">Name
                <input name="name" required minLength={2} maxLength={80} autoComplete="name" className={fieldClass} />
              </label>
            )}
            <label className="block font-semibold">Email
              <input type="email" name="email" required maxLength={160} autoComplete="username" className={fieldClass} />
            </label>
            <label className="block font-semibold">Password
              <input type="password" name="password" required minLength={register ? 8 : undefined} maxLength={128}
                autoComplete={register ? 'new-password' : 'current-password'} className={fieldClass} />
            </label>
            {error && <p role="alert" className="text-[#a13d22]">{error}</p>}
            <div className="flex flex-wrap gap-2">
              <button type="submit" disabled={pending} className={`${buttonClass} bg-[#f4efe7]`}>
                {pending ? 'Please wait…' : register ? 'Create account' : 'Sign in'}
              </button>
              <button type="button" disabled={pending} className={buttonClass} onClick={() => { setRegister(value => !value); setError(''); }}>
                {register ? 'Use existing account' : 'Create an account'}
              </button>
            </div>
          </form>
        )}
      </section>
    </ModalSurface>
  );
}
