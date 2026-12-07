import React from 'react';
import {Clock, ShieldCheck} from 'lucide-react';
import {BRAND_CONFIG, isFeatureEnabled} from '@/config/brand';

export function SponsorSlot({label = 'Sponsored placement'}: {label?: string}) {
  if (!isFeatureEnabled('ENABLE_SPONSOR_SLOTS')) {
    return null;
  }

  return (
    <aside
      aria-label={label}
      className="flex h-[104px] w-full items-center justify-center rounded-[var(--radius-input)] border border-dashed border-rule-2 bg-paper px-4 text-center text-xs text-muted"
    >
      Reserved sponsor container, zero-CLS placeholder, disabled in free launch
    </aside>
  );
}

export function PrivacyNotice({compact = false}: {compact?: boolean}) {
  return (
    <div className="flex items-start gap-2.5 rounded-[var(--radius-input)] border border-rule bg-paper-2 px-3.5 py-3 text-xs leading-relaxed text-ink-2">
      <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
      <p>
        {compact
          ? 'Files are uploaded for isolated processing and automatically deleted within 1 hour. EXIF and GPS camera metadata stripping is on by default for images.'
          : 'Files are uploaded to private object storage for processing and automatically deleted within 1 hour. You can delete source and output files immediately after downloading.'}
      </p>
    </div>
  );
}

export function RetentionNotice() {
  return (
    <div className="flex items-center gap-2 text-xs text-ink-2">
      <Clock className="h-3.5 w-3.5 shrink-0 text-muted" aria-hidden="true" />
      <span>
        Maximum {BRAND_CONFIG.retentionHours}-hour retention, manual immediate delete supported
      </span>
    </div>
  );
}
