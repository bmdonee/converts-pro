'use client';

import React from 'react';
import {Cloud, Laptop, ShieldCheck} from 'lucide-react';

export type ExecutionModeChoice = 'server' | 'browser';

interface ProcessingModeSwitchProps {
  mode: ExecutionModeChoice;
  disabled?: boolean;
  onChange: (nextMode: ExecutionModeChoice) => void;
}

export function ProcessingModeSwitch({mode, disabled = false, onChange}: ProcessingModeSwitchProps) {
  const isLocal = mode === 'browser';

  return (
    <div
      className={`cut-sm flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 transition-colors ${
        isLocal
          ? 'border-[#16A34A]/40 bg-[#16A34A]/[0.06]'
          : 'border-rule bg-paper'
      }`}
    >
      <div className="flex flex-wrap items-center gap-2 text-xs">
        {isLocal ? (
          <>
            <span className="inline-flex items-center gap-1 rounded-[4px] bg-[#16A34A] px-2 py-0.5 text-[11px] font-bold text-white shadow-2xs">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              <span>100% SAFE · ZERO UPLOAD</span>
            </span>
            <span className="text-ink">
              Your file stays on your device and is processed locally inside your browser.
            </span>
          </>
        ) : (
          <>
            <Cloud className="h-4 w-4 shrink-0 text-accent-deep" aria-hidden="true" />
            <span className="text-ink-2">
              <strong className="text-ink">Cloud Worker Mode:</strong> Processed in isolated storage and deleted within 1 hour.
            </span>
          </>
        )}
      </div>

      <div role="tablist" aria-label="Execution mode" className="option-tray">
        <button
          type="button"
          role="tab"
          disabled={disabled}
          aria-selected={mode === 'browser'}
          onClick={() => onChange('browser')}
          className={`inline-flex items-center gap-1.5 rounded-[5px] px-3 py-1.5 text-xs font-semibold transition-all ${
            isLocal
              ? 'bg-[#16A34A] text-white shadow-2xs'
              : 'text-ink-2 hover:text-ink'
          }`}
        >
          <Laptop className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Local Browser (Zero Upload)</span>
          <span
            className={`rounded px-1.5 py-0.2 text-[10px] font-bold uppercase ${
              isLocal ? 'bg-white/20 text-white' : 'bg-[#16A34A]/15 text-[#16A34A]'
            }`}
          >
            Safe
          </span>
        </button>

        <button
          type="button"
          role="tab"
          disabled={disabled}
          aria-selected={mode === 'server'}
          onClick={() => onChange('server')}
          className="option-key inline-flex items-center gap-1.5 text-xs"
        >
          <Cloud className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Cloud Worker</span>
        </button>
      </div>
    </div>
  );
}