'use client';

import React, {useState} from 'react';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {CheckCircle2, Info, XCircle} from 'lucide-react';
import {UI_COPY} from '@/content/en';
import {
  COUNTRY_DIAL_CODES,
  GoogleAuthButton,
  PasswordStrengthMeter,
  SixDigitOtpVerifier,
} from '@/components/auth/AuthWidgets';
import {useAppContext} from '@/components/providers/AppContext';
import {Breadcrumbs} from '@/components/shell/Breadcrumbs';
import {PageContainer} from '@/components/shell/PageContainer';

export default function RegisterPage() {
  const router = useRouter();
  const {api, addToast} = useAppContext();

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [company, setCompany] = useState('');
  const [countryCode, setCountryCode] = useState('+1');
  const [mobileNumber, setMobileNumber] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [otpStep, setOtpStep] = useState<{
    email: string;
    cooldownSeconds: number;
    resendsRemaining: number;
    devOtpCode?: string;
  } | null>(null);

  const passwordsEntered = password.length > 0 && confirmPassword.length > 0;
  const passwordsMatch = passwordsEntered && password === confirmPassword;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!firstName.trim() || !lastName.trim()) {
      setError('First name and last name are required.');
      return;
    }
    if (!/^[\d\s-]{6,18}$/.test(mobileNumber.trim())) {
      setError('Enter a valid mobile number (6 to 15 digits).');
      return;
    }
    if (!email.trim() || !email.includes('@')) {
      setError('Enter a valid email address.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Password and Confirm Password do not match.');
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      const res = await api.mockRegister?.({
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        company: company.trim() || null,
        countryCode,
        mobileNumber: mobileNumber.trim(),
        email: email.trim(),
        password,
      });

      addToast({
        title: 'Verification code sent to your email',
        description: 'Enter the 6-digit code to activate your account.',
        tone: 'info',
      });
      setOtpStep({
        email: email.trim().toLowerCase(),
        cooldownSeconds: res?.cooldownSeconds ?? 30,
        resendsRemaining: res?.resendsRemaining ?? 3,
        devOtpCode: res?.devOtpCode,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create account.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <PageContainer className="py-8">
      <Breadcrumbs
        items={[
          {name: 'Home', href: '/'},
          {name: 'Create account', href: '/register'},
        ]}
      />

      <div className="mx-auto mt-4 max-w-xl space-y-4">
        {api.mode === 'mock' ? (
          <div className="panel-warn flex items-start gap-2.5 p-3.5 text-xs leading-relaxed text-ink-2">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
            <p>{UI_COPY.mockNotice.authTag}</p>
          </div>
        ) : null}

        {otpStep ? (
          <SixDigitOtpVerifier
            email={otpStep.email}
            initialCooldownSeconds={otpStep.cooldownSeconds}
            initialResendsRemaining={otpStep.resendsRemaining}
            initialDevOtpCode={otpStep.devOtpCode}
            onVerifiedSuccess={(verifiedEmail) => {
              router.push(`/login?verified=1&email=${encodeURIComponent(verifiedEmail)}`);
            }}
            onBackToEditEmail={() => setOtpStep(null)}
          />
        ) : (
        <div className="cut p-6 sm:p-8">
          <h1 className="text-[length:var(--text-title)] text-center mx-auto">Create free account.</h1>
          <p className="mt-1.5 text-sm text-ink-2">
            Free registration raises your daily allowance from 5 to 10 tasks, enables saved presets, and requires no credit card.
          </p>

          <div className="mt-5">
            <GoogleAuthButton label="Register or sign in with Google" />
          </div>

          <div className="my-5 flex items-center gap-3">
            <span className="hairline flex-1" aria-hidden="true" />
            <span className="label">Or register with email</span>
            <span className="hairline flex-1" aria-hidden="true" />
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {error ? (
              <div role="alert" className="panel-error px-3 py-2.5 text-xs text-error">
                {error}
              </div>
            ) : null}

            {/* First Name & Last Name */}
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="reg-first-name" className="label mb-1 block">
                  First name *
                </label>
                <input
                  id="reg-first-name"
                  type="text"
                  required
                  maxLength={80}
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  placeholder="John"
                  className="field"
                />
              </div>

              <div>
                <label htmlFor="reg-last-name" className="label mb-1 block">
                  Last name *
                </label>
                <input
                  id="reg-last-name"
                  type="text"
                  required
                  maxLength={80}
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  placeholder="Doe"
                  className="field"
                />
              </div>
            </div>

            {/* Company (Optional) & Email */}
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="reg-company" className="label mb-1 block">
                  Company (optional)
                </label>
                <input
                  id="reg-company"
                  type="text"
                  maxLength={120}
                  value={company}
                  onChange={(e) => setCompany(e.target.value)}
                  placeholder="Company or studio name"
                  className="field"
                />
              </div>

              <div>
                <label htmlFor="reg-email" className="label mb-1 block">
                  Email address *
                </label>
                <input
                  id="reg-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="field"
                />
              </div>
            </div>

            {/* Mobile Number with Country Code Selector */}
            <div>
              <label htmlFor="reg-mobile" className="label mb-1 block">
                Mobile number *
              </label>
              <div className="flex gap-2">
                <select
                  id="reg-country-code"
                  aria-label="Country dialing code"
                  value={countryCode}
                  onChange={(e) => setCountryCode(e.target.value)}
                  className="field mono w-44 shrink-0 text-xs"
                >
                  {COUNTRY_DIAL_CODES.map((c) => (
                    <option key={`${c.iso}-${c.code}`} value={c.code}>
                      {c.iso} ({c.code}) — {c.country}
                    </option>
                  ))}
                </select>
                <input
                  id="reg-mobile"
                  type="tel"
                  required
                  value={mobileNumber}
                  onChange={(e) => setMobileNumber(e.target.value)}
                  placeholder="202 555 0123"
                  className="field mono flex-1"
                />
              </div>
            </div>

            {/* Password + Animated Strength Meter */}
            <div>
              <label htmlFor="reg-password" className="label mb-1 block">
                Password *
              </label>
              <input
                id="reg-password"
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

            {/* Confirm Password with Live Match Validator */}
            <div>
              <div className="mb-1 flex items-center justify-between">
                <label htmlFor="reg-confirm-password" className="label">
                  Confirm password *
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
                id="reg-confirm-password"
                type="password"
                required
                minLength={8}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter your password"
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
              {submitting ? 'Creating account...' : 'Create free account'}
            </button>
          </form>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-rule pt-4 text-xs text-ink-2">
            <Link href="/login" className="link font-medium">
              Already have an account? Sign in
            </Link>
            <Link href="/tools" className="link">
              Skip and use as guest
            </Link>
          </div>
        </div>
        )}
      </div>
    </PageContainer>
  );
}