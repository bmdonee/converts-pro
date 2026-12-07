'use client';

import React from 'react';
import {CheckCircle2, ShieldCheck} from 'lucide-react';

const REPORT_TOOL_IDS = new Set([
  'privacy-scrub',
  'image-metadata',
  'flatten-pdf',
  'pdf-repair',
]);

export function isVerificationReportTool(toolId: string): boolean {
  return REPORT_TOOL_IDS.has(toolId);
}

export function PrivacyReportCard({
  toolId,
  reportText,
}: {
  toolId: string;
  reportText?: string;
}) {
  if (!reportText || !isVerificationReportTool(toolId)) {
    return null;
  }

  const lines = reportText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('==='));

  const isVerifiedClean = reportText.includes('VERIFIED CLEAN');

  return (
    <div className="panel-ok mt-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule pb-2.5">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-success" aria-hidden="true" />
          <h4 className="text-xs font-bold text-ink">Engine Inspection &amp; Verification Report</h4>
        </div>
        {isVerifiedClean ? (
          <span className="tag tag-ok inline-flex items-center gap-1 font-semibold">
            <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
            <span>Post-Scrub Re-Inspected</span>
          </span>
        ) : null}
      </div>

      <ul className="mt-2.5 space-y-1.5 text-xs text-ink-2">
        {lines.map((line, idx) => {
          const colonIdx = line.indexOf(':');
          if (colonIdx > 0 && colonIdx < 48) {
            const label = line.slice(0, colonIdx);
            const val = line.slice(colonIdx + 1).trim();
            return (
              <li key={idx} className="flex flex-wrap gap-1.5">
                <span className="font-semibold text-ink">{label}:</span>
                <span className="mono text-[11px]">{val}</span>
              </li>
            );
          }
          return (
            <li key={idx} className="text-ink-2">
              {line}
            </li>
          );
        })}
      </ul>
    </div>
  );
}