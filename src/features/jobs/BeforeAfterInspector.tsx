'use client';

import React, {useEffect, useState} from 'react';
import {Columns, Eye, SlidersHorizontal, ZoomIn, ZoomOut} from 'lucide-react';
import {calculateSavingsPercent, formatBytes} from '@/lib/tool-validation';

interface BeforeAfterInspectorProps {
  originalFile?: File;
  outputBlob?: Blob;
  originalBytes: number;
  outputBytes: number;
  dimensions?: {width: number; height: number};
}

export function BeforeAfterInspector({
  originalFile,
  outputBlob,
  originalBytes,
  outputBytes,
  dimensions,
}: BeforeAfterInspectorProps) {
  const [open, setOpen] = useState(false);
  const [viewMode, setViewMode] = useState<'slider' | 'side-by-side'>('slider');
  const [sliderPct, setSliderPct] = useState(50);
  const [zoom, setZoom] = useState<1 | 1.5 | 2>(1);
  const [urls, setUrls] = useState<{beforeUrl: string; afterUrl: string} | null>(null);

  useEffect(() => {
    if (!open || !originalFile) return;
    const beforeUrl = URL.createObjectURL(originalFile);
    const afterUrl = outputBlob ? URL.createObjectURL(outputBlob) : beforeUrl;
    queueMicrotask(() => {
      setUrls({beforeUrl, afterUrl});
    });
    return () => {
      URL.revokeObjectURL(beforeUrl);
      if (afterUrl !== beforeUrl) URL.revokeObjectURL(afterUrl);
    };
  }, [open, originalFile, outputBlob]);

  if (!originalFile || !originalFile.type.startsWith('image/')) {
    return null;
  }

  const savedPct = calculateSavingsPercent(originalBytes, outputBytes);

  return (
    <div className="mt-4">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        className="key key-sm key-quiet"
      >
        <Eye className="h-3.5 w-3.5 text-accent-deep" aria-hidden="true" />
        <span>{open ? 'Hide Before / After Visual Inspector' : 'Inspect Before / After Visual Quality'}</span>
      </button>

      {open && urls ? (
        <div className="cut-sm mt-3 space-y-3 border border-rule bg-paper-2 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule pb-2.5">
            <div className="mono flex flex-wrap items-center gap-2 text-xs">
              <span className="tag">Before: {formatBytes(originalBytes)}</span>
              <span className="text-muted">→</span>
              <span className="tag tag-ok">
                After: {formatBytes(outputBytes)}
                {savedPct > 0 ? ` (−${savedPct}%)` : ''}
              </span>
              {dimensions ? (
                <span className="text-muted">
                  · {dimensions.width}×{dimensions.height} px
                </span>
              ) : null}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setViewMode('slider')}
                aria-pressed={viewMode === 'slider'}
                className="option-key inline-flex items-center gap-1 text-xs"
              >
                <SlidersHorizontal className="h-3 w-3" aria-hidden="true" />
                <span>Split Slider</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('side-by-side')}
                aria-pressed={viewMode === 'side-by-side'}
                className="option-key inline-flex items-center gap-1 text-xs"
              >
                <Columns className="h-3 w-3" aria-hidden="true" />
                <span>Side-by-Side</span>
              </button>
              <button
                type="button"
                onClick={() => setZoom((z) => (z === 1 ? 1.5 : z === 1.5 ? 2 : 1))}
                className="key key-sm key-quiet mono"
                title="Toggle zoom level"
              >
                {zoom > 1 ? <ZoomOut className="h-3.5 w-3.5" /> : <ZoomIn className="h-3.5 w-3.5" />}
                <span>{zoom}×</span>
              </button>
            </div>
          </div>

          {viewMode === 'slider' ? (
            <div className="space-y-2">
              <div className="relative h-72 w-full overflow-hidden rounded-[6px] border border-rule bg-paper">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={urls.afterUrl}
                  alt="Converted after preview"
                  className="h-full w-full object-contain transition-transform"
                  style={{transform: `scale(${zoom})`}}
                />
                <div
                  className="absolute inset-0 overflow-hidden"
                  style={{clipPath: `inset(0 ${100 - sliderPct}% 0 0)`}}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={urls.beforeUrl}
                    alt="Original before preview"
                    className="h-full w-full object-contain transition-transform"
                    style={{transform: `scale(${zoom})`}}
                  />
                </div>
                <div
                  className="pointer-events-none absolute inset-y-0 w-0.5 bg-accent"
                  style={{left: `${sliderPct}%`}}
                />
                <span className="tag absolute start-2.5 top-2.5 bg-paper/90">Original</span>
                <span className="tag tag-ok absolute end-2.5 top-2.5">Output</span>
              </div>

              <div className="flex items-center gap-3">
                <label htmlFor="ba-slider" className="label shrink-0">
                  Comparison split:
                </label>
                <input
                  id="ba-slider"
                  type="range"
                  min={0}
                  max={100}
                  value={sliderPct}
                  onChange={(e) => setSliderPct(Number(e.target.value))}
                  className="h-2 w-full cursor-pointer accent-accent"
                />
                <span className="mono w-10 text-right text-xs text-muted">{sliderPct}%</span>
              </div>
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="relative h-64 overflow-hidden rounded-[6px] border border-rule bg-paper p-2">
                <span className="tag absolute start-2 top-2 z-10 bg-paper/90">
                  Original ({formatBytes(originalBytes)})
                </span>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={urls.beforeUrl}
                  alt="Original before"
                  className="h-full w-full object-contain transition-transform"
                  style={{transform: `scale(${zoom})`}}
                />
              </div>
              <div className="relative h-64 overflow-hidden rounded-[6px] border border-rule bg-paper p-2">
                <span className="tag tag-ok absolute start-2 top-2 z-10">
                  Output ({formatBytes(outputBytes)})
                </span>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={urls.afterUrl}
                  alt="Converted output"
                  className="h-full w-full object-contain transition-transform"
                  style={{transform: `scale(${zoom})`}}
                />
              </div>
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}