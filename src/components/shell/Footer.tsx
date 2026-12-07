import React from 'react';
import Link from 'next/link';
import {BRAND_CONFIG} from '@/config/brand';
import {PageContainer} from '@/components/shell/PageContainer';

export function Footer() {
  return (
    <footer className="mt-16 border-t border-rule bg-paper-2 py-14 text-sm text-ink-2">
      <PageContainer>
        <div className="grid gap-10 md:grid-cols-12">
          <div className="md:col-span-5">
            <Link href="/" className="font-display text-2xl font-semibold tracking-[-0.025em] text-ink">
              {BRAND_CONFIG.name}
            </Link>
            <p className="mt-3 max-w-sm text-sm leading-relaxed text-ink-2">{BRAND_CONFIG.tagline}</p>
            <p className="mt-4 max-w-sm text-xs leading-relaxed text-muted">
              Automatic {BRAND_CONFIG.retentionHours}-hour deletion on uploaded inputs, generated outputs, and OCR text.
            </p>
          </div>

          <div className="md:col-span-3">
            <h2 className="label">Tool categories</h2>
            <ul className="mt-3 space-y-2 text-xs">
              <li>
                <Link href="/tools" className="transition-colors hover:text-accent-deep">
                  All tools directory
                </Link>
              </li>
              <li>
                <Link href="/tools/images" className="transition-colors hover:text-accent-deep">
                  Image utilities
                </Link>
              </li>
              <li>
                <Link href="/tools/pdf" className="transition-colors hover:text-accent-deep">
                  PDF utilities
                </Link>
              </li>
              <li>
                <Link href="/tools/documents" className="transition-colors hover:text-accent-deep">
                  Office and document converters
                </Link>
              </li>
              <li>
                <Link href="/tools/ocr" className="transition-colors hover:text-accent-deep">
                  OCR and text extraction
                </Link>
              </li>
            </ul>
          </div>

          <div className="md:col-span-2">
            <h2 className="label">Product</h2>
            <ul className="mt-3 space-y-2 text-xs">
              <li>
                <Link href="/how-it-works" className="transition-colors hover:text-accent-deep">
                  How it works
                </Link>
              </li>
              <li>
                <Link href="/pricing" className="transition-colors hover:text-accent-deep">
                  Pricing and free limits
                </Link>
              </li>
              <li>
                <Link href="/app" className="transition-colors hover:text-accent-deep">
                  Usage and recent jobs
                </Link>
              </li>
              <li>
                <Link href="/support" className="transition-colors hover:text-accent-deep">
                  Support and issue reporting
                </Link>
              </li>
              <li>
                <Link href="/help" className="transition-colors hover:text-accent-deep">
                  Help center and FAQs
                </Link>
              </li>
              <li>
                <Link href="/status" className="transition-colors hover:text-accent-deep">
                  System status and changelog
                </Link>
              </li>
            </ul>
          </div>

          <div className="md:col-span-2">
            <h2 className="label">Legal</h2>
            <ul className="mt-3 space-y-2 text-xs">
              <li>
                <Link href="/privacy" className="transition-colors hover:text-accent-deep">
                  Privacy notice 
                </Link>
              </li>
              <li>
                <Link href="/terms" className="transition-colors hover:text-accent-deep">
                  Terms of service 
                </Link>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-10 border-t border-rule pt-5">
          <p className="max-w-3xl text-[11px] leading-relaxed text-muted">{BRAND_CONFIG.provisionalNotice}</p>
          <div className="mt-4 flex flex-col gap-2 text-xs text-muted sm:flex-row sm:items-center sm:justify-between">
            <span>{BRAND_CONFIG.name}, self-hosted modular workspace</span>
            <span>1-hour file retention, guest-first access</span>
          </div>
        </div>
      </PageContainer>
    </footer>
  );
}
