'use client';

import React, {useMemo, useState} from 'react';
import Link from 'next/link';
import {ArrowRight, Search} from 'lucide-react';
import {getActiveTools, type ToolConfig} from '@/config/tools';
import {CATEGORY_COPY} from '@/content/en';
import {type ToolCategory} from '@/contracts/api';
import {getToolVisualMeta} from '@/components/shell/MegaMenuConfig';
import {EmptyState} from '@/components/ui/StateBlocks';

export function ToolCard({tool}: {tool: ToolConfig}) {
  const {Icon, toneClass} = getToolVisualMeta(tool);

  return (
    <Link
      href={tool.routePath}
      className="cut group flex flex-col justify-between p-4 transition-colors hover:border-rule-2"
    >
      <div>
        <div className="flex items-center justify-between gap-2">
          <div
            className={`flex h-8 w-8 items-center justify-center rounded-[6px] transition-transform duration-150 group-hover:scale-105 ${toneClass}`}
          >
            <Icon className="h-4 w-4" aria-hidden="true" />
          </div>
          <span className="mono text-[11px] text-muted">
            {tool.inputLabel} to {tool.outputLabel}
          </span>
        </div>

        <h3 className="mt-3 text-base font-semibold text-ink group-hover:text-accent-deep">
          {tool.title}
        </h3>
        <p className="mt-1.5 text-sm leading-relaxed text-ink-2">{tool.description}</p>
      </div>

      <div className="mt-4 flex items-center justify-between border-t border-rule pt-2.5 text-xs">
        <span className="text-muted">{CATEGORY_COPY[tool.category].shortTitle}</span>
        <span className="inline-flex items-center gap-1 font-medium text-accent-deep">
          <span>Open</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </span>
      </div>
    </Link>
  );
}

export function ToolDirectoryView({initialCategory = 'all'}: {initialCategory?: 'all' | ToolCategory}) {
  const activeTools = useMemo(() => getActiveTools(), []);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<'all' | ToolCategory>(initialCategory);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return activeTools.filter((tool) => {
      const catMatch = category === 'all' || tool.category === category;
      if (!catMatch) return false;
      if (!q) return true;
      return (
        tool.title.toLowerCase().includes(q) ||
        tool.description.toLowerCase().includes(q) ||
        tool.inputLabel.toLowerCase().includes(q) ||
        tool.outputLabel.toLowerCase().includes(q)
      );
    });
  }, [activeTools, category, query]);

  const tabs: Array<{id: 'all' | ToolCategory; label: string}> = [
    {id: 'all', label: `All (${activeTools.length})`},
    {id: 'images', label: 'Image Tools'},
    {id: 'pdf', label: 'PDF Tools'},
    {id: 'documents', label: 'Document Tools'},
    {id: 'ocr', label: 'OCR Tools'},
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 border-b border-rule pb-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="w-full lg:max-w-sm">
          <label htmlFor="tool-directory-search" className="label mb-1 block">
            Search the catalogue
          </label>
          <div className="relative">
            <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden="true" />
            <input
              id="tool-directory-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="PNG, compress, split PDF, OCR"
              className="field ps-9"
            />
          </div>
        </div>

        <div role="tablist" aria-label="Filter tools by category" className="option-tray">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={category === tab.id}
              onClick={() => setCategory(tab.id)}
              className="option-key whitespace-nowrap"
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex items-baseline justify-between gap-3">
        <p className="text-xs text-muted">
          {filtered.length} of {activeTools.length} tools
        </p>
        <span className="hairline hidden flex-1 sm:block" aria-hidden="true" />
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="No matching tools found"
          description="Try clearing your search term or switching back to all tool categories."
          action={
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setCategory('all');
              }}
              className="key key-sm key-primary"
            >
              Reset filters
            </button>
          }
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((tool) => (
            <ToolCard key={tool.toolId} tool={tool} />
          ))}
        </div>
      )}
    </div>
  );
}
