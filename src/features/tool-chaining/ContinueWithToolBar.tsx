'use client';

import React from 'react';
import Link from 'next/link';
import {ArrowRight} from 'lucide-react';
import {getToolById, isToolEnabled} from '@/config/tools';
import {trackEvent} from '@/lib/analytics';

interface ContinueWithToolBarProps {
  currentToolId: string;
  chainableToolIds: string[];
  sourceOutputId?: string;
  disabled?: boolean;
}

export function ContinueWithToolBar({
  currentToolId,
  chainableToolIds,
  sourceOutputId,
  disabled = false,
}: ContinueWithToolBarProps) {
  if (!sourceOutputId || chainableToolIds.length === 0) return null;

  const targets = chainableToolIds
    .map((id) => getToolById(id))
    .filter((t): t is NonNullable<typeof t> => Boolean(t && isToolEnabled(t)));

  if (targets.length === 0) return null;

  return (
    <div className="mt-5 border-t border-rule pt-4">
      <p className="label font-semibold text-ink-2">Continue with this file (no re-upload needed)</p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {targets.map((target) => {
          const href = `${target.routePath}?sourceJobOutputId=${encodeURIComponent(sourceOutputId)}&from=${encodeURIComponent(currentToolId)}`;
          if (disabled) {
            return (
              <span key={target.toolId} className="key key-sm key-quiet" aria-disabled="true">
                <span>{target.shortTitle}</span>
              </span>
            );
          }

          return (
            <Link
              key={target.toolId}
              href={href}
              onClick={() => trackEvent('tool_chained', {toolId: currentToolId, targetToolId: target.toolId})}
              className="key key-sm key-quiet"
            >
              <span>{target.shortTitle}</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          );
        })}
      </div>
    </div>
  );
}
