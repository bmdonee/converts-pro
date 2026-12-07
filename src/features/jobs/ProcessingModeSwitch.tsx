'use client';

import React from 'react';
import {Cloud, Laptop} from 'lucide-react';

export type ExecutionModeChoice = 'server' | 'browser';

interface ProcessingModeSwitchProps {
  mode: ExecutionModeChoice;
  disabled?: boolean;
  onChange: (nextMode: ExecutionModeChoice) => void;
}

export function ProcessingModeSwitch({mode, disabled = false, onChange}: ProcessingModeSwitchProps) {
  return (
    <div className="cut-sm flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5">
      <div className="flex items-center gap-2 text-xs">
        {mode === 'browser' ? (
          <>
            <Laptop className="h-4 w-4 shrink-0 text-success" aria-hidden="true" />
            <span className="text-ink">
              <strong>Local Browser Mode:</strong> Your file is processed in this browser and is not uploaded for conversion.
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
          aria-selected={mode === 'server'}
          onClick={() => onChange('server')}
          className="option-key inline-flex items-center gap-1.5 text-xs"
        >
          <Cloud className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Cloud Worker</span>
        </button>
        <button
          type="button"
          role="tab"
          disabled={disabled}
          aria-selected={mode === 'browser'}
          onClick={() => onChange('browser')}
          className="option-key inline-flex items-center gap-1.5 text-xs"
        >
          <Laptop className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Local Browser (Zero Upload)</span>
        </button>
      </div>
    </div>
  );
}