import { useEffect, useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { Zap, LockKeyhole } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { supabase } from '@/integrations/supabase/client';
import { getWorkspace } from '@/lib/leads.functions';
import { Workspace } from './workspace';

const OWNER_EMAIL = 'info@sperinservices.co.uk';
type RecoveryMode = 'none' | 'request' | 'set';

export function OwnerPage({ view }: { view: 'leads' | 'sent' | 'setup' }) {
  const [ready, setReady] = useState(false);
  const [owner, setOwner] = useState(false);
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [recoveryMode, setRecoveryMode] = useState<RecoveryMode>('none');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const load = useServerFn(getWorkspace);

  useEffect(() => {
    let live = true;
    const recoveringFromLink = () =>
      typeof window !== 'undefined' &&
      (new URLSearchParams(window.location.search).get('recovery') === '1' ||
        new URLSearchParams(window.location.hash.replace(/^#/, '')).get('type') === 'recovery');

    if (recoveringFromLink()) setRecoveryMode('set');

    const check = async () => {
      const { data } = await supabase.auth.getSession();
      if (data.session && !recoveringFromLink()) {
        try {
          await load();
          if (live) setOwner(true);
        } catch {
          if (live) setError('Only the verified owner account can open this workspace.');
        }
      }
      if (live) setReady(true);
    };
    void check();

    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (!live) return;
      if (event === 'PASSWORD_RECOVERY') {
        setRecoveryMode('set');
        setOwner(false);
        setReady(true);
      }
      if (event === 'SIGNED_IN' && !recoveringFromLink()) void check();
      if (event === 'SIGNED_OUT') {
        setOwner(false);
        setReady(true);
      }
    });
    return () => {
      live = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  if (owner && recoveryMode === 'none') return <Workspace view={view} />;

  const requestReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(OWNER_EMAIL, {
        redirectTo: `${window.location.origin}/?recovery=1`,
      });
      if (resetError) throw resetError;
      setNotice(`If the owner account exists, a reset link has been sent to ${OWNER_EMAIL}. Please check the inbox and spam folder.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send the recovery email.');
    } finally {
      setBusy(false);
    }
  };

  const changePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    if (newPassword.length < 8) return setError('Choose a password of at least 8 characters.');
    if (newPassword !== confirmPassword) return setError('The passwords do not match.');
    setBusy(true);
    try {
      const { error: updateError } = await supabase.auth.updateUser({ password: newPassword });
      if (updateError) throw updateError;
      await supabase.auth.signOut();
      setPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setRecoveryMode('none');
      window.history.replaceState(null, '', '/');
      setNotice('Password updated. Sign in below with your new password.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update password. Request a fresh recovery link.');
    } finally {
      setBusy(false);
    }
  };

  const backToLogin = () => {
    setRecoveryMode('none');
    setError('');
    setNotice('');
    if (typeof window !== 'undefined' && window.location.search.includes('recovery=1')) {
      window.history.replaceState(null, '', '/');
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-background p-6">
      <div className="w-full max-w-sm">
        <Zap className="mb-8 size-10 text-primary" />
        <p className="mb-3 text-xs font-medium text-muted-foreground">SPERIN SERVICES · PRIVATE</p>
        <h1 className="text-3xl font-semibold">HaMuch Lead Assistant</h1>
        {!ready ? (
          <p className="mt-8">Checking access…</p>
        ) : recoveryMode === 'request' ? (
          <form className="mt-8 space-y-4" onSubmit={requestReset}>
            <p className="text-sm text-muted-foreground">Reset your owner password. We'll email a secure link to the existing business account.</p>
            <label className="block text-sm">Email
              <Input className="mt-2" value={OWNER_EMAIL} readOnly autoComplete="username" />
            </label>
            <Button className="w-full" disabled={busy}>{busy ? 'Sending…' : 'Email me a reset link'}</Button>
            <button type="button" className="text-sm underline" onClick={backToLogin}>Back to sign in</button>
          </form>
        ) : recoveryMode === 'set' ? (
          <form className="mt-8 space-y-4" onSubmit={changePassword}>
            <p className="text-sm text-muted-foreground">Enter a new password for your existing account.</p>
            <label className="block text-sm">New password
              <Input className="mt-2" type="password" autoComplete="new-password" value={newPassword} onChange={e => setNewPassword(e.target.value)} required minLength={8} />
            </label>
            <label className="block text-sm">Confirm new password
              <Input className="mt-2" type="password" autoComplete="new-password" value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} required minLength={8} />
            </label>
            <Button className="w-full" disabled={busy}>{busy ? 'Updating…' : 'Save new password'}</Button>
            <button type="button" className="text-sm underline" onClick={() => { setRecoveryMode('request'); setError(''); }}>Request a new link</button>
          </form>
        ) : (
          <>
            <p className="mt-4 text-sm text-muted-foreground">Owner sign-in</p>
            <form className="mt-8 space-y-4" onSubmit={async e => {
              e.preventDefault();
              setBusy(true);
              setError('');
              setNotice('');
              const { error: signInError } = await supabase.auth.signInWithPassword({ email: OWNER_EMAIL, password });
              if (signInError) setError(signInError.message);
              setBusy(false);
            }}>
              <label className="block text-sm">Email
                <Input className="mt-2" value={OWNER_EMAIL} readOnly autoComplete="username" />
              </label>
              <label className="block text-sm">Password
                <Input className="mt-2" type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} required />
              </label>
              <Button className="w-full" disabled={busy}><LockKeyhole />{busy ? 'Signing in…' : 'Sign in'}</Button>
            </form>
            <button type="button" className="mt-4 text-sm underline" onClick={() => { setRecoveryMode('request'); setError(''); setNotice(''); }}>Forgot password?</button>
          </>
        )}
        {error && <p role="alert" className="mt-4 text-sm text-destructive">{error}</p>}
        {notice && <p role="status" className="mt-4 text-sm text-muted-foreground">{notice}</p>}
      </div>
    </main>
  );
}
