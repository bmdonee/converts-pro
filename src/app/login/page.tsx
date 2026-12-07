'use client';

import React, {Suspense, useEffect, useState} from 'react';
import Link from 'next/link';
import {useRouter, useSearchParams} from 'next/navigation';
import {CheckCircle2, Info} from 'lucide-react';
import {UI_COPY} from '@/content/en';
import {FileConvertApiError} from '@/contracts/api';
import {GoogleAuthButton, SixDigitOtpVerifier} from '@/components/auth/AuthWidgets';
import {useAppContext} from '@/components/providers/AppContext';
import {Breadcrumbs} from '@/components/shell/Breadcrumbs';
import {PageContainer} from '@/components/shell/PageContainer';

function LoginFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const {api, refreshMe, refreshUsage, addToast} = useAppContext();

  const registeredFlag = searchParams.get('registered') === '1' || searchParams.get('verified') === '1';
  const resetFlag = searchParams.get('reset') === '1';
  const prefilledEmail = searchParams.get('email') || '';
  const oauthError = searchParams.get('error');

  const [email, setEmail] = useState(prefilledEmail);
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [pendingOtpEmail, setPendingOtpEmail] = useState<string | null>(null);

  useEffect(() => {
    if (prefilledEmail) setEmail(prefilledEmail);
  }, [prefilledEmail]);

  useEffect(() => {
    if (oauthError === 'google_not_configured') {
      setError(
        'Google OAuth is not configured yet. Add your GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in backend/.env to enable Google Gmail login.',
      );
    } else if (oauthError) {
      setError('Google sign-in could not be completed. Please try again or sign in with your email.');
    }
  }, [oauthError]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !email.includes('@')) {
      setError('Enter a valid email address.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      await api.mockLogin?.({email: email.trim(), password});
      await Promise.all([refreshMe(), refreshUsage()]);
      addToast({
        title: api.mode === 'live' ? 'Signed in successfully' : 'Signed in (Demo Mock Account)',
        tone: 'success',
      });
      router.push('/app');
    } catch (err) {
      if (err instanceof FileConvertApiError && err.details?.requiresOtpVerification) {
        setPendingOtpEmail(email.trim().toLowerCase());
      } else {
        setError(err instanceof Error ? err.message : 'Incorrect email or password.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto mt-4 max-w-md space-y-4">
      {api.mode === 'mock' ? (
        <div className="panel-warn flex items-start gap-2.5 p-3.5 text-xs leading-relaxed text-ink-2">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
          <p>{UI_COPY.mockNotice.authTag}</p>
        </div>
      ) : null}

      {registeredFlag ? (
        <div className="panel-ok flex items-start gap-2.5 p-3.5 text-xs leading-relaxed text-ink">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
          <p>
            <strong>Registration complete!</strong> Please sign in below with your email and password.
          </p>
        </div>
      ) : null}

      {resetFlag ? (
        <div className="panel-ok flex items-start gap-2.5 p-3.5 text-xs leading-relaxed text-ink">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
          <p>
            <strong>Password updated!</strong> Sign in below with your new password.
          </p>
        </div>
      ) : null}

      {pendingOtpEmail ? (
        <SixDigitOtpVerifier
          email={pendingOtpEmail}
          initialCooldownSeconds={0}
          initialResendsRemaining={3}
          onVerifiedSuccess={() => {
            setPendingOtpEmail(null);
            setError(null);
            addToast({title: 'Email verified! Click Sign in to continue.', tone: 'success'});
          }}
          onBackToEditEmail={() => setPendingOtpEmail(null)}
        />
      ) : (
      <div className="cut p-6 sm:p-8">
        <h1 className="text-[length:var(--text-title)] text-ink">Sign in</h1>
        <p className="mt-1.5 text-sm text-ink-2">
          Access your workspace, saved presets, or raise daily free tasks from 5 to 10.
        </p>

        <div className="mt-5">
          <GoogleAuthButton label="Continue with Google" />
        </div>

        <div className="my-5 flex items-center gap-3">
          <span className="hairline flex-1" aria-hidden="true" />
          <span className="label">Or sign in with email</span>
          <span className="hairline flex-1" aria-hidden="true" />
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {error ? (
            <div role="alert" className="panel-error px-3 py-2.5 text-xs text-error">
              {error}
            </div>
          ) : null}

          <div>
            <label htmlFor="login-email" className="label mb-1 block">
              Email address
            </label>
            <input
              id="login-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="field"
            />
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between">
              <label htmlFor="login-password" className="label">
                Password
              </label>
              <Link href="/forgot-password" className="link text-xs font-medium">
                Forgot password?
              </Link>
            </div>
            <input
              id="login-password"
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimum 8 characters"
              className="field"
            />
          </div>

          <button type="submit" disabled={submitting} className="key key-primary w-full">
            {submitting ? 'Signing in...' : api.mode === 'live' ? 'Sign in' : 'Sign in (Mock Demo)'}
          </button>
        </form>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-rule pt-4 text-xs text-ink-2">
          <Link href="/register" className="link font-medium">
            Create free account
          </Link>
          <Link href="/tools" className="link">
            Continue as guest
          </Link>
        </div>
      </div>
      )}
    </div>
  );
}

export default function LoginPage() {
  return (
    <PageContainer className="py-8">
      <Breadcrumbs
        items={[
          {name: 'Home', href: '/'},
          {name: 'Sign in', href: '/login'},
        ]}
      />
      <Suspense fallback={<div className="cut mx-auto mt-4 max-w-md p-6 text-sm text-muted">Loading sign-in…</div>}>
        <LoginFormContent />
      </Suspense>
    </PageContainer>
  );
}