'use client';

import React, {useState} from 'react';
import {ChevronDown, ChevronUp, SlidersHorizontal} from 'lucide-react';
import {isFeatureEnabled} from '@/config/brand';

export type WorkspaceUiState =
  | 'idle'
  | 'drag-hover'
  | 'selected'
  | 'invalid'
  | 'uploading'
  | 'queued'
  | 'processing'
  | 'completed'
  | 'failed'
  | 'expired'
  | 'quota-reached'
  | 'network-blocked';

const STATE_OPTIONS: Array<{state: WorkspaceUiState; label: string}> = [
  {state: 'idle', label: 'Idle'},
  {state: 'drag-hover', label: 'Drag Hover'},
  {state: 'selected', label: 'Selected'},
  {state: 'invalid', label: 'Invalid File'},
  {state: 'uploading', label: 'Uploading'},
  {state: 'queued', label: 'Queued'},
  {state: 'processing', label: 'Processing'},
  {state: 'completed', label: 'Completed'},
  {state: 'failed', label: 'Failed'},
  {state: 'expired', label: 'Expired'},
  {state: 'quota-reached', label: 'Quota Reached'},
  {state: 'network-blocked', label: 'Network Blocked'},
];

interface DemoStateSwitcherProps {
  apiMode: 'mock' | 'live';
  activeState: WorkspaceUiState;
  onSelectState: (state: WorkspaceUiState) => void;
}

export function DemoStateSwitcher({apiMode, activeState, onSelectState}: DemoStateSwitcherProps) {
  const [expanded, setExpanded] = useState(false);

  if (apiMode !== 'mock' || !isFeatureEnabled('ENABLE_MOCK_DEMO_TOOLBAR')) {
    return null;
  }

  return (
    <div className="fixed bottom-3 end-3 z-[500] max-w-[calc(100vw-1.5rem)]">
      <div className="cut-sm bg-paper/95 shadow-float backdrop-blur-sm">
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          aria-expanded={expanded}
          className="flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-[11px] font-medium text-ink-2 hover:text-ink"
        >
          <span className="inline-flex items-center gap-1.5">
            <SlidersHorizontal className="h-3 w-3 text-accent-deep" aria-hidden="true" />
            <span>Demo:</span>
            <span className="mono font-semibold text-accent-deep">{activeState}</span>
          </span>
          {expanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
        </button>

        {expanded ? (
          <div className="border-t border-rule p-2">
            <p className="mb-1.5 text-[11px] text-muted">
              Preview all 12 lifecycle states in mock mode:
            </p>
            <div className="grid grid-cols-2 gap-1 sm:grid-cols-3">
              {STATE_OPTIONS.map((opt) => (
                <button
                  key={opt.state}
                  type="button"
                  onClick={() => onSelectState(opt.state)}
                  aria-pressed={activeState === opt.state}
                  className="option-key min-h-[30px] px-1.5 py-1 text-[11px]"
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
