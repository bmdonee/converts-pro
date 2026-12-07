'use client';

import React, {useState} from 'react';
import Link from 'next/link';
import {HelpCircle, Search} from 'lucide-react';
import {BRAND_CONFIG} from '@/config/brand';
import {Breadcrumbs} from '@/components/shell/Breadcrumbs';
import {PageContainer} from '@/components/shell/PageContainer';

const HELP_ARTICLES = [
  {
    category: 'Privacy & 1-Hour Retention',
    question: 'When are my uploaded files, converted outputs, and OCR text deleted?',
    answer:
      'Every cloud-processed upload, output file, intermediate recipe step, temporary share link, and stored OCR text snippet is automatically deleted within 1 hour by our 60-second cleanup scheduler. You can also click "Delete Files Now" on any result card to purge your files immediately.',
  },
  {
    category: 'Local Browser vs. Cloud Mode',
    question: 'How does Local Browser (Zero-Upload) Mode work?',
    answer:
      'On supported image tools and PDF Merge/Split, toggling "Local Browser (Zero Upload)" processes your file 100% locally inside your browser using HTML5 Canvas or PDF-LIB. Zero bytes are uploaded to our server. If a file exceeds the 20 MB browser memory cap, it will stop safely and ask before switching to Cloud Worker mode.',
  },
  {
    category: 'Multi-Step Recipe Mode',
    question: 'How do I chain 2 or 3 operations in one automated run?',
    answer:
      'On any tool page in Cloud Worker mode, click "+ Build Multi-Step Recipe" below the settings panel. You can append up to 2 compatible follow-on operations (for example: Resize Image → Watermark Image → Convert to WebP) and save your favorite recipe to your account presets.',
  },
  {
    category: 'OCR & Arabic Language Support',
    question: 'How do I extract Arabic (العربية) or bilingual English + Arabic text?',
    answer:
      'Open Image to Text, PDF to Text, Image to Word (.DOCX), or PDF to Word (.DOCX) and select "Arabic — العربية (ara)" or "English + Arabic Bilingual (eng+ara)" in the language selector. The output editor and generated Word (.docx) files automatically align RTL Arabic paragraphs.',
  },
  {
    category: 'Quotas & Usage Refunds',
    question: 'Does a failed conversion count against my daily free limit?',
    answer:
      'No. Our atomic usage ledger only settles a task after the worker verifies that the output file is non-empty and readable. If an engine fails, the task is automatically marked Refunded (0 charged).',
  },
  {
    category: 'Troubleshooting Uploads',
    question: 'Why did I see "Direct storage upload blocked (NETWORK_OR_CORS_BLOCKED)"?',
    answer:
      'Aggressive browser privacy extensions or corporate firewalls occasionally block direct PUT requests to object storage or localhost ports. Temporarily allow this domain in your ad-blocker/shields or switch supported tools to Local Browser Mode.',
  },
];

export default function HelpCenterPage() {
  const [query, setQuery] = useState('');

  const filtered = HELP_ARTICLES.filter((item) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      item.question.toLowerCase().includes(q) ||
      item.answer.toLowerCase().includes(q) ||
      item.category.toLowerCase().includes(q)
    );
  });

  return (
    <PageContainer className="py-6 sm:py-8">
      <Breadcrumbs
        items={[
          {name: 'Home', href: '/'},
          {name: 'Help Center', href: '/help'},
        ]}
      />

      <header className="mt-3 border-b border-rule pb-5">
        <h1 className="text-[length:var(--text-display-s)] text-ink">
          {BRAND_CONFIG.name} Help Center
        </h1>
        <p className="mt-1.5 text-sm text-ink-2">
          Answers on Local vs. Cloud processing, 1-hour retention, Recipe Mode, Arabic OCR, and limits.
        </p>

        <div className="relative mt-4 max-w-md">
          <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search help topics (e.g., local mode, arabic, retention, recipe)..."
            aria-label="Search help center"
            className="field ps-9 text-xs"
          />
        </div>
      </header>

      <div className="mt-6 grid gap-4 md:grid-cols-2">
        {filtered.map((item) => (
          <article key={item.question} className="cut p-5">
            <span className="tag">{item.category}</span>
            <h2 className="mt-2.5 flex items-start gap-2 text-base font-bold text-ink">
              <HelpCircle className="mt-0.5 h-4 w-4 shrink-0 text-accent-deep" aria-hidden="true" />
              <span>{item.question}</span>
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-ink-2">{item.answer}</p>
          </article>
        ))}
      </div>

      <div className="cut mt-8 flex flex-wrap items-center justify-between gap-4 p-5">
        <div>
          <h2 className="text-sm font-bold text-ink">Still need assistance?</h2>
          <p className="mt-0.5 text-xs text-ink-2">
            Check live system status or open a support ticket with your Job ID.
          </p>
        </div>
        <div className="flex gap-2">
          <Link href="/status" className="key key-sm key-quiet">
            System Status
          </Link>
          <Link href="/support" className="key key-sm key-primary">
            Contact Support
          </Link>
        </div>
      </div>
    </PageContainer>
  );
}