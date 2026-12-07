'use client';

import React, {useEffect, useRef, useState} from 'react';
import Link from 'next/link';
import {ArrowRight, ChevronDown, FileStack, Grid, Menu, Search} from 'lucide-react';
import {BRAND_CONFIG} from '@/config/brand';
import {useAppContext} from '@/components/providers/AppContext';
import {openCommandPalette} from '@/components/shell/CommandPalette';
import {
  ALL_TOOLS_MEGA_COLUMNS,
  DOCUMENT_MEGA_COLUMNS,
  IMAGE_MEGA_COLUMNS,
  MegaMenuToolLink,
  OCR_MEGA_COLUMNS,
  OTHER_TOOLS_MEGA_COLUMNS,
  PDF_MEGA_COLUMNS,
  resolveEnabledToolsForColumn,
  type MegaMenuColumnGroup,
} from '@/components/shell/MegaMenuConfig';
import {MobileNavigation} from '@/components/shell/MobileNavigation';
import {PageContainer} from '@/components/shell/PageContainer';
import {UsageMeter} from '@/features/usage/UsageMeter';

type MegaMenuKey = 'pdf' | 'images' | 'documents' | 'ocr' | 'other' | 'all' | null;

function MegaMenuGridColumns({
  columns,
  gridClass,
  onSelect,
}: {
  columns: MegaMenuColumnGroup[];
  gridClass: string;
  onSelect: () => void;
}) {
  return (
    <div className={`grid gap-x-7 gap-y-6 ${gridClass}`}>
      {columns.map((col) => {
        const items = resolveEnabledToolsForColumn(col.toolIds);
        if (items.length === 0) return null;
        return (
          <div key={col.heading} className="min-w-[185px]">
            <h3 className="mb-2.5 px-2 text-[11px] font-bold tracking-[0.06em] uppercase text-muted">
              {col.heading}
            </h3>
            <ul className="space-y-0.5">
              {items.map((item) => (
                <li key={item.tool.toolId}>
                  <MegaMenuToolLink
                    tool={item.tool}
                    Icon={item.icon}
                    toneClass={item.toneClass}
                    displayLabel={item.displayLabel}
                    onSelect={onSelect}
                  />
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
}

export function SiteHeader() {
  const {me, api} = useAppContext();
  const [openMenu, setOpenMenu] = useState<MegaMenuKey>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [rtlArabic, setRtlArabic] = useState(false);
  const [banner, setBanner] = useState<{
    id: string;
    message: string;
    tone: string;
    pauseUploads: boolean;
  } | null>(null);

  const headerRef = useRef<HTMLElement | null>(null);
  const closeTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearCloseTimer = () => {
    if (closeTimeoutRef.current) {
      clearTimeout(closeTimeoutRef.current);
      closeTimeoutRef.current = null;
    }
  };

  const handleHoverEnter = (menuKey: MegaMenuKey) => {
    clearCloseTimer();
    setOpenMenu(menuKey);
  };

  const handleHoverLeave = () => {
    clearCloseTimer();
    closeTimeoutRef.current = setTimeout(() => {
      setOpenMenu(null);
    }, 130);
  };

  useEffect(() => {
    if (api.mode !== 'live') return;
    fetch('/api/v1/announcements/active')
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (json?.data?.[0]) setBanner(json.data[0]);
      })
      .catch(() => {});
  }, [api.mode]);

  useEffect(() => {
    const handleOutside = (event: MouseEvent) => {
      if (headerRef.current && !headerRef.current.contains(event.target as Node)) {
        setOpenMenu(null);
      }
    };
    const handleEsc = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpenMenu(null);
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, []);

  const toggleLanguageDir = () => {
    const next = !rtlArabic;
    setRtlArabic(next);
    if (typeof document !== 'undefined') {
      document.documentElement.dir = next ? 'rtl' : 'ltr';
      document.documentElement.lang = next ? 'ar' : 'en';
    }
  };

  const navTriggers: Array<{
    key: Exclude<MegaMenuKey, null>;
    label: string;
    categoryHref: string;
  }> = [
    {key: 'pdf', label: 'PDF Tools', categoryHref: '/tools/pdf'},
    {key: 'images', label: 'Image Tools', categoryHref: '/tools/images'},
    {key: 'documents', label: 'Document Tools', categoryHref: '/tools/documents'},
    {key: 'ocr', label: 'OCR Tools', categoryHref: '/tools/ocr'},
    {key: 'other', label: 'Other Tools', categoryHref: '/tools'},
  ];

  const activeCategoryConfig =
    openMenu === 'pdf'
      ? {
          columns: PDF_MEGA_COLUMNS,
          gridClass: 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4',
          title: 'PDF Utilities',
          href: '/tools/pdf',
        }
      : openMenu === 'images'
        ? {
            columns: IMAGE_MEGA_COLUMNS,
            gridClass: 'grid-cols-1 sm:grid-cols-3',
            title: 'Image Utilities',
            href: '/tools/images',
          }
        : openMenu === 'documents'
          ? {
              columns: DOCUMENT_MEGA_COLUMNS,
              gridClass: 'grid-cols-1 sm:grid-cols-2',
              title: 'Office & Spreadsheet Utilities',
              href: '/tools/documents',
            }
          : openMenu === 'ocr'
            ? {
                columns: OCR_MEGA_COLUMNS,
                gridClass: 'grid-cols-1 sm:grid-cols-2',
                title: 'OCR & Text Intelligence',
                href: '/tools/ocr',
              }
            : openMenu === 'other'
              ? {
                  columns: OTHER_TOOLS_MEGA_COLUMNS,
                  gridClass: 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4',
                  title: 'Archives, Ebooks, Developer & Privacy Tools',
                  href: '/tools',
                }
              : openMenu === 'all'
                ? {
                    columns: ALL_TOOLS_MEGA_COLUMNS,
                    gridClass: 'grid-cols-1 sm:grid-cols-3 lg:grid-cols-6',
                    title: 'Complete 67+ Tool Directory',
                    href: '/tools',
                  }
                : null;

  return (
    <>
      {banner ? (
        <div
          role="status"
          className={`border-b border-rule px-4 py-2 text-center text-xs font-medium ${
            banner.pauseUploads
              ? 'bg-error/10 text-error'
              : banner.tone === 'warning'
                ? 'bg-warning/15 text-ink'
                : 'bg-accent-wash text-ink'
          }`}
        >
          {banner.message}
        </div>
      ) : null}

      <header
        ref={headerRef}
        onMouseLeave={handleHoverLeave}
        className="sticky top-0 z-40 border-b border-rule bg-paper"
      >
        <PageContainer>
          <div className="flex h-16 items-center justify-between gap-4">
            {/* Brand Wordmark */}
            <Link
              href="/"
              onClick={() => setOpenMenu(null)}
              aria-label={`${BRAND_CONFIG.name} home`}
              className="flex shrink-0 items-center gap-2.5 whitespace-nowrap"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-[5px] bg-graphite text-graphite-ink">
                <FileStack className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="font-display text-[17px] font-semibold tracking-[-0.02em] text-ink">
                {BRAND_CONFIG.name}
              </span>
            </Link>

            {/* Primary Mega-Menu Navigation Triggers */}
            <nav aria-label="Primary" className="hidden items-center gap-1 lg:flex">
              {navTriggers.map((item) => {
                const isOpen = openMenu === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    aria-expanded={isOpen}
                    onMouseEnter={() => handleHoverEnter(item.key)}
                    onClick={() => setOpenMenu((prev) => (prev === item.key ? null : item.key))}
                    className={`inline-flex items-center gap-1 rounded-[6px] px-3 py-2 text-[13px] font-semibold tracking-wide transition-colors whitespace-nowrap ${
                      isOpen
                        ? 'bg-accent-wash text-accent-deep'
                        : 'text-ink-2 hover:bg-paper-2 hover:text-ink'
                    }`}
                  >
                    <span>{item.label}</span>
                    <ChevronDown
                      className={`h-3.5 w-3.5 transition-transform duration-150 ${
                        isOpen ? 'rotate-180 text-accent-deep' : 'text-muted'
                      }`}
                      aria-hidden="true"
                    />
                  </button>
                );
              })}

              <span className="mx-1 h-4 w-px bg-rule" aria-hidden="true" />

              <Link
                href="/pricing"
                onMouseEnter={() => setOpenMenu(null)}
                className="rounded-[6px] px-2.5 py-2 text-[13px] font-semibold text-ink-2 transition-colors hover:bg-paper-2 hover:text-ink whitespace-nowrap"
              >
                Pricing
              </Link>
            </nav>

            {/* Right Actions + 9-Dots All Tools Mega Launcher */}
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={openCommandPalette}
                aria-label="Quick search tools (Cmd+K)"
                className="key key-quiet key-sm hidden md:inline-flex items-center gap-2"
              >
                <Search className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
                <span className="text-xs text-ink-2">Search</span>
                <kbd className="mono rounded border border-rule bg-paper-2 px-1.5 py-0.5 text-[10px] text-muted">
                  ⌘K
                </kbd>
              </button>

              {/* <button
                type="button"
                onClick={toggleLanguageDir}
                title="Switch interface direction (EN / العربية RTL)"
                className="key key-quiet key-sm mono text-xs"
              >
                {rtlArabic ? 'EN' : 'العربية'}
              </button> */}

              <Link
                href={me?.authenticated ? '/app' : '/login'}
                onClick={() => setOpenMenu(null)}
                className="key key-primary key-sm hidden sm:inline-flex"
              >
                {me?.authenticated ? 'Account' : 'Sign in'}
              </Link>

              {/* 9-Dots Mega-Menu Launcher Icon (Matches Screenshot 1 Top-Right Grid Button) */}
              {/* <button
                type="button"
                aria-label="Toggle full all-tools mega menu"
                aria-expanded={openMenu === 'all'}
                onClick={() => setOpenMenu((prev) => (prev === 'all' ? null : 'all'))}
                className={`hidden h-9 w-9 items-center justify-center rounded-[6px] border transition-colors lg:inline-flex ${
                  openMenu === 'all'
                    ? 'border-accent-edge bg-accent text-white'
                    : 'border-rule bg-paper text-ink-2 hover:bg-paper-2 hover:text-ink'
                }`}
                title="Open All Tools Mega-Menu"
              >
                <Grid className="h-4 w-4" aria-hidden="true" />
              </button> */}

              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                aria-label="Open navigation menu"
                className="key key-quiet key-icon lg:hidden"
              >
                <Menu className="h-5 w-5" />
              </button>
            </div>
          </div>
        </PageContainer>

        {/* ================================================================= */}
        {/* FLOATING COLOR-CODED MEGA-MENU PANEL (SCREENSHOTS 1 & 2 STYLE)    */}
        {/* ================================================================= */}
        {activeCategoryConfig ? (
          <div
            role="menu"
            aria-label={activeCategoryConfig.title}
            onMouseEnter={clearCloseTimer}
            onMouseLeave={handleHoverLeave}
            className="absolute inset-x-0 top-full z-50 border-b border-rule bg-paper/98 shadow-[0_20px_50px_rgba(15,23,42,0.12)] backdrop-blur-md"
          >
            {/* Top Pointer Caret Line */}
            <div className="mx-auto max-w-6xl px-6">
              <div className="relative -top-1.5 mx-auto h-3 w-3 rotate-45 border-l border-t border-rule bg-paper" />
            </div>

            <div className="mx-auto max-w-7xl px-6 pb-6 pt-2">
              <MegaMenuGridColumns
                columns={activeCategoryConfig.columns}
                gridClass={activeCategoryConfig.gridClass}
                onSelect={() => setOpenMenu(null)}
              />

              {/* Bottom Mega-Menu Footer Strip */}
              <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-rule pt-3.5 text-xs">
                <div className="flex flex-wrap items-center gap-3 text-muted">
                  <span className="tag tag-ok font-semibold">1-Hour Auto-Delete</span>
                  <span>Supports Local Browser Zero-Upload Mode &amp; Multi-Step Recipes</span>
                </div>

                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      openCommandPalette();
                    }}
                    className="link font-medium text-ink-2 hover:text-ink"
                  >
                    Quick Search (⌘K)
                  </button>
                  <Link
                    href={activeCategoryConfig.href}
                    onClick={() => setOpenMenu(null)}
                    className="inline-flex items-center gap-1 font-semibold text-accent-deep hover:underline"
                  >
                    <span>Explore {activeCategoryConfig.title}</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>
              </div>
            </div>
          </div>
        ) : null}
      </header>

      <MobileNavigation open={mobileOpen} onClose={() => setMobileOpen(false)} />
    </>
  );
}