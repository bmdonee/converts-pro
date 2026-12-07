'use client';

import React, {useEffect, useMemo, useRef, useState} from 'react';
import {useRouter} from 'next/navigation';
import {ArrowRight, Command, Search, X} from 'lucide-react';
import {getActiveTools} from '@/config/tools';
import {CATEGORY_COPY} from '@/content/en';
import {getToolVisualMeta} from '@/components/shell/MegaMenuConfig';

export function CommandPalette() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const activeTools = useMemo(() => getActiveTools(), []);

  const filteredTools = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      return activeTools.slice(0, 14);
    }
    return activeTools
      .filter(
        (t) =>
          t.title.toLowerCase().includes(q) ||
          t.shortTitle.toLowerCase().includes(q) ||
          t.description.toLowerCase().includes(q) ||
          t.inputLabel.toLowerCase().includes(q) ||
          t.outputLabel.toLowerCase().includes(q) ||
          t.allowedExtensions.some((ext) => ext.toLowerCase().includes(q)),
      )
      .slice(0, 16);
  }, [activeTools, query]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditable =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((prev) => !prev);
        setQuery('');
        setActiveIndex(0);
        return;
      }

      if (!open && e.key === '/' && !isEditable && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        setOpen(true);
        setQuery('');
        setActiveIndex(0);
        return;
      }

      if (!open) return;

      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((prev) => (filteredTools.length > 0 ? (prev + 1) % filteredTools.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((prev) =>
          filteredTools.length > 0 ? (prev - 1 + filteredTools.length) % filteredTools.length : 0,
        );
      } else if (e.key === 'Enter' && filteredTools[activeIndex]) {
        e.preventDefault();
        const chosen = filteredTools[activeIndex];
        setOpen(false);
        router.push(chosen.routePath);
      }
    };

    const onOpenCustom = () => {
      setOpen(true);
      setQuery('');
      setActiveIndex(0);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('fileconvert:open-command-palette', onOpenCustom);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('fileconvert:open-command-palette', onOpenCustom);
    };
  }, [activeIndex, filteredTools, open, router]);

  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-ink/45 p-4 pt-16 sm:pt-24"
      role="dialog"
      aria-modal="true"
      aria-label="Command palette tool launcher"
    >
      <div className="fixed inset-0" onClick={() => setOpen(false)} aria-hidden="true" />
      <div className="cut relative z-10 w-full max-w-xl overflow-hidden shadow-card">
        <div className="flex items-center gap-2.5 border-b border-rule px-4 py-3">
          <Search className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            placeholder="Search tools, formats, or extensions (e.g., avif, csv, watermark, ocr)..."
            aria-label="Search tools in command palette"
            className="w-full bg-transparent text-sm text-ink placeholder:text-muted focus:outline-none"
          />
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Close command palette"
            className="key key-ghost key-icon-sm"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[360px] overflow-y-auto p-2" role="listbox" aria-label="Matching tools">
          {filteredTools.length === 0 ? (
            <div className="py-8 text-center text-xs text-muted">
              No matching tools for &ldquo;{query}&rdquo;.
            </div>
          ) : (
            filteredTools.map((tool, idx) => {
              const {Icon, toneClass} = getToolVisualMeta(tool);
              const selected = idx === activeIndex;
              return (
                <button
                  key={tool.toolId}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => {
                    setOpen(false);
                    router.push(tool.routePath);
                  }}
                  className={`flex w-full items-center justify-between gap-3 rounded-[6px] px-3 py-2.5 text-left transition-colors ${
                    selected ? 'bg-accent-wash text-ink' : 'text-ink-2 hover:bg-paper-2'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <div
                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-[5px] ${toneClass}`}
                    >
                      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-ink">{tool.title}</p>
                      <p className="truncate text-xs text-muted">
                        {CATEGORY_COPY[tool.category].shortTitle} · {tool.inputLabel} → {tool.outputLabel}
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className="tag">{tool.outputLabel}</span>
                    <ArrowRight className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
                  </div>
                </button>
              );
            })
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-rule bg-paper-2 px-4 py-2 text-[11px] text-muted">
          <div className="flex items-center gap-3">
            <span>
              <kbd className="mono rounded border border-rule bg-paper px-1.5 py-0.5">↑↓</kbd> Navigate
            </span>
            <span>
              <kbd className="mono rounded border border-rule bg-paper px-1.5 py-0.5">Enter</kbd> Open tool
            </span>
            <span>
              <kbd className="mono rounded border border-rule bg-paper px-1.5 py-0.5">Esc</kbd> Close
            </span>
          </div>
          <span className="inline-flex items-center gap-1">
            <Command className="h-3 w-3" aria-hidden="true" />
            <span>Cmd/Ctrl + K or /</span>
          </span>
        </div>
      </div>
    </div>
  );
}

export function openCommandPalette() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('fileconvert:open-command-palette'));
  }
}