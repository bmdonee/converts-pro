'use client';

import React, {useMemo, useRef, useState} from 'react';
import Link from 'next/link';
import {ArrowRight, Sparkles, Upload, X} from 'lucide-react';
import {doesToolSupportLocalMode, getActiveTools, type ToolConfig} from '@/config/tools';
import {FileSizeLabel, FileTypeBadge} from '@/components/ui/FileMeta';
import {formatBytes, getFileExtension} from '@/lib/tool-validation';

interface SmartFileActionsProps {
  onSelectToolForFile?: (tool: ToolConfig, file: File) => void;
}

export function SmartFileActions({onSelectToolForFile}: SmartFileActionsProps) {
  const [detectedFile, setDetectedFile] = useState<File | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const activeTools = useMemo(() => getActiveTools(), []);

  const compatibleTools = useMemo(() => {
    if (!detectedFile) return [];
    const ext = getFileExtension(detectedFile.name);
    const mime = (detectedFile.type || '').toLowerCase();

    return activeTools.filter((tool) => {
      const extMatch = ext !== '' && tool.allowedExtensions.includes(ext);
      const mimeMatch = mime !== '' && tool.allowedMimeTypes.includes(mime);
      return extMatch || mimeMatch;
    });
  }, [activeTools, detectedFile]);

  const handleFilePicked = (file: File | undefined) => {
    if (!file) return;
    setDetectedFile(file);
  };

  return (
    <div className="cut-sm border border-rule bg-paper-2 p-3.5">
      <input
        ref={inputRef}
        type="file"
        tabIndex={-1}
        className="sr-only"
        aria-label="Detect compatible tools for any file"
        onChange={(e) => {
          handleFilePicked(e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      {!detectedFile ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs">
            <Sparkles className="h-4 w-4 shrink-0 text-accent-deep" aria-hidden="true" />
            <div>
              <span className="font-semibold text-ink">Smart File Detector:</span>{' '}
              <span className="text-ink-2">
                Not sure which tool to pick? Inspect any file to see all compatible conversions and limits.
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="key key-sm key-quiet"
          >
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Detect file actions</span>
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule pb-2.5">
            <div className="flex items-center gap-2">
              <FileTypeBadge mimeOrExt={detectedFile.type} filename={detectedFile.name} />
              <span className="truncate text-xs font-semibold text-ink">{detectedFile.name}</span>
              <FileSizeLabel bytes={detectedFile.size} />
            </div>
            <button
              type="button"
              onClick={() => setDetectedFile(null)}
              className="key key-ghost key-icon-sm"
              aria-label="Clear detected file"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {compatibleTools.length === 0 ? (
            <p className="text-xs text-error">
              No active tools accept this file format ({getFileExtension(detectedFile.name) || detectedFile.type || 'unknown'}).
            </p>
          ) : (
            <div>
              <p className="label mb-2">
                {compatibleTools.length} compatible operations available (server re-validates magic bytes on upload):
              </p>
              <div className="flex flex-wrap gap-1.5">
                {compatibleTools.map((tool) => {
                  const withinSize = detectedFile.size <= tool.maxFileSizeBytes;
                  const localCapable = doesToolSupportLocalMode(tool);

                  if (onSelectToolForFile && withinSize) {
                    return (
                      <button
                        key={tool.toolId}
                        type="button"
                        onClick={() => {
                          onSelectToolForFile(tool, detectedFile);
                          setDetectedFile(null);
                        }}
                        className="key key-sm key-quiet"
                      >
                        <span className="font-medium text-ink">{tool.shortTitle}</span>
                        <span className="mono text-[10px] text-muted">→ {tool.outputLabel}</span>
                        {localCapable ? (
                          <span className="tag tag-ok text-[10px]">Local/Cloud</span>
                        ) : null}
                      </button>
                    );
                  }

                  return (
                    <Link
                      key={tool.toolId}
                      href={tool.routePath}
                      className="key key-sm key-quiet"
                      title={`Max ${formatBytes(tool.maxFileSizeBytes)}`}
                    >
                      <span>{tool.shortTitle}</span>
                      <ArrowRight className="h-3 w-3 text-muted" aria-hidden="true" />
                    </Link>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}