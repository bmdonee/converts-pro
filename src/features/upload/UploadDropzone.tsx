'use client';

import React, {useCallback, useEffect, useRef, useSyncExternalStore} from 'react';
import {ClipboardPaste, FileUp, Sparkles, Upload} from 'lucide-react';
import {type ToolConfig} from '@/config/tools';
import {useAppContext} from '@/components/providers/AppContext';
import {formatBytes} from '@/lib/tool-validation';

interface UploadDropzoneProps {
  tool: ToolConfig;
  isDragActive: boolean;
  isPasteActive?: boolean;
  disabled?: boolean;
  onDragActiveChange: (active: boolean) => void;
  onFilesAdded: (files: File[], source: 'drop' | 'picker' | 'paste' | 'sample') => void;
  onLoadSampleFixture?: () => void;
  showSampleAction?: boolean;
}

const subscribeNoop = () => () => {};

export function UploadDropzone({
  tool,
  isDragActive,
  isPasteActive = false,
  disabled = false,
  onDragActiveChange,
  onFilesAdded,
  onLoadSampleFixture,
  showSampleAction = false,
}: UploadDropzoneProps) {
  const {usage} = useAppContext();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const effectiveMaxBytes = usage?.maxFileBytes
    ? Math.max(tool.maxFileSizeBytes, usage.maxFileBytes)
    : tool.maxFileSizeBytes;
  const effectiveMaxPages = tool.maxPages
    ? tool.maxPages <= 10
      ? (usage?.ocrMaxPages ?? tool.maxPages)
      : (usage?.maxPdfPages ?? tool.maxPages)
    : undefined;
  const isClient = useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false,
  );

  const handlePaste = useCallback(
    (event: ClipboardEvent) => {
      if (disabled || !tool.supportsClipboardPaste) return;
      const items = event.clipboardData?.items;
      if (!items) return;

      const pastedFiles: File[] = [];
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (item.kind === 'file' && item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
            const namedFile =
              file.name && file.name !== 'image.png'
                ? file
                : new File([file], `clipboard-paste-${Date.now()}.${ext}`, {type: file.type});
            pastedFiles.push(namedFile);
          }
        }
      }

      if (pastedFiles.length > 0) {
        event.preventDefault();
        onFilesAdded(pastedFiles, 'paste');
      }
    },
    [disabled, onFilesAdded, tool.supportsClipboardPaste],
  );

  useEffect(() => {
    if (!tool.supportsClipboardPaste) return;
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [handlePaste, tool.supportsClipboardPaste]);

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    onDragActiveChange(false);
    if (disabled) return;
    const dropped = Array.from(event.dataTransfer.files || []);
    if (dropped.length > 0) {
      onFilesAdded(dropped, 'drop');
    }
  };

  const handleInputChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(event.target.files || []);
    if (picked.length > 0) {
      onFilesAdded(picked, 'picker');
    }
    event.target.value = '';
  };

  const highlighted = isDragActive || isPasteActive;

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        if (!disabled && !isDragActive) onDragActiveChange(true);
      }}
      onDragLeave={(e) => {
        e.preventDefault();
        onDragActiveChange(false);
      }}
      onDrop={handleDrop}
      data-testid="upload-dropzone"
      data-active={highlighted}
      aria-disabled={disabled || undefined}
      className={`dropzone ${disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'}`}
    >
      {isClient ? (
        <input
          ref={inputRef}
          type="file"
          tabIndex={-1}
          suppressHydrationWarning
          accept={tool.allowedExtensions.join(',')}
          multiple={tool.acceptMultiple}
          onChange={handleInputChange}
          disabled={disabled}
          className="sr-only"
          aria-label={`Choose ${tool.inputLabel} file${tool.acceptMultiple ? 's' : ''}`}
        />
      ) : null}

      <div
        className={`flex h-11 w-11 items-center justify-center rounded-[6px] border ${
          highlighted
            ? 'border-accent-edge bg-accent text-accent-ink'
            : 'border-rule-2 bg-paper-2 text-accent-deep'
        }`}
      >
        {isPasteActive ? (
          <ClipboardPaste className="h-5 w-5" aria-hidden="true" />
        ) : (
          <Upload className="h-5 w-5" aria-hidden="true" />
        )}
      </div>

      <h2 className="mt-2 text-base font-semibold text-ink">
        {isDragActive
          ? `Drop ${tool.inputLabel} file${tool.acceptMultiple ? 's' : ''} to add`
          : isPasteActive
            ? 'Clipboard image detected'
            : `Drop ${tool.inputLabel} file${tool.acceptMultiple ? 's' : ''} here`}
      </h2>

      <p className="mono max-w-md text-[11px] leading-relaxed text-muted">
        {tool.allowedExtensions.map((e) => e.replace('.', '').toUpperCase()).join(', ')}
        {', '}
        Max {formatBytes(effectiveMaxBytes)} per file
        {tool.acceptMultiple ? `, up to ${tool.maxFiles} files` : ''}
        {effectiveMaxPages
          ? effectiveMaxPages >= 500
            ? `, up to ${effectiveMaxPages} pages (Business Tier)`
            : `, max ${effectiveMaxPages} pages`
          : ''}
      </p>

      <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
        <button
          type="button"
          disabled={disabled}
          onClick={() => inputRef.current?.click()}
          className="key key-primary"
        >
          <FileUp className="h-4 w-4" aria-hidden="true" />
          <span>Choose file{tool.acceptMultiple ? 's' : ''}</span>
        </button>

        {showSampleAction && onLoadSampleFixture ? (
          <button type="button" disabled={disabled} onClick={onLoadSampleFixture} className="key key-quiet">
            <Sparkles className="h-4 w-4 text-accent-deep" aria-hidden="true" />
            <span>Try sample fixture</span>
          </button>
        ) : null}
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[11px] text-muted">
        {tool.supportsClipboardPaste ? (
          <span className="inline-flex items-center gap-1">
            <ClipboardPaste className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Or press Ctrl+V / Cmd+V to paste image</span>
          </span>
        ) : null}
        <span>Files deleted automatically within 1 hour</span>
      </div>
    </div>
  );
}
