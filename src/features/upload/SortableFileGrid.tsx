'use client';

import React, {useEffect, useState} from 'react';
import {ArrowDown, ArrowUp, FileText, GripVertical, Image as ImageIcon, Plus, Trash2} from 'lucide-react';
import {type ToolConfig} from '@/config/tools';
import {FileSizeLabel, FileTypeBadge} from '@/components/ui/FileMeta';

export interface SelectedWorkspaceFile {
  id: string;
  file: File;
  source: 'drop' | 'picker' | 'paste' | 'sample';
}

interface SortableFileGridProps {
  tool: ToolConfig;
  files: SelectedWorkspaceFile[];
  disabled?: boolean;
  onReorder: (fromIndex: number, toIndex: number) => void;
  onRemove: (id: string) => void;
  onAddMoreClick?: () => void;
  onClearAll: () => void;
}

function FileThumbnail({file}: {file: File}) {
  const isImage = file.type.startsWith('image/');
  const [previewState, setPreviewState] = useState<{file: File; url: string} | null>(null);

  useEffect(() => {
    if (!isImage || file.size === 0) return;
    let active = true;
    const objectUrl = URL.createObjectURL(file);
    queueMicrotask(() => {
      if (active) {
        setPreviewState({file, url: objectUrl});
      }
    });
    return () => {
      active = false;
      URL.revokeObjectURL(objectUrl);
    };
  }, [file, isImage]);

  const previewUrl = previewState && previewState.file === file ? previewState.url : null;

  if (previewUrl) {
    return (
      <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-[4px] border border-rule-2 bg-paper-2">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={previewUrl}
          alt={file.name}
          className="h-full w-full object-cover"
          onError={(e) => {
            e.currentTarget.style.display = 'none';
          }}
        />
      </div>
    );
  }

  return (
    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[4px] border border-rule bg-paper-2 text-muted">
      {isImage ? <ImageIcon className="h-4 w-4" aria-hidden="true" /> : <FileText className="h-4 w-4" aria-hidden="true" />}
    </div>
  );
}

export function SortableFileGrid({
  tool,
  files,
  disabled = false,
  onReorder,
  onRemove,
  onAddMoreClick,
  onClearAll,
}: SortableFileGridProps) {
  const [dragIndex, setDragIndex] = useState<number | null>(null);

  if (files.length === 0) return null;

  const canReorder = tool.acceptMultiple && files.length > 1;
  const canAddMore = tool.acceptMultiple && files.length < tool.maxFiles;

  return (
    <section className="cut-sm p-3 sm:p-4">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-2 border-b border-rule pb-3">
        <div>
          <h3 className="text-sm font-semibold text-ink">
            Selected {files.length === 1 ? 'file' : `files (${files.length}/${tool.maxFiles})`}
          </h3>
          {canReorder ? (
            <p className="mt-0.5 text-xs text-muted">
              Drag cards or use the move keys to set the exact output page order.
            </p>
          ) : null}
        </div>
        <div className="flex items-center gap-1.5">
          {canAddMore && onAddMoreClick ? (
            <button type="button" disabled={disabled} onClick={onAddMoreClick} className="key key-sm key-quiet">
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Add more</span>
            </button>
          ) : null}
          <button type="button" disabled={disabled} onClick={onClearAll} className="key key-sm key-ghost">
            Clear
          </button>
        </div>
      </div>

      <ul
        className={tool.toolId === 'images-to-pdf' ? 'grid gap-2 sm:grid-cols-2 lg:grid-cols-3' : 'space-y-1.5'}
        aria-label="Selected files"
      >
        {files.map((item, idx) => (
          <li
            key={item.id}
            draggable={canReorder && !disabled}
            onDragStart={() => setDragIndex(idx)}
            onDragOver={(e) => {
              if (canReorder && !disabled) e.preventDefault();
            }}
            onDrop={() => {
              if (dragIndex !== null && dragIndex !== idx && canReorder && !disabled) {
                onReorder(dragIndex, idx);
              }
              setDragIndex(null);
            }}
            onDragEnd={() => setDragIndex(null)}
            data-dragging={dragIndex === idx}
            className="filecard flex items-center gap-2.5 p-2.5"
          >
            {canReorder ? (
              <span
                className="flex shrink-0 cursor-grab items-center text-muted"
                title="Drag to reorder"
                aria-hidden="true"
              >
                <GripVertical className="h-4 w-4" />
              </span>
            ) : null}

            <FileThumbnail file={item.file} />

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                {tool.acceptMultiple ? (
                  <span className="mono text-[11px] font-semibold text-accent-deep">#{idx + 1}</span>
                ) : null}
                <p className="truncate text-sm font-medium text-ink" title={item.file.name}>
                  {item.file.name}
                </p>
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                <FileTypeBadge mimeOrExt={item.file.type} filename={item.file.name} />
                <FileSizeLabel bytes={item.file.size} />
                {item.source === 'paste' ? (
                  <span className="tag">Pasted from clipboard</span>
                ) : item.source === 'sample' ? (
                  <span className="tag">Demo sample</span>
                ) : null}
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1">
              {canReorder ? (
                <>
                  <button
                    type="button"
                    disabled={disabled || idx === 0}
                    onClick={() => onReorder(idx, idx - 1)}
                    aria-label={`Move ${item.file.name} earlier`}
                    className="key key-sm key-icon-sm key-quiet"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={disabled || idx === files.length - 1}
                    onClick={() => onReorder(idx, idx + 1)}
                    aria-label={`Move ${item.file.name} later`}
                    className="key key-sm key-icon-sm key-quiet"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                </>
              ) : null}

              <button
                type="button"
                disabled={disabled}
                onClick={() => onRemove(item.id)}
                aria-label={`Remove ${item.file.name}`}
                className="key key-sm key-icon-sm key-danger"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
