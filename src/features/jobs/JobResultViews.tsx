'use client';

import React, {useEffect, useState} from 'react';
import {
  Archive,
  Check,
  Clock,
  Copy,
  Download,
  FileText,
  Loader2,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import {type ToolConfig} from '@/config/tools';
import {UI_COPY} from '@/content/en';
import {type JobOutputItem, type JobState, type JobStatusResponse} from '@/contracts/api';
import {ConfirmationDialog} from '@/components/ui/ConfirmationDialog';
import {FileSizeLabel, FileTypeBadge} from '@/components/ui/FileMeta';
import {BeforeAfterInspector} from '@/features/jobs/BeforeAfterInspector';
import {PrivacyReportCard} from '@/features/jobs/PrivacyReportCard';
import {ShareLinkDialog} from '@/features/jobs/ShareLinkDialog';
import {ContinueWithToolBar} from '@/features/tool-chaining/ContinueWithToolBar';
import {calculateSavingsPercent, formatBytes, formatRemainingTime} from '@/lib/tool-validation';

export function JobStatusBadge({status}: {status: JobState}) {
  const styles: Record<JobState, string> = {
    created: 'tag',
    uploading: 'tag tag-accent',
    uploaded: 'tag tag-accent',
    queued: 'tag tag-warn',
    processing: 'tag tag-accent',
    completed: 'tag tag-ok',
    failed: 'tag tag-error',
    cancelled: 'tag',
    expired: 'tag',
  };

  return (
    <span className={`${styles[status]} capitalize`}>
      {status}
    </span>
  );
}

export function SizeSavingsBadge({
  originalBytes,
  outputBytes,
}: {
  originalBytes: number;
  outputBytes: number;
}) {
  const savedPct = calculateSavingsPercent(originalBytes, outputBytes);
  if (savedPct <= 0) {
    return (
      <div className="mono inline-flex items-center gap-2 rounded-[4px] border border-rule bg-paper-2 px-2.5 py-1 text-xs font-medium text-ink-2">
        <span>{formatBytes(originalBytes)}</span>
        <span className="text-muted">to</span>
        <span>{formatBytes(outputBytes)}</span>
      </div>
    );
  }

  return (
    <div
      data-testid="size-savings-badge"
      className="mono inline-flex items-center gap-2 rounded-[4px] border border-[color-mix(in_oklab,var(--color-success)_35%,var(--color-paper))] bg-[color-mix(in_oklab,var(--color-success)_9%,var(--color-paper))] px-2.5 py-1 text-xs font-semibold text-[color-mix(in_oklab,var(--color-success)_82%,var(--color-ink))]"
    >
      <span>{formatBytes(originalBytes)}</span>
      <span className="text-muted">to</span>
      <span>{formatBytes(outputBytes)}</span>
      <span className="text-muted" aria-hidden="true">/</span>
      <span>Saved {savedPct}%</span>
    </div>
  );
}

export function JobProgressPanel({
  status,
  stage,
  progress,
  onCancel,
}: {
  status: 'uploading' | 'queued' | 'processing';
  stage: string;
  progress: number | null;
  onCancel?: () => void;
}) {
  const isDeterminate = typeof progress === 'number' && Number.isFinite(progress);

  return (
    <div aria-live="polite" className="cut flex min-h-[168px] flex-col justify-between p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-[6px] border border-rule-2 bg-paper-2 text-accent-deep">
            <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-base font-semibold text-ink">{stage}</h3>
              <JobStatusBadge status={status} />
            </div>
            <p className="mt-0.5 text-xs text-muted">
              {status === 'queued'
                ? 'Your task is waiting in the processing queue.'
                : status === 'uploading'
                  ? 'Transferring file bytes directly to private storage.'
                  : 'Running isolated file processing.'}
            </p>
          </div>
        </div>

        {status === 'queued' && onCancel ? (
          <button type="button" onClick={onCancel} className="key key-sm key-quiet">
            Cancel job
          </button>
        ) : null}
      </div>

      <div className="mt-6">
        <div className="mb-1.5 flex items-center justify-between text-xs text-muted">
          <span>Stage: {stage}</span>
          {isDeterminate ? <span className="mono font-medium text-ink-2">{progress}%</span> : null}
        </div>
        <div className="progress-track">
          {isDeterminate ? (
            <div
              className="progress-fill"
              style={{width: `${Math.max(4, Math.min(100, progress))}%`}}
            />
          ) : (
            <div className="h-full w-1/3 animate-pulse rounded-[999px] bg-accent" />
          )}
        </div>
      </div>
    </div>
  );
}

export function ExpiredFileState({onReset}: {onReset: () => void}) {
  return (
    <div aria-live="polite" className="cut flex min-h-[168px] flex-col items-start justify-between p-5">
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[6px] border border-rule bg-paper-2 text-muted">
          <Clock className="h-5 w-5" aria-hidden="true" />
        </div>
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-base font-semibold text-ink">1-hour file retention window ended</h3>
            <JobStatusBadge status="expired" />
          </div>
          <p className="mt-1 text-sm leading-relaxed text-ink-2">
            Source uploads, converted outputs, and extracted OCR text have expired and been permanently cleared. Download links are disabled.
          </p>
        </div>
      </div>

      <button type="button" onClick={onReset} className="key key-primary mt-5">
        <RotateCcw className="h-4 w-4" aria-hidden="true" />
        <span>Upload a fresh file</span>
      </button>
    </div>
  );
}

interface ResultCardProps {
  tool: ToolConfig;
  job: JobStatusResponse;
  isMockMode: boolean;
  originalFile?: File;
  localOutputBlob?: Blob;
  onDownloadOutput: (output: JobOutputItem) => Promise<void>;
  onDownloadArchive: () => Promise<void>;
  onDeleteNow: () => Promise<void>;
  onConvertAnother: () => void;
  onExpired: () => void;
}

export function ResultCard({
  tool,
  job,
  isMockMode,
  originalFile,
  localOutputBlob,
  onDownloadOutput,
  onDownloadArchive,
  onDeleteNow,
  onConvertAnother,
  onExpired,
}: ResultCardProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [editedOcrText, setEditedOcrText] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const ocrText = editedOcrText ?? job.extractedText ?? '';

  useEffect(() => {
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const countdown = formatRemainingTime(job.expiresAt, nowMs);

  useEffect(() => {
    if (countdown.expired) {
      onExpired();
    }
  }, [countdown.expired, onExpired]);

  if (countdown.expired || job.status === 'expired') {
    return <ExpiredFileState onReset={onConvertAnother} />;
  }

  const primaryOutput = job.outputs[0];
  const totalOutputBytes = job.outputs.reduce((sum, item) => sum + item.sizeBytes, 0);
  const wordCount = ocrText.trim() ? ocrText.trim().split(/\s+/).length : 0;

  const handleCopyText = async () => {
    try {
      await navigator.clipboard.writeText(ocrText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard fallback ignored if denied
    }
  };

  const handleExportText = (ext: 'txt' | 'md') => {
    const content = ext === 'md' ? `# Extracted Text (${tool.title})\n\n${ocrText}\n` : ocrText;
    const mime = ext === 'md' ? 'text/markdown' : 'text/plain';
    const a = document.createElement('a');
    a.href = `data:${mime};charset=utf-8,${encodeURIComponent(content)}`;
    a.download = `${tool.toolId}-extracted.${ext}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const handleConfirmDelete = async () => {
    setIsDeleting(true);
    try {
      await onDeleteNow();
      setConfirmDeleteOpen(false);
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div aria-live="polite" className="cut p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-rule pb-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-lg font-semibold text-ink">Ready to download</h3>
            <JobStatusBadge status="completed" />
            {(isMockMode || job.isMockResult) ? (
              <span data-testid="mock-result-badge" className="tag tag-warn font-semibold">
                {UI_COPY.mockNotice.resultTag}
              </span>
            ) : null}
          </div>
          <div className="mono mt-1.5 flex flex-wrap items-center gap-2 text-xs text-muted">
            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{countdown.label}</span>
            <span aria-hidden="true">/</span>
            <span>Job {job.jobId}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <ShareLinkDialog
            jobId={job.jobId}
            outputId={primaryOutput?.outputId}
            isArchive={Boolean(job.archiveOutput)}
            isLocalOnly={Boolean(localOutputBlob)}
            expiresAt={job.expiresAt}
          />
          <button
            type="button"
            onClick={() => setConfirmDeleteOpen(true)}
            className="key key-sm key-danger"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Delete Files Now</span>
          </button>
          <button
            type="button"
            onClick={onConvertAnother}
            className="key key-sm key-quiet"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Convert another</span>
          </button>
        </div>
      </div>

      {tool.showSizeSavings && totalOutputBytes > 0 ? (
        <div className="mt-4">
          <SizeSavingsBadge originalBytes={job.originalTotalBytes} outputBytes={totalOutputBytes} />
        </div>
      ) : null}

      {tool.category === 'images' && !tool.isOcr && originalFile ? (
        <BeforeAfterInspector
          originalFile={originalFile}
          outputBlob={localOutputBlob}
          originalBytes={job.originalTotalBytes}
          outputBytes={totalOutputBytes || job.originalTotalBytes}
          dimensions={primaryOutput?.dimensions}
        />
      ) : null}

      <PrivacyReportCard toolId={tool.toolId} reportText={job.extractedText} />

      {/* OCR Editable Text Workspace */}
      {tool.isOcr && typeof job.extractedText === 'string' ? (
        <div className="mt-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="ocr-result-textarea" className="text-sm font-semibold text-ink">
              Extracted text (editable)
            </label>
            <div className="mono text-xs text-muted">
              {ocrText.length} chars, {wordCount} words
            </div>
          </div>

          <textarea
            id="ocr-result-textarea"
            dir="auto"
            rows={8}
            value={ocrText}
            onChange={(e) => setEditedOcrText(e.target.value)}
            className="field mono text-xs leading-relaxed"
          />

          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={handleCopyText} className="key key-sm key-primary">
              {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              <span>{copied ? 'Copied' : 'Copy to Clipboard'}</span>
            </button>
            <button type="button" onClick={() => handleExportText('txt')} className="key key-sm key-quiet">
              <FileText className="h-4 w-4" aria-hidden="true" />
              <span>Download .TXT</span>
            </button>
            <button type="button" onClick={() => handleExportText('md')} className="key key-sm key-quiet">
              <FileText className="h-4 w-4" aria-hidden="true" />
              <span>Download .MD</span>
            </button>
          </div>
        </div>
      ) : null}

      {/* Primary Multi-Output ZIP Download */}
      {job.archiveOutput ? (
        <div className="panel-accent mt-5 flex flex-wrap items-center justify-between gap-3 p-3.5">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-[4px] bg-accent text-accent-ink">
              <Archive className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <p className="text-sm font-semibold text-ink">{job.archiveOutput.filename}</p>
              <p className="mono text-xs text-ink-2">
                Bundled archive, {job.outputs.length} files, <FileSizeLabel bytes={job.archiveOutput.sizeBytes} />
              </p>
            </div>
          </div>
          <button type="button" onClick={onDownloadArchive} className="key key-primary">
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>Download All (.ZIP)</span>
          </button>
        </div>
      ) : null}

      {/* Individual Output Files List */}
      {job.outputs.length > 0 ? (
        <div className="mt-5">
          <p className="label mb-2 font-semibold text-ink-2">
            Output {job.outputs.length === 1 ? 'file' : `files (${job.outputs.length})`}
          </p>
          <ul className="space-y-1.5">
            {job.outputs.map((output) => (
              <li
                key={output.outputId}
                className="filecard flex flex-wrap items-center justify-between gap-3 px-3 py-2.5"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-ink" title={output.filename}>
                    {output.filename}
                  </p>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5">
                    <FileTypeBadge mimeOrExt={output.mimeType} filename={output.filename} />
                    <FileSizeLabel bytes={output.sizeBytes} />
                    {output.dimensions ? (
                      <span className="mono text-xs text-muted">
                        {output.dimensions.width} by {output.dimensions.height} px
                      </span>
                    ) : null}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onDownloadOutput(output)}
                  className={`key key-sm ${
                    !job.archiveOutput && job.outputs.length === 1 ? 'key-primary' : 'key-quiet'
                  }`}
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Download</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {/* Tool Chaining Bar */}
      <ContinueWithToolBar
        currentToolId={tool.toolId}
        chainableToolIds={tool.chainableToolIds}
        sourceOutputId={primaryOutput?.outputId}
        disabled={countdown.expired}
      />

      <ConfirmationDialog
        open={confirmDeleteOpen}
        title="Delete files from storage now?"
        description="This immediately removes your uploaded input and converted output files before the automatic 1-hour expiry. You will need to re-upload if you still need the result."
        confirmLabel="Delete files now"
        destructive
        isLoading={isDeleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setConfirmDeleteOpen(false)}
      />
    </div>
  );
}
