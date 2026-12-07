'use client';

import React, {useState} from 'react';
import Link from 'next/link';
import {ArrowLeft, CheckCircle2, Mail} from 'lucide-react';
import {useAppContext} from '@/components/providers/AppContext';
import {Breadcrumbs} from '@/components/shell/Breadcrumbs';
import {PageContainer} from '@/components/shell/PageContainer';

export default function ForgotPasswordPage() {
  const {api} = useAppContext();
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<{message: string; devResetUrl?: string} | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !email.includes('@')) {
      setError('Enter a valid email address.');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const res = await api.forgotPassword?.(email.trim());
      setResult({
        message:
          res?.message || 'If an account exists for that email, a password reset link has been sent.',
        devResetUrl: res?.devResetUrl,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to process request.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <PageContainer className="py-8">
      <Breadcrumbs
        items={[
          {name: 'Home', href: '/'},
          {name: 'Sign in', href: '/login'},
          {name: 'Forgot password', href: '/forgot-password'},
        ]}
      />

      <div className="mx-auto mt-4 max-w-md">
        <div className="cut p-6 sm:p-8">
          <h1 className="text-[length:var(--text-title)] text-ink">Reset your password</h1>
          <p className="mt-1.5 text-sm text-ink-2">
            Enter the email address associated with your account and we will send a 30-minute password reset link.
          </p>

          {result ? (
            <div className="mt-6 space-y-4">
              <div className="panel-ok flex items-start gap-2.5 p-4 text-xs leading-relaxed text-ink">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
                <div>
                  <p className="font-semibold">Check your email</p>
                  <p className="mt-1 text-ink-2">{result.message}</p>
                </div>
              </div>

              {result.devResetUrl ? (
                <div className="panel-accent p-3.5 text-xs">
                  <p className="font-semibold text-ink">Local Dev Mode (RESEND_API_KEY not set):</p>
                  <p className="mt-1 text-ink-2">
                    Click below to open your generated password reset link directly:
                  </p>
                  <Link
                    href={result.devResetUrl}
                    className="key key-sm key-primary mt-2.5 inline-flex"
                  >
                    Open password reset link
                  </Link>
                </div>
              ) : null}

              <Link href="/login" className="key key-sm key-quiet w-full">
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Return to sign in</span>
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              {error ? (
                <div role="alert" className="panel-error px-3 py-2.5 text-xs text-error">
                  {error}
                </div>
              ) : null}

              <div>
                <label htmlFor="forgot-email" className="label mb-1 block">
                  Email address
                </label>
                <input
                  id="forgot-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="field"
                />
              </div>

              <button type="submit" disabled={submitting} className="key key-primary w-full">
                <Mail className="h-4 w-4" aria-hidden="true" />
                <span>{submitting ? 'Sending reset link...' : 'Send password reset link'}</span>
              </button>

              <div className="border-t border-rule pt-4 text-center text-xs">
                <Link href="/login" className="link inline-flex items-center gap-1 font-medium">
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Back to sign in</span>
                </Link>
              </div>
            </form>
          )}
        </div>
      </div>
    </PageContainer>
  );
}