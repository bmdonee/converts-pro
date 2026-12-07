'use client';

import React, {useEffect, useState} from 'react';
import {Lock, ShieldCheck} from 'lucide-react';
import {useAppContext} from '@/components/providers/AppContext';

export default function DedicatedAdminLoginRoutePage() {
  const {addToast} = useAppContext();
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loggingIn, setLoggingIn] = useState(false);
  const [checkingExisting, setCheckingExisting] = useState(true);

  useEffect(() => {
    let active = true;
    fetch('/api/v1/admin-auth/session', {
      credentials: 'include',
      cache: 'no-store',
    })
      .then((res) => {
        if (res.ok && active) {
          window.location.replace('/adminsecpanel109327736');
        } else if (active) {
          setCheckingExisting(false);
        }
      })
      .catch(() => {
        if (active) setCheckingExisting(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleAdminSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    setLoggingIn(true);

    try {
      const res = await fetch('/api/v1/admin-auth/login', {
        method: 'POST',
        credentials: 'include',
        cache: 'no-store',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          email: loginEmail.trim(),
          password: loginPassword,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json?.error?.message || 'Invalid administrator credentials.');
      }

      if (typeof window !== 'undefined') {
        sessionStorage.setItem('fc_admin_active', '1');
      }
      addToast({title: 'Authenticated to Super Admin Security Portal', tone: 'success'});
      // Replace history entry so Back button does not loop back to login form
      window.location.replace('/adminsecpanel109327736');
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : 'Invalid administrator credentials.');
      setLoggingIn(false);
    }
  };

  if (checkingExisting) {
    return (
      <div className="flex min-h-screen w-full items-center justify-center bg-paper p-6">
        <div className="cut max-w-md p-8 text-center text-xs text-muted">
          Checking security session…
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen w-full items-center justify-center bg-paper p-4">
      <div className="w-full max-w-md">
        <div className="cut p-6 sm:p-8">
          <div className="flex items-center gap-2.5 border-b border-rule pb-4">
            <div className="flex h-9 w-9 items-center justify-center rounded-[4px] bg-graphite text-graphite-ink">
              <Lock className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <p className="mono text-[11px] font-semibold uppercase tracking-wider text-accent-deep">
                Restricted Security Gate
              </p>
              <h1 className="text-lg font-bold text-ink">Super Admin Operations Sign-In</h1>
            </div>
          </div>

          <p className="mt-3 text-xs leading-relaxed text-ink-2">
            Authorized administrators only. All login attempts and session actions are recorded in the immutable security audit log.
          </p>

          <form onSubmit={handleAdminSignIn} className="mt-5 space-y-4">
            {loginError ? (
              <div role="alert" className="panel-error px-3 py-2.5 text-xs text-error">
                {loginError}
              </div>
            ) : null}

            <div>
              <label htmlFor="sec-admin-email" className="label mb-1 block">
                Administrator Email
              </label>
              <input
                id="sec-admin-email"
                type="email"
                required
                autoComplete="username"
                value={loginEmail}
                onChange={(e) => setLoginEmail(e.target.value)}
                placeholder="admin@fileconvert.app"
                className="field"
              />
            </div>

            <div>
              <label htmlFor="sec-admin-password" className="label mb-1 block">
                Security Password
              </label>
              <input
                id="sec-admin-password"
                type="password"
                required
                minLength={8}
                autoComplete="current-password"
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                placeholder="Enter administrator password"
                className="field"
              />
            </div>

            <button type="submit" disabled={loggingIn} className="key key-primary w-full">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              <span>{loggingIn ? 'Authenticating…' : 'Authenticate to Security Portal'}</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}