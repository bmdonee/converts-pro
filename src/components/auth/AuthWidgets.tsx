'use client';

import React, {useEffect, useRef, useState} from 'react';
import {Check, CheckCircle2, Circle, Mail, RefreshCw, ShieldCheck} from 'lucide-react';
import {FileConvertApiError} from '@/contracts/api';
import {useAppContext} from '@/components/providers/AppContext';

export interface CountryDialCodeOption {
  code: string;
  country: string;
  iso: string;
}

export const COUNTRY_DIAL_CODES: CountryDialCodeOption[] = [
  { code: '+93', country: 'Afghanistan', iso: 'AF' },
  { code: '+355', country: 'Albania', iso: 'AL' },
  { code: '+213', country: 'Algeria', iso: 'DZ' },
  { code: '+376', country: 'Andorra', iso: 'AD' },
  { code: '+244', country: 'Angola', iso: 'AO' },
  { code: '+1-268', country: 'Antigua and Barbuda', iso: 'AG' },
  { code: '+54', country: 'Argentina', iso: 'AR' },
  { code: '+374', country: 'Armenia', iso: 'AM' },
  { code: '+61', country: 'Australia', iso: 'AU' },
  { code: '+43', country: 'Austria', iso: 'AT' },
  { code: '+994', country: 'Azerbaijan', iso: 'AZ' },
  { code: '+1-242', country: 'Bahamas', iso: 'BS' },
  { code: '+973', country: 'Bahrain', iso: 'BH' },
  { code: '+880', country: 'Bangladesh', iso: 'BD' },
  { code: '+1-246', country: 'Barbados', iso: 'BB' },
  { code: '+375', country: 'Belarus', iso: 'BY' },
  { code: '+32', country: 'Belgium', iso: 'BE' },
  { code: '+501', country: 'Belize', iso: 'BZ' },
  { code: '+229', country: 'Benin', iso: 'BJ' },
  { code: '+975', country: 'Bhutan', iso: 'BT' },
  { code: '+591', country: 'Bolivia', iso: 'BO' },
  { code: '+387', country: 'Bosnia and Herzegovina', iso: 'BA' },
  { code: '+267', country: 'Botswana', iso: 'BW' },
  { code: '+55', country: 'Brazil', iso: 'BR' },
  { code: '+673', country: 'Brunei', iso: 'BN' },
  { code: '+359', country: 'Bulgaria', iso: 'BG' },
  { code: '+226', country: 'Burkina Faso', iso: 'BF' },
  { code: '+257', country: 'Burundi', iso: 'BI' },
  { code: '+238', country: 'Cabo Verde', iso: 'CV' },
  { code: '+855', country: 'Cambodia', iso: 'KH' },
  { code: '+237', country: 'Cameroon', iso: 'CM' },
  { code: '+1', country: 'Canada', iso: 'CA' },
  { code: '+236', country: 'Central African Republic', iso: 'CF' },
  { code: '+235', country: 'Chad', iso: 'TD' },
  { code: '+56', country: 'Chile', iso: 'CL' },
  { code: '+86', country: 'China', iso: 'CN' },
  { code: '+57', country: 'Colombia', iso: 'CO' },
  { code: '+269', country: 'Comoros', iso: 'KM' },
  { code: '+242', country: 'Congo (Republic)', iso: 'CG' },
  { code: '+243', country: 'Congo (Democratic Republic)', iso: 'CD' },
  { code: '+506', country: 'Costa Rica', iso: 'CR' },
  { code: '+385', country: 'Croatia', iso: 'HR' },
  { code: '+53', country: 'Cuba', iso: 'CU' },
  { code: '+357', country: 'Cyprus', iso: 'CY' },
  { code: '+420', country: 'Czechia', iso: 'CZ' },
  { code: '+45', country: 'Denmark', iso: 'DK' },
  { code: '+253', country: 'Djibouti', iso: 'DJ' },
  { code: '+1-767', country: 'Dominica', iso: 'DM' },
  { code: '+1-809', country: 'Dominican Republic', iso: 'DO' },
  { code: '+593', country: 'Ecuador', iso: 'EC' },
  { code: '+20', country: 'Egypt', iso: 'EG' },
  { code: '+503', country: 'El Salvador', iso: 'SV' },
  { code: '+240', country: 'Equatorial Guinea', iso: 'GQ' },
  { code: '+291', country: 'Eritrea', iso: 'ER' },
  { code: '+372', country: 'Estonia', iso: 'EE' },
  { code: '+268', country: 'Eswatini', iso: 'SZ' },
  { code: '+251', country: 'Ethiopia', iso: 'ET' },
  { code: '+679', country: 'Fiji', iso: 'FJ' },
  { code: '+358', country: 'Finland', iso: 'FI' },
  { code: '+33', country: 'France', iso: 'FR' },
  { code: '+241', country: 'Gabon', iso: 'GA' },
  { code: '+220', country: 'Gambia', iso: 'GM' },
  { code: '+995', country: 'Georgia', iso: 'GE' },
  { code: '+49', country: 'Germany', iso: 'DE' },
  { code: '+233', country: 'Ghana', iso: 'GH' },
  { code: '+30', country: 'Greece', iso: 'GR' },
  { code: '+1-473', country: 'Grenada', iso: 'GD' },
  { code: '+502', country: 'Guatemala', iso: 'GT' },
  { code: '+224', country: 'Guinea', iso: 'GN' },
  { code: '+245', country: 'Guinea-Bissau', iso: 'GW' },
  { code: '+592', country: 'Guyana', iso: 'GY' },
  { code: '+509', country: 'Haiti', iso: 'HT' },
  { code: '+504', country: 'Honduras', iso: 'HN' },
  { code: '+36', country: 'Hungary', iso: 'HU' },
  { code: '+354', country: 'Iceland', iso: 'IS' },
  { code: '+91', country: 'India', iso: 'IN' },
  { code: '+62', country: 'Indonesia', iso: 'ID' },
  { code: '+98', country: 'Iran', iso: 'IR' },
  { code: '+964', country: 'Iraq', iso: 'IQ' },
  { code: '+353', country: 'Ireland', iso: 'IE' },
  { code: '+972', country: 'Israel', iso: 'IL' },
  { code: '+39', country: 'Italy', iso: 'IT' },
  { code: '+225', country: 'Ivory Coast', iso: 'CI' },
  { code: '+1-876', country: 'Jamaica', iso: 'JM' },
  { code: '+81', country: 'Japan', iso: 'JP' },
  { code: '+962', country: 'Jordan', iso: 'JO' },
  { code: '+7', country: 'Kazakhstan', iso: 'KZ' },
  { code: '+254', country: 'Kenya', iso: 'KE' },
  { code: '+686', country: 'Kiribati', iso: 'KI' },
  { code: '+965', country: 'Kuwait', iso: 'KW' },
  { code: '+996', country: 'Kyrgyzstan', iso: 'KG' },
  { code: '+856', country: 'Laos', iso: 'LA' },
  { code: '+371', country: 'Latvia', iso: 'LV' },
  { code: '+961', country: 'Lebanon', iso: 'LB' },
  { code: '+266', country: 'Lesotho', iso: 'LS' },
  { code: '+231', country: 'Liberia', iso: 'LR' },
  { code: '+218', country: 'Libya', iso: 'LY' },
  { code: '+423', country: 'Liechtenstein', iso: 'LI' },
  { code: '+370', country: 'Lithuania', iso: 'LT' },
  { code: '+352', country: 'Luxembourg', iso: 'LU' },
  { code: '+261', country: 'Madagascar', iso: 'MG' },
  { code: '+265', country: 'Malawi', iso: 'MW' },
  { code: '+60', country: 'Malaysia', iso: 'MY' },
  { code: '+960', country: 'Maldives', iso: 'MV' },
  { code: '+223', country: 'Mali', iso: 'ML' },
  { code: '+356', country: 'Malta', iso: 'MT' },
  { code: '+692', country: 'Marshall Islands', iso: 'MH' },
  { code: '+222', country: 'Mauritania', iso: 'MR' },
  { code: '+230', country: 'Mauritius', iso: 'MU' },
  { code: '+52', country: 'Mexico', iso: 'MX' },
  { code: '+691', country: 'Micronesia', iso: 'FM' },
  { code: '+373', country: 'Moldova', iso: 'MD' },
  { code: '+377', country: 'Monaco', iso: 'MC' },
  { code: '+976', country: 'Mongolia', iso: 'MN' },
  { code: '+382', country: 'Montenegro', iso: 'ME' },
  { code: '+212', country: 'Morocco', iso: 'MA' },
  { code: '+258', country: 'Mozambique', iso: 'MZ' },
  { code: '+95', country: 'Myanmar', iso: 'MM' },
  { code: '+264', country: 'Namibia', iso: 'NA' },
  { code: '+674', country: 'Nauru', iso: 'NR' },
  { code: '+977', country: 'Nepal', iso: 'NP' },
  { code: '+31', country: 'Netherlands', iso: 'NL' },
  { code: '+64', country: 'New Zealand', iso: 'NZ' },
  { code: '+505', country: 'Nicaragua', iso: 'NI' },
  { code: '+227', country: 'Niger', iso: 'NE' },
  { code: '+234', country: 'Nigeria', iso: 'NG' },
  { code: '+850', country: 'North Korea', iso: 'KP' },
  { code: '+389', country: 'North Macedonia', iso: 'MK' },
  { code: '+47', country: 'Norway', iso: 'NO' },
  { code: '+968', country: 'Oman', iso: 'OM' },
  { code: '+92', country: 'Pakistan', iso: 'PK' },
  { code: '+680', country: 'Palau', iso: 'PW' },
  { code: '+970', country: 'Palestine', iso: 'PS' },
  { code: '+507', country: 'Panama', iso: 'PA' },
  { code: '+675', country: 'Papua New Guinea', iso: 'PG' },
  { code: '+595', country: 'Paraguay', iso: 'PY' },
  { code: '+51', country: 'Peru', iso: 'PE' },
  { code: '+63', country: 'Philippines', iso: 'PH' },
  { code: '+48', country: 'Poland', iso: 'PL' },
  { code: '+351', country: 'Portugal', iso: 'PT' },
  { code: '+974', country: 'Qatar', iso: 'QA' },
  { code: '+40', country: 'Romania', iso: 'RO' },
  { code: '+7', country: 'Russia', iso: 'RU' },
  { code: '+250', country: 'Rwanda', iso: 'RW' },
  { code: '+1-869', country: 'Saint Kitts and Nevis', iso: 'KN' },
  { code: '+1-758', country: 'Saint Lucia', iso: 'LC' },
  { code: '+1-784', country: 'Saint Vincent and the Grenadines', iso: 'VC' },
  { code: '+685', country: 'Samoa', iso: 'WS' },
  { code: '+378', country: 'San Marino', iso: 'SM' },
  { code: '+239', country: 'Sao Tome and Principe', iso: 'ST' },
  { code: '+966', country: 'Saudi Arabia', iso: 'SA' },
  { code: '+221', country: 'Senegal', iso: 'SN' },
  { code: '+381', country: 'Serbia', iso: 'RS' },
  { code: '+248', country: 'Seychelles', iso: 'SC' },
  { code: '+232', country: 'Sierra Leone', iso: 'SL' },
  { code: '+65', country: 'Singapore', iso: 'SG' },
  { code: '+421', country: 'Slovakia', iso: 'SK' },
  { code: '+386', country: 'Slovenia', iso: 'SI' },
  { code: '+677', country: 'Solomon Islands', iso: 'SB' },
  { code: '+252', country: 'Somalia', iso: 'SO' },
  { code: '+27', country: 'South Africa', iso: 'ZA' },
  { code: '+82', country: 'South Korea', iso: 'KR' },
  { code: '+211', country: 'South Sudan', iso: 'SS' },
  { code: '+34', country: 'Spain', iso: 'ES' },
  { code: '+94', country: 'Sri Lanka', iso: 'LK' },
  { code: '+249', country: 'Sudan', iso: 'SD' },
  { code: '+597', country: 'Suriname', iso: 'SR' },
  { code: '+46', country: 'Sweden', iso: 'SE' },
  { code: '+41', country: 'Switzerland', iso: 'CH' },
  { code: '+963', country: 'Syria', iso: 'SY' },
  { code: '+992', country: 'Tajikistan', iso: 'TJ' },
  { code: '+255', country: 'Tanzania', iso: 'TZ' },
  { code: '+66', country: 'Thailand', iso: 'TH' },
  { code: '+670', country: 'Timor-Leste', iso: 'TL' },
  { code: '+228', country: 'Togo', iso: 'TG' },
  { code: '+676', country: 'Tonga', iso: 'TO' },
  { code: '+1-868', country: 'Trinidad and Tobago', iso: 'TT' },
  { code: '+216', country: 'Tunisia', iso: 'TN' },
  { code: '+90', country: 'Turkey', iso: 'TR' },
  { code: '+993', country: 'Turkmenistan', iso: 'TM' },
  { code: '+688', country: 'Tuvalu', iso: 'TV' },
  { code: '+256', country: 'Uganda', iso: 'UG' },
  { code: '+380', country: 'Ukraine', iso: 'UA' },
  { code: '+971', country: 'United Arab Emirates', iso: 'AE' },
  { code: '+44', country: 'United Kingdom', iso: 'GB' },
  { code: '+1', country: 'United States', iso: 'US' },
  { code: '+598', country: 'Uruguay', iso: 'UY' },
  { code: '+998', country: 'Uzbekistan', iso: 'UZ' },
  { code: '+678', country: 'Vanuatu', iso: 'VU' },
  { code: '+379', country: 'Vatican City', iso: 'VA' },
  { code: '+58', country: 'Venezuela', iso: 'VE' },
  { code: '+84', country: 'Vietnam', iso: 'VN' },
  { code: '+967', country: 'Yemen', iso: 'YE' },
  { code: '+260', country: 'Zambia', iso: 'ZM' },
  { code: '+263', country: 'Zimbabwe', iso: 'ZW' },
];

