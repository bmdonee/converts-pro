'use client';

import React, {Suspense, useState} from 'react';
import Link from 'next/link';
import {useRouter, useSearchParams} from 'next/navigation';
import {CheckCircle2, XCircle} from 'lucide-react';
import {PasswordStrengthMeter} from '@/components/auth/AuthWidgets';
import {useAppContext} from '@/components/providers/AppContext';
import {Breadcrumbs} from '@/components/shell/Breadcrumbs';
import {PageContainer} from '@/components/shell/PageContainer';

function ResetPasswordFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const {api, addToast} = useAppContext();

  const token = searchParams.get('token') || '';
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const passwordsEntered = password.length > 0 && confirmPassword.length > 0;
  const passwordsMatch = passwordsEntered && password === confirmPassword;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) {
      setError('Missing password reset token. Please request a new reset link.');
      return;
    }
    if (password.length < 8) {
      setError('New password must be at least 8 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('New password and Confirm password do not match.');
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      await api.resetPassword?.(token, password);
      addToast({title: 'Password updated! Please sign in.', tone: 'success'});
      router.push('/login?reset=1');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reset link is invalid or has expired.');
    } finally {
      setSubmitting(false);
    }
  };

  if (!token) {
    return (
      <div className="panel-error mx-auto mt-4 max-w-md p-6">
        <h1 className="text-base font-semibold text-error">Invalid or missing reset link</h1>
        <p className="mt-1.5 text-xs text-ink-2">
          This page requires a valid password reset token from your email link.
        </p>
        <Link href="/forgot-password" className="key key-sm key-primary mt-4 inline-flex">
          Request a new reset link
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto mt-4 max-w-md">
      <div className="cut p-6 sm:p-8">
        <h1 className="text-[length:var(--text-title)] text-ink">Choose a new password</h1>
        <p className="mt-1.5 text-sm text-ink-2">
          Enter your new password below. After saving, you will be redirected to sign in.
        </p>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          {error ? (
            <div role="alert" className="panel-error px-3 py-2.5 text-xs text-error">
              {error}
            </div>
          ) : null}

          <div>
            <label htmlFor="reset-new-password" className="label mb-1 block">
              New password *
            </label>
            <input
              id="reset-new-password"
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimum 8 characters"
              className="field"
            />
            <PasswordStrengthMeter password={password} />
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between">
              <label htmlFor="reset-confirm-password" className="label">
                Confirm new password *
              </label>
              {passwordsEntered ? (
                passwordsMatch ? (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-success">
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Passwords match</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-error">
                    <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Passwords do not match</span>
                  </span>
                )
              ) : null}
            </div>
            <input
              id="reset-confirm-password"
              type="password"
              required
              minLength={8}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Re-enter new password"
              className={`field ${
                passwordsEntered && !passwordsMatch ? 'border-error bg-error/5' : ''
              }`}
            />
          </div>

          <button
            type="submit"
            disabled={submitting || (passwordsEntered && !passwordsMatch)}
            className="key key-primary w-full"
          >
            {submitting ? 'Updating password...' : 'Save new password'}
          </button>
        </form>
      </div>
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <PageContainer className="py-8">
      <Breadcrumbs
        items={[
          {name: 'Home', href: '/'},
          {name: 'Sign in', href: '/login'},
          {name: 'Set new password', href: '/reset-password'},
        ]}
      />
      <Suspense fallback={<div className="cut mx-auto mt-4 max-w-md p-6 text-sm text-muted">Loading…</div>}>
        <ResetPasswordFormContent />
      </Suspense>
    </PageContainer>
  );
}