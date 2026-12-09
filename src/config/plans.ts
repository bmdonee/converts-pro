export interface PlanSpec {
  planId: 'FREE' | 'STARTER' | 'PRO' | 'BUSINESS';
  name: string;
  badge?: string;
  tagline: string;
  monthlyPriceUsd: number;
  annualPriceUsd: number;
  dailyJobs: string;
  maxFileSize: string;
  maxBatchFiles: string;
  maxPdfPages: string;
  concurrency: string;
  retention: string;
  features: string[];
  checkoutEnabled: boolean;
}

export const PLANS_CATALOG: PlanSpec[] = [
  {
    planId: 'FREE',
    name: 'Free Launch',
    badge: 'Active Now',
    tagline: 'Instant guest conversions and optional free account convenience.',
    monthlyPriceUsd: 0,
    annualPriceUsd: 0,
    dailyJobs: '5 guest / 10 free account tasks/day',
    maxFileSize: '25 MB per file',
    maxBatchFiles: 'Up to 20 images / 10 PDFs (50 MB total)',
    maxPdfPages: '10 guest / 15 free account OCR pages · 75 pages merge/split',
    concurrency: '1 active task',
    retention: '1-hour hard automatic cleanup + manual delete',
    features: [
      'All core Image, PDF, Document & OCR tools',
      'Direct tool chaining without re-uploading',
      'English & Arabic (العربية) OCR recognition',
      'Default EXIF & GPS metadata stripping',
    ],
    checkoutEnabled: true,
  },
  {
    planId: 'STARTER',
    name: 'Starter',
    badge: 'Coming Soon',
    tagline: 'Higher daily limits and larger documents for regular individual workflows.',
    monthlyPriceUsd: 5.99,
    annualPriceUsd: 59.99,
    dailyJobs: '50 tasks / day',
    maxFileSize: '50 MB per file',
    maxBatchFiles: 'Up to 25 files per batch',
    maxPdfPages: '50 pages OCR/Word/render · 200 pages merge/split',
    concurrency: '2 concurrent tasks',
    retention: '1-hour hard automatic cleanup + manual delete',
    features: [
      'Everything in Free Launch',
      '50 daily conversion & OCR tasks',
      'Priority queue placement (Level 3)',
      'Saved conversion presets & favorite tools',
    ],
    checkoutEnabled: false,
  },
  {
    planId: 'PRO',
    name: 'Pro',
    badge: 'Proposed Popular',
    tagline: 'Heavy document, spreadsheet, and multi-page OCR capacity for professionals.',
    monthlyPriceUsd: 11.99,
    annualPriceUsd: 119.99,
    dailyJobs: '200 tasks / day',
    maxFileSize: '100 MB per file',
    maxBatchFiles: 'Up to 50 files per batch',
    maxPdfPages: '150 pages OCR/Word/render · 500 pages merge/split',
    concurrency: '4 concurrent tasks',
    retention: '1-hour hard automatic cleanup + manual delete',
    features: [
      'Everything in Starter',
      '200 daily tasks & 100 MB per file',
      '4× parallel worker concurrency',
      'High-priority queue processing (Level 4)',
    ],
    checkoutEnabled: false,
  },
  {
    planId: 'BUSINESS',
    name: 'Business',
    badge: 'Coming Soon',
    tagline: 'High-volume processing and maximum queue priority for power users and teams.',
    monthlyPriceUsd: 29.99,
    annualPriceUsd: 299.99,
    dailyJobs: '1,000 tasks / day',
    maxFileSize: '200 MB per file',
    maxBatchFiles: 'Up to 100 files per batch',
    maxPdfPages: 'Unlimited* (up to 500 OCR/Word pages & 2,000 merge/split pages/job)',
    concurrency: '8 concurrent tasks',
    retention: '1-hour hard automatic cleanup + manual delete',
    features: [
      'Everything in Pro',
      '1,000 daily tasks & 200 MB per file',
      '8× parallel worker concurrency',
      'Top queue priority (Level 5) & dedicated support',
    ],
    checkoutEnabled: false,
  },
];