export function evaluatePasswordStrength(password: string) {
  const hasMinLength = password.length >= 8;
  const hasUpper = /[A-Z]/.test(password);
  const hasLower = /[a-z]/.test(password);
  const hasNumber = /\d/.test(password);
  const hasSpecial = /[^A-Za-z0-9]/.test(password);

  const checksPassed = [hasUpper, hasLower, hasNumber, hasSpecial].filter(Boolean).length;
  let score = 0;
  if (password.length > 0) {
    if (!hasMinLength) {
      score = 1;
    } else {
      score = Math.min(4, Math.max(1, checksPassed));
    }
  }

  const labels = ['Enter a password', 'Weak', 'Fair', 'Good', 'Strong'] as const;
  const barColors = [
    'bg-rule',
    'bg-error',
    'bg-warning',
    'bg-accent',
    'bg-success',
  ] as const;
  const textColors = [
    'text-muted',
    'text-error',
    'text-warning',
    'text-accent-deep',
    'text-success',
  ] as const;

  return {
    score,
    label: labels[score],
    barColor: barColors[score],
    textColor: textColors[score],
    hasMinLength,
    hasUpper,
    hasLower,
    hasNumber,
    hasSpecial,
  };
}

export function PasswordStrengthMeter({password}: {password: string}) {
  const stats = evaluatePasswordStrength(password);

  const hints = [
    {label: '8+ chars (Required)', met: stats.hasMinLength},
    {label: 'Capital letter (A-Z)', met: stats.hasUpper},
    {label: 'Small letter (a-z)', met: stats.hasLower},
    {label: 'Number (0-9)', met: stats.hasNumber},
    {label: 'Symbol (!@#$)', met: stats.hasSpecial},
  ];

  return (
    <div className="mt-2.5 space-y-2 rounded-[6px] border border-rule bg-paper-2 p-3">
      <div className="flex items-center justify-between text-xs">
        <span className="label">Password strength</span>
        <span className={`mono font-semibold transition-colors duration-300 ${stats.textColor}`}>
          {stats.label}
        </span>
      </div>

      {/* Animated 4-segment strength bar */}
      <div className="grid grid-cols-4 gap-1.5" aria-hidden="true">
        {[1, 2, 3, 4].map((level) => {
          const active = stats.score >= level;
          return (
            <div key={level} className="h-1.5 w-full overflow-hidden rounded-full bg-rule">
              <div
                className={`h-full rounded-full transition-all duration-300 ease-out ${
                  active ? stats.barColor : 'bg-transparent'
                }`}
                style={{width: active ? '100%' : '0%'}}
              />
            </div>
          );
        })}
      </div>

      <p className="text-[11px] text-muted">
        Recommended pattern (uppercase, lowercase, number, and symbol) for stronger security—only 8+ characters is obligatory.
      </p>

      <div className="flex flex-wrap gap-1.5 pt-0.5">
        {hints.map((h) => (
          <span
            key={h.label}
            className={`inline-flex items-center gap-1 rounded-[4px] border px-2 py-0.5 text-[11px] transition-all duration-200 ${
              h.met
                ? 'border-[color-mix(in_oklab,var(--color-success)_35%,var(--color-paper))] bg-[color-mix(in_oklab,var(--color-success)_10%,var(--color-paper))] font-medium text-ink'
                : 'border-rule bg-paper text-muted'
            }`}
          >
            {h.met ? (
              <Check className="h-3 w-3 text-success" aria-hidden="true" />
            ) : (
              <Circle className="h-2.5 w-2.5 text-rule-2" aria-hidden="true" />
            )}
            <span>{h.label}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

export function GoogleAuthButton({label = 'Continue with Google'}: {label?: string}) {
  return (
    <a
      href="/api/v1/auth/google/start"
      className="key key-quiet flex w-full items-center justify-center gap-2.5 py-2.5 text-sm font-medium"
    >
      <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
        <path
          fill="#4285F4"
          d="M23.745 12.27c0-.74-.06-1.47-.19-2.18H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.06Z"
        />
        <path
          fill="#34A853"
          d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
        />
        <path
          fill="#FBBC05"
          d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
        />
        <path
          fill="#EA4335"
          d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
        />
      </svg>
      <span>{label}</span>
    </a>
  );
}

interface SixDigitOtpVerifierProps {
  email: string;
  initialCooldownSeconds?: number;
  initialResendsRemaining?: number;
  initialDevOtpCode?: string;
  onVerifiedSuccess: (email: string) => void;
  onBackToEditEmail?: () => void;
}

export function SixDigitOtpVerifier({
  email,
  initialCooldownSeconds = 30,
  initialResendsRemaining = 3,
  initialDevOtpCode,
  onVerifiedSuccess,
  onBackToEditEmail,
}: SixDigitOtpVerifierProps) {
  const {api, addToast} = useAppContext();
  const [digits, setDigits] = useState<string[]>(['', '', '', '', '', '']);
  const [cooldown, setCooldown] = useState(initialCooldownSeconds);
  const [resendsRemaining, setResendsRemaining] = useState(initialResendsRemaining);
  const [devOtpHint, setDevOtpHint] = useState<string | undefined>(initialDevOtpCode);
  const [verifying, setVerifying] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);

  // 30-Second Countdown Interval
  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => {
      setCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  useEffect(() => {
    setTimeout(() => inputRefs.current[0]?.focus(), 30);
  }, []);

  const handleDigitChange = (index: number, rawValue: string) => {
    const cleaned = rawValue.replace(/\D/g, '');
    if (!cleaned) {
      const next = [...digits];
      next[index] = '';
      setDigits(next);
      return;
    }

    // Handle multi-digit typing or mobile autocomplete
    if (cleaned.length > 1) {
      const chars = cleaned.slice(0, 6).split('');
      const next = [...digits];
      chars.forEach((ch, idx) => {
        if (index + idx < 6) next[index + idx] = ch;
      });
      setDigits(next);
      const focusIdx = Math.min(5, index + chars.length);
      inputRefs.current[focusIdx]?.focus();
      return;
    }

    const next = [...digits];
    next[index] = cleaned;
    setDigits(next);

    if (index < 5) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !digits[index] && index > 0) {
      inputRefs.current[index - 1]?.focus();
    } else if (e.key === 'ArrowLeft' && index > 0) {
      inputRefs.current[index - 1]?.focus();
    } else if (e.key === 'ArrowRight' && index < 5) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (!pasted) return;
    e.preventDefault();
    const next = ['', '', '', '', '', ''];
    for (let i = 0; i < pasted.length; i++) {
      next[i] = pasted[i];
    }
    setDigits(next);
    inputRefs.current[Math.min(5, pasted.length - 1)]?.focus();
  };

  const fullCode = digits.join('');

  const handleVerifySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (fullCode.length !== 6) {
      setError('Please enter all 6 digits of your verification code.');
      return;
    }
    setError(null);
    setVerifying(true);
    try {
      await api.verifyOtp?.(email, fullCode);
      addToast({
        title: 'Email verified!',
        description: 'Your account is now active. Please sign in.',
        tone: 'success',
      });
      onVerifiedSuccess(email);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Incorrect or expired verification code.');
    } finally {
      setVerifying(false);
    }
  };

  const handleResendCode = async () => {
    if (cooldown > 0 || resendsRemaining <= 0 || resending) return;
    setError(null);
    setInfoMsg(null);
    setResending(true);
    try {
      const res = await api.resendOtp?.(email);
      if (res) {
        setCooldown(res.cooldownSeconds ?? 30);
        setResendsRemaining(res.resendsRemaining ?? Math.max(0, resendsRemaining - 1));
        if (res.devOtpCode) setDevOtpHint(res.devOtpCode);
        setInfoMsg(res.message);
        setDigits(['', '', '', '', '', '']);
        inputRefs.current[0]?.focus();
        addToast({title: 'New verification code sent', description: res.message, tone: 'info'});
      }
    } catch (err) {
      if (err instanceof FileConvertApiError && err.details) {
        if (typeof err.details.cooldownSeconds === 'number') {
          setCooldown(err.details.cooldownSeconds);
        }
        if (typeof err.details.resendsRemaining === 'number') {
          setResendsRemaining(err.details.resendsRemaining);
        }
      }
      setError(err instanceof Error ? err.message : 'Could not resend verification code.');
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="cut p-6 sm:p-8">
      <div className="flex items-center gap-2.5">
        <div className="flex h-9 w-9 items-center justify-center rounded-[4px] border border-rule-2 bg-paper-2 text-accent-deep">
          <Mail className="h-4 w-4" aria-hidden="true" />
        </div>
        <div>
          <h1 className="text-[length:var(--text-title)] text-ink">Verify your email address</h1>
          <p className="text-xs text-muted">6-digit security verification via Resend</p>
        </div>
      </div>

      <p className="mt-3 text-sm leading-relaxed text-ink-2">
        We sent a 6-digit verification code to <strong className="mono text-ink">{email}</strong>. Enter the code below to activate your account.
      </p>

      {devOtpHint ? (
        <div className="panel-accent mt-4 flex items-center justify-between gap-2 p-3 text-xs">
          <span>
            <strong className="text-ink">Local Dev Preview OTP:</strong>{' '}
            <code className="mono font-bold text-accent-deep">{devOtpHint}</code>
          </span>
          <button
            type="button"
            onClick={() => setDigits(devOtpHint.split('').slice(0, 6))}
            className="key key-sm key-quiet"
          >
            Fill code
          </button>
        </div>
      ) : null}

      <form onSubmit={handleVerifySubmit} className="mt-5 space-y-5">
        {error ? (
          <div role="alert" className="panel-error px-3 py-2.5 text-xs text-error">
            {error}
          </div>
        ) : null}

        {infoMsg ? (
          <div role="status" className="panel-ok flex items-center gap-2 px-3 py-2.5 text-xs text-ink">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-success" aria-hidden="true" />
            <span>{infoMsg}</span>
          </div>
        ) : null}

        {/* 6 Individual Digit Boxes */}
        <div>
          <label className="label mb-2 block">Enter 6-digit verification code</label>
          <div className="grid grid-cols-6 gap-2 sm:gap-3" onPaste={handlePaste}>
            {digits.map((digit, idx) => (
              <input
                key={idx}
                ref={(el) => {
                  inputRefs.current[idx] = el;
                }}
                type="text"
                inputMode="numeric"
                pattern="\d*"
                maxLength={6}
                aria-label={`Digit ${idx + 1} of 6`}
                value={digit}
                onChange={(e) => handleDigitChange(idx, e.target.value)}
                onKeyDown={(e) => handleKeyDown(idx, e)}
                className="field mono h-12 text-center text-lg font-bold text-ink"
              />
            ))}
          </div>
        </div>

        <button
          type="submit"
          disabled={verifying || fullCode.length !== 6}
          className="key key-primary w-full"
        >
          <ShieldCheck className="h-4 w-4" aria-hidden="true" />
          <span>{verifying ? 'Verifying code…' : 'Verify & Activate Account'}</span>
        </button>
      </form>

      {/* 30-Second Resend Timeline & 3-Use Limit Controls */}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-rule pt-4 text-xs">
        <div className="text-ink-2">
          {resendsRemaining <= 0 ? (
            <span className="font-medium text-error">
              Maximum limit of 3 code resends used.
            </span>
          ) : cooldown > 0 ? (
            <span className="mono text-muted">
              Resend available in <strong className="text-ink">{cooldown}s</strong> ({resendsRemaining} of 3 resends left)
            </span>
          ) : (
            <button
              type="button"
              disabled={resending}
              onClick={handleResendCode}
              className="link inline-flex items-center gap-1.5 font-semibold"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${resending ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span>
                {resending
                  ? 'Sending new code…'
                  : `Resend verification code (${resendsRemaining} of 3 left)`}
              </span>
            </button>
          )}
        </div>

        {onBackToEditEmail ? (
          <button
            type="button"
            onClick={onBackToEditEmail}
            className="link text-xs text-muted hover:text-ink"
          >
            Change email address
          </button>
        ) : null}
      </div>
    </div>
  );
}