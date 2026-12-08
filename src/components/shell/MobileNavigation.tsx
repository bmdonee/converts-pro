'use client';

import React, {useEffect} from 'react';
import Link from 'next/link';
import {X} from 'lucide-react';
import {BRAND_CONFIG} from '@/config/brand';
import {getToolsByCategory} from '@/config/tools';
import {useAppContext} from '@/components/providers/AppContext';
import {UsageMeter} from '@/features/usage/UsageMeter';

interface MobileNavigationProps {
  open: boolean;
  onClose: () => void;
}

export function MobileNavigation({open, onClose}: MobileNavigationProps) {
  const {me} = useAppContext();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const imageTools = getToolsByCategory('images');
  const pdfTools = getToolsByCategory('pdf');
  const documentTools = getToolsByCategory('documents');
  const ocrTools = getToolsByCategory('ocr');

  return (
    <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Mobile navigation">
      <div className="fixed inset-0 bg-ink/40" onClick={onClose} aria-hidden="true" />
      <div className="fixed inset-y-0 end-0 flex w-full max-w-xs flex-col border-s border-rule bg-paper shadow-card">
        <div className="flex items-center justify-between border-b border-rule px-5 py-4">
          <span className="font-display text-base font-semibold tracking-[-0.02em] text-ink">{BRAND_CONFIG.name}</span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close navigation menu"
            className="key key-ghost key-icon"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          <div className="mb-4">
            <UsageMeter compact />
          </div>

          <div className="space-y-5">
            <div>
              <Link href="/tools" onClick={onClose} className="navlink px-0 text-ink">
                All tools directory
              </Link>
              <Link href="/how-it-works" onClick={onClose} className="navlink px-0">
                How it works
              </Link>
              <Link href="/pricing" onClick={onClose} className="navlink px-0">
                Pricing
              </Link>
            </div>

            <div className="border-t border-rule pt-4">
              <Link href="/tools/images" onClick={onClose} className="label hover:text-accent-deep">
                Image utilities
              </Link>
              <ul className="mt-2 space-y-0.5">
                {imageTools.map((tool) => (
                  <li key={tool.toolId}>
                    <Link href={tool.routePath} onClick={onClose} className="navlink w-full px-0">
                      {tool.title}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>

            <div className="border-t border-rule pt-4">
              <Link href="/tools/pdf" onClick={onClose} className="label hover:text-accent-deep">
                PDF utilities
              </Link>
              <ul className="mt-2 space-y-0.5">
                {pdfTools.map((tool) => (
                  <li key={tool.toolId}>
                    <Link href={tool.routePath} onClick={onClose} className="navlink w-full px-0">
                      {tool.title}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>

            <div className="border-t border-rule pt-4">
              <Link href="/tools/documents" onClick={onClose} className="label hover:text-accent-deep">
                Document converters
              </Link>
              <ul className="mt-2 space-y-0.5">
                {documentTools.map((tool) => (
                  <li key={tool.toolId}>
                    <Link href={tool.routePath} onClick={onClose} className="navlink w-full px-0">
                      {tool.title}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>

            <div className="border-t border-rule pt-4">
              <Link href="/tools/ocr" onClick={onClose} className="label hover:text-accent-deep">
                OCR and text extraction
              </Link>
              <ul className="mt-2 space-y-0.5">
                {ocrTools.map((tool) => (
                  <li key={tool.toolId}>
                    <Link href={tool.routePath} onClick={onClose} className="navlink w-full px-0">
                      {tool.title}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>

        <div className="border-t border-rule px-5 py-4">
          {me?.authenticated ? (
            <Link href="/app" onClick={onClose} className="key key-primary w-full">
              Account overview
            </Link>
          ) : (
            <div className="flex gap-2">
              <Link href="/login" onClick={onClose} className="key key-quiet flex-1">
                Sign in
              </Link>
              <Link href="/register" onClick={onClose} className="key key-primary flex-1">
                Create account
              </Link>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
