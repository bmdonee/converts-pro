'use client';

import React, {useEffect, useState} from 'react';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {ArrowLeft, Lock, LogOut, Save, Shield, Trash2} from 'lucide-react';
import {COUNTRY_DIAL_CODES} from '@/components/auth/AuthWidgets';
import {useAppContext} from '@/components/providers/AppContext';
import {Breadcrumbs} from '@/components/shell/Breadcrumbs';
import {PageContainer} from '@/components/shell/PageContainer';
import {ConfirmationDialog} from '@/components/ui/ConfirmationDialog';

export default function AccountSettingsPage() {
  const router = useRouter();
  const {api, me, refreshMe, refreshUsage, addToast} = useAppContext();

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [company, setCompany] = useState('');
  const [countryCode, setCountryCode] = useState('+971');
  const [mobileNumber, setMobileNumber] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);

  const [overrideStrip, setOverrideStrip] = useState<boolean | null>(null);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);

  useEffect(() => {
    if (me) {
      setFirstName(me.firstName || '');
      setLastName(me.lastName || '');
      setCompany(me.company || '');
      setCountryCode(me.countryCode || '+971');
      setMobileNumber(me.mobileNumber || '');
    }
  }, [me]);

  const stripDefault = overrideStrip ?? me?.defaultStripMetadata ?? true;

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firstName.trim() || !lastName.trim()) {
      setProfileError('First name and last name are required.');
      return;
    }
    if (!/^[\d\s-]{6,18}$/.test(mobileNumber.trim())) {
      setProfileError('Enter a valid mobile number (6 to 15 digits).');
      return;
    }
    setProfileError(null);
    setSavingProfile(true);
    try {
      await api.updateProfile?.({
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        company: company.trim() || null,
        countryCode,
        mobileNumber: mobileNumber.trim(),
      });
      await refreshMe();
      addToast({title: 'Profile updated successfully', tone: 'success'});
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : 'Could not update profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleTogglePrivacy = async (checked: boolean) => {
    setOverrideStrip(checked);
    await api.updatePreferences?.({defaultStripMetadata: checked});
    await refreshMe();
    addToast({
      title: 'Privacy preference updated',
      description: checked
        ? 'EXIF & GPS metadata stripping is enabled by default.'
        : 'Metadata preservation selected by default.',
      tone: 'success',
    });
  };

  const handleLogout = async () => {
    await api.mockLogout?.();
    await Promise.all([refreshMe(), refreshUsage()]);
    addToast({title: 'Signed out', tone: 'info'});
    router.push('/');
  };

  const handleMockDeleteAccount = async () => {
    await api.mockLogout?.();
    await Promise.all([refreshMe(), refreshUsage()]);
    setDeleteModalOpen(false);
    addToast({title: 'Session cleared', tone: 'info'});
    router.push('/');
  };

  return (
    <PageContainer className="py-6 sm:py-8">
      <Breadcrumbs
        items={[
          {name: 'Home', href: '/'},
          {name: 'Workspace', href: '/app'},
          {name: 'Settings', href: '/app/settings'},
        ]}
      />

      <div className="mt-3 max-w-2xl space-y-5">
        <header className="flex flex-wrap items-end justify-between gap-3 border-b border-rule pb-5">
          <div>
            <h1 className="text-[length:var(--text-display-s)] text-ink">Account and Privacy Settings</h1>
            <p className="mt-1.5 text-sm text-ink-2">
              Manage your personal profile details, authentication session, and default metadata privacy preferences.
            </p>
          </div>
          <Link href="/app" className="key key-sm key-ghost">
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Back to workspace</span>
          </Link>
        </header>

        {/* Profile Information & Editable Fields */}
        <section className="cut p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-rule pb-4">
            <div>
              <h2 className="text-base font-semibold text-ink">Profile information</h2>
              <p className="mt-0.5 text-xs text-muted">
                {me?.authenticated
                  ? `Signed in via ${me.authProvider === 'google' ? 'Google OAuth' : 'Email & Password'}`
                  : 'Guest session active (create an account to save profile details)'}
              </p>
            </div>
            {me?.authenticated ? (
              <button type="button" onClick={handleLogout} className="key key-sm key-quiet">
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Sign out</span>
              </button>
            ) : (
              <div className="flex gap-2">
                <Link href="/login" className="key key-sm key-quiet">
                  Sign in
                </Link>
                <Link href="/register" className="key key-sm key-primary">
                  Create account
                </Link>
              </div>
            )}
          </div>

          {me?.authenticated ? (
            <form onSubmit={handleSaveProfile} className="mt-5 space-y-4">
              {profileError ? (
                <div role="alert" className="panel-error px-3 py-2 text-xs text-error">
                  {profileError}
                </div>
              ) : null}

              {/* Read-Only Locked Email */}
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label htmlFor="profile-email-locked" className="label">
                    Email address (Locked)
                  </label>
                  <span className="inline-flex items-center gap-1 text-[11px] text-muted">
                    <Lock className="h-3 w-3" aria-hidden="true" />
                    <span>Cannot be changed</span>
                  </span>
                </div>
                <input
                  id="profile-email-locked"
                  type="email"
                  value={me.email || ''}
                  disabled
                  readOnly
                  className="field cursor-not-allowed bg-paper-2 text-muted opacity-80"
                />
              </div>

              {/* Editable First Name & Last Name */}
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="profile-first-name" className="label mb-1 block">
                    First name *
                  </label>
                  <input
                    id="profile-first-name"
                    type="text"
                    required
                    maxLength={80}
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    className="field"
                  />
                </div>
                <div>
                  <label htmlFor="profile-last-name" className="label mb-1 block">
                    Last name *
                  </label>
                  <input
                    id="profile-last-name"
                    type="text"
                    required
                    maxLength={80}
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    className="field"
                  />
                </div>
              </div>

              {/* Editable Company (Optional) */}
              <div>
                <label htmlFor="profile-company" className="label mb-1 block">
                  Company (optional)
                </label>
                <input
                  id="profile-company"
                  type="text"
                  maxLength={120}
                  value={company}
                  onChange={(e) => setCompany(e.target.value)}
                  placeholder="Company or organization"
                  className="field"
                />
              </div>

              {/* Editable Country Code & Mobile Number */}
              <div>
                <label htmlFor="profile-mobile" className="label mb-1 block">
                  Mobile number *
                </label>
                <div className="flex gap-2">
                  <select
                    id="profile-country-code"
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
                    id="profile-mobile"
                    type="tel"
                    required
                    value={mobileNumber}
                    onChange={(e) => setMobileNumber(e.target.value)}
                    placeholder="50 123 4567"
                    className="field mono flex-1"
                  />
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <button type="submit" disabled={savingProfile} className="key key-sm key-primary">
                  <Save className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{savingProfile ? 'Saving changes...' : 'Save profile changes'}</span>
                </button>
              </div>
            </form>
          ) : (
            <p className="mt-4 text-xs text-ink-2">
              You are currently browsing as an anonymous guest. Create a free account or sign in with Google to save your profile information and raise your daily task allowance.
            </p>
          )}
        </section>

        {/* Default Privacy Preference */}
        <section className="cut p-5 sm:p-6">
          <h2 className="text-base font-semibold text-ink">Default privacy preference</h2>
          <label className="mt-4 flex cursor-pointer items-start gap-3">
            <input
              type="checkbox"
              checked={stripDefault}
              onChange={(e) => handleTogglePrivacy(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-rule-2 accent-accent"
            />
            <div>
              <span className="inline-flex items-center gap-1.5 text-sm font-medium text-ink">
                <Shield className="h-4 w-4 text-success" aria-hidden="true" />
                <span>Auto-strip EXIF &amp; GPS camera metadata on image uploads</span>
              </span>
              <p className="mt-1 text-xs leading-relaxed text-ink-2">
                Recommended. Removes location tags and camera serial identifiers while keeping image orientation intact.
              </p>
            </div>
          </label>
        </section>

        {/* Danger Zone */}
        <section className="panel-error p-5 sm:p-6">
          <h2 className="text-base font-semibold text-error">Session &amp; account reset</h2>
          <p className="mt-1.5 text-sm text-ink-2">
            Sign out of your current session and clear local workspace state.
          </p>
          <button type="button" onClick={() => setDeleteModalOpen(true)} className="key key-sm key-danger mt-4">
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            <span>Clear session</span>
          </button>
        </section>
      </div>

      <ConfirmationDialog
        open={deleteModalOpen}
        title="Clear active session?"
        description="This signs you out of your current session and returns your browser to an anonymous guest session."
        confirmLabel="Clear session"
        destructive
        onConfirm={handleMockDeleteAccount}
        onCancel={() => setDeleteModalOpen(false)}
      />
    </PageContainer>
  );
}