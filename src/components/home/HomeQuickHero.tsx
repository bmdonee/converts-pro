'use client';

import React, {useMemo, useState} from 'react';
import Link from 'next/link';
import {ArrowRight} from 'lucide-react';
import {getActiveTools} from '@/config/tools';
import {SmartFileActions} from '@/components/home/SmartFileActions';
import {ToolWorkspace} from '@/features/jobs/ToolWorkspace';

const QUICK_TOOL_IDS = [
  'png-to-jpg',
  'jpg-to-png',
  'image-compressor',
  'images-to-pdf',
  'merge-pdf',
  'image-to-text',
];

export function HomeQuickHero() {
  const activeTools = useMemo(() => getActiveTools(), []);
  const quickTools = useMemo(
    () =>
      QUICK_TOOL_IDS.map((id) => activeTools.find((t) => t.toolId === id)).filter(
        (t): t is NonNullable<typeof t> => Boolean(t),
      ),
    [activeTools],
  );

  const [selectedToolId, setSelectedToolId] = useState<string>(quickTools[0]?.toolId || 'png-to-jpg');
  const activeTool = activeTools.find((t) => t.toolId === selectedToolId) || activeTools[0];

  return (
    <div className="workbench">
      <div className="workbench-head">
        <div className="flex min-w-0 items-center gap-2">
          <span className="inline-flex h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--color-accent-2)]" aria-hidden="true" />
          <span className="label shrink-0">Live converter</span>
          <span className="mono truncate text-[11px] text-graphite-ink">{activeTool.title}</span>
        </div>
        <span className="text-[11px] text-graphite-muted">No signup required</span>
      </div>

      <div className="workbench-body space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Quick tool selector">
            {quickTools.map((tool) => {
              const active = tool.toolId === activeTool.toolId;
              return (
                <button
                  key={tool.toolId}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setSelectedToolId(tool.toolId)}
                  className="option-key whitespace-nowrap"
                >
                  {tool.shortTitle}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="hero-all-tools-select" className="label">
              All tools
            </label>
            <select
              id="hero-all-tools-select"
              value={activeTool.toolId}
              onChange={(e) => setSelectedToolId(e.target.value)}
              className="field h-9 w-auto min-w-0 text-xs"
            >
              {activeTools.map((tool) => (
                <option key={tool.toolId} value={tool.toolId}>
                  {tool.title}
                </option>
              ))}
            </select>
            <Link
              href={activeTool.routePath}
              className="key key-sm key-ghost whitespace-nowrap"
            >
              <span>Full page</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>

        <SmartFileActions onSelectToolForFile={(tool) => setSelectedToolId(tool.toolId)} />

        <ToolWorkspace key={activeTool.toolId} tool={activeTool} compactHeroMode />
      </div>
    </div>
  );
}
