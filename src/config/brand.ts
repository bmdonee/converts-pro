export const FEATURE_FLAGS = {
  ENABLE_SEARCHABLE_PDF: false,
  ENABLE_HEIC_SUPPORT: false,
  ENABLE_DOCUMENTS_CATEGORY: true,
  ENABLE_ARABIC_OCR: true,
  ENABLE_SPONSOR_SLOTS: false,
  ENABLE_MOCK_DEMO_TOOLBAR: true,
} as const;

export type FeatureFlagKey = keyof typeof FEATURE_FLAGS;

function resolveSiteUrl(): string {
  const raw = (process.env.NEXT_PUBLIC_SITE_URL || process.env.APP_URL || '').trim();
  if (raw && /^https?:\/\//i.test(raw)) {
    return raw.replace(/\/+$/, '');
  }
  return 'http://localhost:3000';
}

export const BRAND_CONFIG = {
  name: 'FileConvert.app',
  shortName: 'FileConvert',
  provisionalNotice: 'Provisional working brand name · domain and trademark clearance pending prior to public launch.',
  tagline: 'A simple online workspace to convert, compress, and extract information from everyday image and PDF files.',
  description: 'Convert, compress, resize, merge, split, and extract text from everyday image and PDF files with 1-hour automatic file deletion.',
  siteUrl: resolveSiteUrl(),
  supportPlaceholder: 'Support and issue reporting are handled via the Support page. Direct email contact will be finalized prior to public launch.',
  retentionHours: 1,
  retentionMinutes: 60,
  featureFlags: FEATURE_FLAGS,
} as const;

export function isFeatureEnabled(flag: FeatureFlagKey): boolean {
  return BRAND_CONFIG.featureFlags[flag];
}
