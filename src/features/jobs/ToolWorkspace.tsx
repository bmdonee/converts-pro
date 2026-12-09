'use client';

import React, {useCallback, useEffect, useRef, useState, useSyncExternalStore} from 'react';
import Link from 'next/link';
import {AlertTriangle, ArrowRight, Link2, RefreshCw, WifiOff} from 'lucide-react';
import {doesToolSupportLocalMode, getToolById, type ToolConfig} from '@/config/tools';
import {ProcessingModeSwitch, type ExecutionModeChoice} from '@/features/jobs/ProcessingModeSwitch';
import {executeLocalBrowserJob} from '@/lib/local-processing/LocalProcessingAdapter';
import {
  FileConvertApiError,
  type JobOutputItem,
  type JobStatusResponse,
  type ToolSettings,
  type WorkflowStatusResponse,
  type WorkflowStepInput,
} from '@/contracts/api';
import {RecipeBuilder} from '@/features/jobs/RecipeBuilder';
import {useAppContext} from '@/components/providers/AppContext';
import {PrivacyNotice} from '@/components/compliance/ComplianceNotices';
import {ErrorState} from '@/components/ui/StateBlocks';
import {DemoStateSwitcher, type WorkspaceUiState} from '@/features/jobs/DemoStateSwitcher';
import {ExpiredFileState, JobProgressPanel, ResultCard} from '@/features/jobs/JobResultViews';
import {ToolSettingsPanel} from '@/features/tool-settings/ToolSettingsPanel';
import {SortableFileGrid, type SelectedWorkspaceFile} from '@/features/upload/SortableFileGrid';
import {UploadDropzone} from '@/features/upload/UploadDropzone';
import {trackEvent} from '@/lib/analytics';
import {buildMockOutputsForTool} from '@/lib/mock-api/fixtures';
import {isValidHexColor, parsePageRanges, validateBatchForTool} from '@/lib/tool-validation';

interface ToolWorkspaceProps {
  tool: ToolConfig;
  initialSourceOutputId?: string;
  initialFromTool?: string;
  compactHeroMode?: boolean;
}

const subscribeNoop = () => () => {};

function useIsClient(): boolean {
  return useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false,
  );
}

// Valid 1x1 transparent PNG so browser image previews decode cleanly
const SAMPLE_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

function createSampleFileForTool(tool: ToolConfig, index = 1): File {
  const ext = tool.allowedExtensions[0] || '.png';
  const mime = tool.allowedMimeTypes[0] || 'image/png';
  const name = tool.acceptMultiple ? `sample-item-${index}${ext}` : `sample-document${ext}`;

  if (mime.startsWith('image/') && typeof atob === 'function') {
    const raw = atob(SAMPLE_PNG_BASE64);
    const bytes = new Uint8Array(48 * 1024);
    for (let i = 0; i < raw.length; i++) {
      bytes[i] = raw.charCodeAt(i);
    }
    return new File([bytes], name, {type: 'image/png'});
  }

  const fakeBytes = new Uint8Array(48 * 1024);
  if (mime === 'application/pdf') {
    const header = '%PDF-1.4\n% Demo fixture\n';
    for (let i = 0; i < header.length; i++) {
      fakeBytes[i] = header.charCodeAt(i);
    }
  }
  return new File([fakeBytes], name, {type: mime});
}

export function ToolWorkspace({
  tool,
  initialSourceOutputId,
  initialFromTool,
  compactHeroMode = false,
}: ToolWorkspaceProps) {
  const {api, usage, addToast, refreshUsage} = useAppContext();
  const effectiveTool: ToolConfig = {
    ...tool,
    maxFileSizeBytes: usage?.maxFileBytes
      ? Math.max(tool.maxFileSizeBytes, usage.maxFileBytes)
      : tool.maxFileSizeBytes,
    maxBatchTotalBytes: usage?.maxBatchTotalBytes
      ? Math.max(tool.maxBatchTotalBytes, usage.maxBatchTotalBytes)
      : tool.maxBatchTotalBytes,
    maxPages: tool.maxPages
      ? tool.maxPages <= 10
        ? (usage?.ocrMaxPages ?? tool.maxPages)
        : (usage?.maxPdfPages ?? tool.maxPages)
      : undefined,
  };
  const isClient = useIsClient();

  const [uiState, setUiState] = useState<WorkspaceUiState>(initialSourceOutputId ? 'selected' : 'idle');
  const [selectedFiles, setSelectedFiles] = useState<SelectedWorkspaceFile[]>([]);
  const [chainedOutputId, setChainedOutputId] = useState<string | undefined>(initialSourceOutputId);
  const [settings, setSettings] = useState<ToolSettings>(tool.defaultSettings);
  const [recipeExtraSteps, setRecipeExtraSteps] = useState<WorkflowStepInput[]>([]);
  const [isDragActive, setIsDragActive] = useState(false);
  const [isPasteActive, setIsPasteActive] = useState(false);

  const [progressStage, setProgressStage] = useState('Uploading');
  const [progressPercent, setProgressPercent] = useState<number | null>(null);
  const supportsLocal = doesToolSupportLocalMode(tool) && !chainedOutputId;
  const [executionMode, setExecutionMode] = useState<ExecutionModeChoice>(() =>
    doesToolSupportLocalMode(tool) && !initialSourceOutputId ? 'browser' : 'server',
  );
  const [localOutputBlobs, setLocalOutputBlobs] = useState<Map<string, {blob: Blob; filename: string}>>(
    () => new Map(),
  );
  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const [completedJob, setCompletedJob] = useState<JobStatusResponse | null>(null);
  const [errorInfo, setErrorInfo] = useState<{code?: string; title: string; message: string} | null>(null);

  const addMoreInputRef = useRef<HTMLInputElement | null>(null);
  const pollCancelledRef = useRef(false);

  useEffect(() => {
    return () => {
      pollCancelledRef.current = true;
    };
  }, []);

  const resetWorkspace = useCallback(() => {
    pollCancelledRef.current = true;
    setSelectedFiles([]);
    setChainedOutputId(undefined);
    setActiveJobId(null);
    setCompletedJob(null);
    setErrorInfo(null);
    setProgressPercent(null);
    setUiState('idle');
  }, []);

  const handleFilesAdded = useCallback(
    (incoming: File[], source: 'drop' | 'picker' | 'paste' | 'sample') => {
      if (source === 'paste') {
        setIsPasteActive(true);
        setTimeout(() => setIsPasteActive(false), 600);
      }

      const wrapped: SelectedWorkspaceFile[] = incoming.map((file, i) => ({
        id: `sel_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 6)}`,
        file,
        source,
      }));

      const nextList = tool.acceptMultiple ? [...selectedFiles, ...wrapped] : wrapped.slice(0, 1);

      const batchCheck = validateBatchForTool(
        nextList.map((item) => item.file),
        tool,
      );

      if (!batchCheck.valid) {
        setErrorInfo({
          code: batchCheck.code || 'UNSUPPORTED_FORMAT',
          title: 'File validation failed',
          message: batchCheck.reason || 'Unsupported file selection.',
        });
        setUiState('invalid');
        return;
      }

      setChainedOutputId(undefined);
      setErrorInfo(null);
      setCompletedJob(null);
      setSelectedFiles(nextList);
      setUiState('selected');
      trackEvent('tool_selected', {toolId: tool.toolId, fileCount: nextList.length});
    },
    [selectedFiles, tool],
  );

  const handleLoadSampleFixture = useCallback(() => {
    const sampleFiles =
      tool.minFiles > 1
        ? [createSampleFileForTool(tool, 1), createSampleFileForTool(tool, 2)]
        : [createSampleFileForTool(tool, 1)];
    handleFilesAdded(sampleFiles, 'sample');
  }, [handleFilesAdded, tool]);

  const handleReorder = (fromIndex: number, toIndex: number) => {
    if (toIndex < 0 || toIndex >= selectedFiles.length) return;
    setSelectedFiles((prev) => {
      const copy = [...prev];
      const [moved] = copy.splice(fromIndex, 1);
      copy.splice(toIndex, 0, moved);
      return copy;
    });
  };

  const handleRemoveFile = (id: string) => {
    const remaining = selectedFiles.filter((f) => f.id !== id);
    setSelectedFiles(remaining);
    if (remaining.length === 0) {
      setUiState('idle');
      setErrorInfo(null);
    }
  };

  const validateStepConfig = (stepTool: ToolConfig, stepSettings: ToolSettings, stepLabel: string): string | null => {
    if (
      (stepTool.settingsKind === 'png-to-jpg' || stepTool.settingsKind === 'svg-to-jpg') &&
      stepSettings.backgroundColor &&
      !isValidHexColor(stepSettings.backgroundColor)
    ) {
      return `${stepLabel}: Background fill must be a valid 6-digit hex color (e.g. #FFFFFF).`;
    }
    if (
      (stepTool.settingsKind === 'split-pdf' ||
        stepTool.settingsKind === 'pdf-to-jpg' ||
        stepTool.settingsKind === 'pdf-to-png' ||
        stepTool.settingsKind === 'rotate-pdf') &&
      stepSettings.pageRangeMode === 'CUSTOM'
    ) {
      const maxP =
        stepTool.maxPages && stepTool.maxPages <= 10
          ? (usage?.ocrMaxPages ?? stepTool.maxPages)
          : (usage?.maxPdfPages ?? stepTool.maxPages ?? 50);
      const check = parsePageRanges(stepSettings.pageRanges || '', maxP);
      if (!check.valid) return `${stepLabel}: ${check.error || 'Invalid page range.'}`;
    }
    if (stepTool.settingsKind === 'organize-pdf') {
      const check = parsePageRanges(
        stepSettings.pageOrder || '',
        usage?.maxPdfPages ?? stepTool.maxPages ?? 50,
      );
      if (!check.valid) return `${stepLabel}: ${check.error || 'Enter a valid page order such as 2, 1, 3-5.'}`;
    }
    if (stepTool.settingsKind === 'delete-pdf-pages') {
      const check = parsePageRanges(
        stepSettings.deletePages || '',
        usage?.maxPdfPages ?? stepTool.maxPages ?? 50,
      );
      if (!check.valid) return `${stepLabel}: ${check.error || 'Enter valid page numbers to delete (e.g. 2, 4-5).'}`;
    }
    if (stepTool.settingsKind === 'protect-pdf' || stepTool.settingsKind === 'unlock-pdf') {
      const pw = (stepSettings.pdfPassword || '').trim();
      if (pw.length < 4) {
        return `${stepLabel} (${stepTool.title}): Enter a PDF password of at least 4 characters.`;
      }
    }
    if (
      (stepTool.settingsKind === 'watermark-image' || stepTool.settingsKind === 'watermark-pdf') &&
      !(stepSettings.watermarkText || '').trim()
    ) {
      return `${stepLabel} (${stepTool.title}): Enter watermark text.`;
    }
    return null;
  };

  const validateSettingsBeforeSubmit = (): string | null => {
    const primaryErr = validateStepConfig(tool, settings, 'Step 01');
    if (primaryErr) return primaryErr;

    for (let i = 0; i < recipeExtraSteps.length; i++) {
      const extra = recipeExtraSteps[i];
      const extraTool = getToolById(extra.toolId);
      if (extraTool) {
        const stepErr = validateStepConfig(
          extraTool,
          extra.settings || extraTool.defaultSettings,
          `Step 0${i + 2}`,
        );
        if (stepErr) return stepErr;
      }
    }
    return null;
  };

  const handleRunJob = async () => {
    const settingsError = validateSettingsBeforeSubmit();
    if (settingsError) {
      setErrorInfo({code: 'UNSUPPORTED_FORMAT', title: 'Check step parameters', message: settingsError});
      addToast({
        title: 'Check step parameters',
        description: settingsError,
        tone: 'error',
      });
      return;
    }

    if (!chainedOutputId) {
      const batchCheck = validateBatchForTool(
        selectedFiles.map((f) => f.file),
        tool,
      );
      if (!batchCheck.valid) {
        setErrorInfo({
          code: batchCheck.code || 'UNSUPPORTED_FORMAT',
          title: 'Cannot start task',
          message: batchCheck.reason || 'Please check your selected files.',
        });
        setUiState('invalid');
        return;
      }
    }

    pollCancelledRef.current = false;
    setErrorInfo(null);

    // Local Browser Zero-Upload Execution Path
    if (supportsLocal && executionMode === 'browser') {
      try {
        setUiState('processing');
        setProgressStage('Processing locally in browser (Zero Upload)');
        setProgressPercent(25);
        const localRes = await executeLocalBrowserJob({
          tool,
          files: selectedFiles.map((f) => f.file),
          settings,
          onStage: (stg, pct) => {
            setProgressStage(stg);
            setProgressPercent(pct);
          },
        });
        setLocalOutputBlobs(localRes.localOutputBlobs);
        setCompletedJob(localRes.job);
        setUiState('completed');
        addToast({
          title: 'Processed locally in browser',
          description: 'Zero bytes were uploaded to the server.',
          tone: 'success',
        });
        return;
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Browser could not complete local processing. You can switch to Cloud Worker mode and retry.';
        setErrorInfo({
          code: err instanceof FileConvertApiError ? err.code : 'PROCESSING_FAILED',
          title: 'Local browser processing stopped',
          message: msg,
        });
        setUiState('failed');
        return;
      }
    }

    setLocalOutputBlobs(new Map());
    trackEvent('upload_started', {
      toolId: tool.toolId,
      fileCount: chainedOutputId ? 1 : selectedFiles.length,
      totalBytes: selectedFiles.reduce((s, f) => s + f.file.size, 0),
    });

    try {
      const uploadIds: string[] = [];

      if (!chainedOutputId) {
        setUiState('uploading');
        for (let i = 0; i < selectedFiles.length; i++) {
          const item = selectedFiles[i].file;
          setProgressStage(
            selectedFiles.length > 1 ? `Uploading file ${i + 1} of ${selectedFiles.length}` : 'Uploading file',
          );
          setProgressPercent(0);

          const init = await api.initiateUpload({
            toolId: tool.toolId,
            filename: item.name,
            sizeBytes: item.size,
            mimeType: item.type || tool.allowedMimeTypes[0] || 'application/octet-stream',
          });

          const putRes = await api.uploadToPresignedUrl(
            init.presignedPutUrl,
            item,
            init.requiredHeaders,
            (pct) => {
              const overall = Math.round(((i + pct / 100) / selectedFiles.length) * 100);
              setProgressPercent(overall);
            },
          );

          await api.completeUpload(init.uploadId, {
            sizeBytes: item.size,
            etag: putRes.etag,
          });
          uploadIds.push(init.uploadId);
        }
      }

      setUiState('queued');
      setProgressStage(
        recipeExtraSteps.length > 0
          ? `Starting ${1 + recipeExtraSteps.length}-step recipe`
          : 'Queued for worker',
      );
      setProgressPercent(null);

      // Multi-Step Recipe Workflow Execution Path (2-3 steps)
      if (recipeExtraSteps.length > 0 && uploadIds.length > 0 && api.mode === 'live') {
        const wfSteps: WorkflowStepInput[] = [
          {toolId: tool.toolId, settings: settings || tool.defaultSettings},
          ...recipeExtraSteps.map((s) => ({
            toolId: s.toolId,
            settings: s.settings || getToolById(s.toolId)?.defaultSettings || {},
          })),
        ];
        const wfRes = await fetch('/api/v1/workflows', {
          method: 'POST',
          credentials: 'include',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({uploadIds, steps: wfSteps}),
        });
        const wfJson = await wfRes.json();
        if (!wfRes.ok) {
          throw new FileConvertApiError({
            code: wfJson?.error?.code || 'PROCESSING_FAILED',
            message: wfJson?.error?.message || 'Could not start multi-step recipe.',
            statusCode: wfRes.status,
          });
        }

        const workflowId: string = wfJson.data.workflowId;
        for (let attempt = 0; attempt < 180; attempt++) {
          if (pollCancelledRef.current) return;
          await new Promise((r) => setTimeout(r, 350));
          if (pollCancelledRef.current) return;

          const pollRes = await fetch(`/api/v1/workflows/${encodeURIComponent(workflowId)}`, {
            credentials: 'include',
          });
          if (!pollRes.ok) continue;
          const pollJson = (await pollRes.json()) as {data: WorkflowStatusResponse};
          const wf = pollJson.data;
          const activeStepObj = wf.steps.find((s) => s.stepOrder === wf.currentStep);

          if (wf.status === 'processing' || wf.status === 'queued') {
            setUiState('processing');
            setProgressStage(
              `Recipe Step ${wf.currentStep} of ${wf.totalSteps}: ${activeStepObj?.toolTitle || 'Processing'}`,
            );
            setProgressPercent(Math.round(((wf.currentStep - 0.5) / wf.totalSteps) * 100));
          } else if (wf.status === 'completed' && wf.finalJob) {
            setCompletedJob(wf.finalJob);
            setUiState('completed');
            await refreshUsage();
            return;
          } else if (wf.status === 'failed') {
            setErrorInfo({
              code: wf.errorCode || 'PROCESSING_FAILED',
              title: `Recipe stopped at Step ${wf.currentStep}`,
              message: wf.errorMessage || 'A step in the recipe could not be completed.',
            });
            setUiState('failed');
            return;
          }
        }
        return;
      }

      const created = await api.createJob({
        toolId: tool.toolId,
        ...(chainedOutputId ? {sourceJobOutputId: chainedOutputId} : {uploadIds}),
        settings,
        idempotencyKey: `idem_${tool.toolId}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      });

      setActiveJobId(created.jobId);

      // Poll until terminal state (up to ~60 seconds)
      for (let attempt = 0; attempt < 180; attempt++) {
        if (pollCancelledRef.current) return;
        await new Promise((r) => setTimeout(r, 320));
        if (pollCancelledRef.current) return;

        const job = await api.getJob(created.jobId);
        if (job.status === 'queued') {
          setUiState('queued');
          setProgressStage(job.stage || 'Queued for worker');
          setProgressPercent(job.progress);
        } else if (job.status === 'processing') {
          setUiState('processing');
          setProgressStage(job.stage || 'Processing');
          setProgressPercent(job.progress);
        } else if (job.status === 'completed') {
          setCompletedJob(job);
          setUiState('completed');
          trackEvent('job_completed', {toolId: tool.toolId});
          await refreshUsage();
          return;
        } else if (job.status === 'expired') {
          setUiState('expired');
          return;
        } else if (job.status === 'failed') {
          setErrorInfo({
            code: job.errorCode || 'PROCESSING_FAILED',
            title: 'Processing failed',
            message: job.errorMessage || 'The worker could not process this file.',
          });
          setUiState('failed');
          trackEvent('job_failed', {toolId: tool.toolId, errorCode: job.errorCode || 'PROCESSING_FAILED'});
          return;
        } else if (job.status === 'cancelled') {
          resetWorkspace();
          return;
        }
      }
    } catch (err) {
      if (err instanceof FileConvertApiError) {
        if (err.code === 'QUOTA_EXCEEDED') {
          setErrorInfo({code: err.code, title: 'Daily free limit reached', message: err.message});
          setUiState('quota-reached');
        } else if (err.code === 'NETWORK_OR_CORS_BLOCKED') {
          setErrorInfo({code: err.code, title: 'Upload blocked by network or browser extension', message: err.message});
          setUiState('network-blocked');
        } else if (err.code === 'JOB_EXPIRED') {
          setUiState('expired');
        } else {
          setErrorInfo({code: err.code, title: 'Task failed', message: err.message});
          setUiState('failed');
        }
        trackEvent('job_failed', {toolId: tool.toolId, errorCode: err.code});
      } else {
        setErrorInfo({
          code: 'PROCESSING_FAILED',
          title: 'Unexpected error',
          message: 'Something went wrong while running this task. Please try again.',
        });
        setUiState('failed');
      }
    }
  };

  const handleCancelQueued = async () => {
    pollCancelledRef.current = true;
    if (activeJobId) {
      try {
        await api.deleteJob(activeJobId);
      } catch {
        // Ignore cleanup errors on cancel
      }
    }
    addToast({title: 'Job cancelled', tone: 'info'});
    resetWorkspace();
  };

  const triggerDownloadResponse = (res: {
    downloadUrl: string;
    filename: string;
    isMock?: boolean;
    mockContent?: string;
  }) => {
    if (res.isMock) {
      const textPayload = res.mockContent || '[DEMO FIXTURE - NO REAL FILE CONVERTED]';
      const a = document.createElement('a');
      a.href = `data:text/plain;charset=utf-8,${encodeURIComponent(textPayload)}`;
      a.download = `${res.filename}.demo.txt`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      addToast({
        title: 'Demo fixture downloaded',
        description: `${res.filename}.demo.txt (Mock Mode, no real file converted)`,
        tone: 'info',
      });
      return;
    }

    const a = document.createElement('a');
    a.href = res.downloadUrl;
    a.download = res.filename;
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const handleDownloadOutput = async (output: JobOutputItem) => {
    if (!completedJob) return;
    const localBlobEntry = localOutputBlobs.get(output.outputId);
    if (localBlobEntry) {
      const url = URL.createObjectURL(localBlobEntry.blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = localBlobEntry.filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      return;
    }
    trackEvent('download_clicked', {toolId: tool.toolId, isArchive: false});
    try {
      const res = await api.getDownloadUrl(completedJob.jobId, {outputId: output.outputId});
      triggerDownloadResponse(res);
    } catch (err) {
      if (err instanceof FileConvertApiError && err.code === 'JOB_EXPIRED') {
        setUiState('expired');
      } else {
        addToast({title: 'Download failed', description: 'Could not obtain a signed download URL.', tone: 'error'});
      }
    }
  };

  const handleDownloadArchive = async () => {
    if (!completedJob) return;
    trackEvent('download_clicked', {toolId: tool.toolId, isArchive: true});
    try {
      const res = await api.getDownloadUrl(completedJob.jobId, {archive: true});
      triggerDownloadResponse(res);
    } catch (err) {
      if (err instanceof FileConvertApiError && err.code === 'JOB_EXPIRED') {
        setUiState('expired');
      } else {
        addToast({title: 'Archive download failed', tone: 'error'});
      }
    }
  };

  const handleDeleteNow = async () => {
    if (!completedJob) return;
    await api.deleteJob(completedJob.jobId);
    trackEvent('job_deleted_manually', {toolId: tool.toolId});
    addToast({
      title: 'Files deleted immediately',
      description: 'Input and output artifacts were cleared from storage.',
      tone: 'success',
    });
    resetWorkspace();
  };

  const handleDemoStatePreview = (nextState: WorkspaceUiState) => {
    pollCancelledRef.current = true;
    setIsDragActive(nextState === 'drag-hover');
    setErrorInfo(null);

    if (nextState === 'idle') {
      resetWorkspace();
      return;
    }

    if (nextState === 'drag-hover') {
      setSelectedFiles([]);
      setCompletedJob(null);
      setUiState('drag-hover');
      return;
    }

    if (nextState === 'selected') {
      const samples =
        tool.minFiles > 1
          ? [createSampleFileForTool(tool, 1), createSampleFileForTool(tool, 2)]
          : [createSampleFileForTool(tool, 1)];
      setSelectedFiles(samples.map((file, idx) => ({id: `demo_${idx}`, file, source: 'sample'})));
      setCompletedJob(null);
      setUiState('selected');
      return;
    }

    if (nextState === 'invalid') {
      setErrorInfo({
        code: 'UNSUPPORTED_FORMAT',
        title: 'Unsupported file format or signature',
        message: `"notes.exe" cannot be processed by ${tool.title}. Allowed formats: ${tool.allowedExtensions.join(', ').toUpperCase()}.`,
      });
      setUiState('invalid');
      return;
    }

    if (nextState === 'uploading') {
      setProgressStage('Uploading to private storage');
      setProgressPercent(64);
      setUiState('uploading');
      return;
    }

    if (nextState === 'queued') {
      setProgressStage('Queued for worker');
      setProgressPercent(null);
      setUiState('queued');
      return;
    }

    if (nextState === 'processing') {
      setProgressStage(tool.isOcr ? 'Running OCR' : tool.multiOutput ? 'Packaging output' : 'Converting');
      setProgressPercent(72);
      setUiState('processing');
      return;
    }

    if (nextState === 'completed') {
      const mockJobId = `job_preview_${tool.toolId}`;
      const originalBytes = 2_450_000;
      const {outputs, archiveOutput, extractedText} = buildMockOutputsForTool({
        tool,
        jobId: mockJobId,
        inputFilenames: [`sample-input${tool.allowedExtensions[0] || '.png'}`],
        originalTotalBytes: originalBytes,
        settings,
      });
      setCompletedJob({
        jobId: mockJobId,
        toolId: tool.toolId,
        status: 'completed',
        stage: 'Completed',
        progress: 100,
        createdAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 58 * 60 * 1000).toISOString(),
        originalTotalBytes: originalBytes,
        inputSummary: [
          {
            uploadId: 'upl_preview',
            filename: `sample-input${tool.allowedExtensions[0] || '.png'}`,
            mimeType: tool.allowedMimeTypes[0] || 'image/png',
            sizeBytes: originalBytes,
            sequenceOrder: 1,
          },
        ],
        outputs,
        archiveOutput,
        extractedText,
        isMockResult: true,
      });
      setUiState('completed');
      return;
    }

    if (nextState === 'failed') {
      setErrorInfo({
        code: 'INVALID_FILE_SIGNATURE',
        title: 'File signature mismatch',
        message: 'The uploaded file header does not match its extension. Please export or re-save the file and retry.',
      });
      setUiState('failed');
      return;
    }

    if (nextState === 'expired') {
      setCompletedJob(null);
      setUiState('expired');
      return;
    }

    if (nextState === 'quota-reached') {
      setErrorInfo({
        code: 'QUOTA_EXCEEDED',
        title: 'Daily free quota reached (5 of 5 tasks used)',
        message: 'Your guest daily allowance resets at 00:00 UTC. Optional free registration raises the daily allowance to 10 tasks.',
      });
      setUiState('quota-reached');
      return;
    }

    if (nextState === 'network-blocked') {
      setErrorInfo({
        code: 'NETWORK_OR_CORS_BLOCKED',
        title: 'Direct storage upload blocked',
        message:
          'A browser privacy extension, firewall, or CORS policy interrupted the presigned PUT transfer to storage. Temporarily allow this site or check your connection and retry.',
      });
      setUiState('network-blocked');
    }
  };

  const canSubmit =
    !['uploading', 'queued', 'processing'].includes(uiState) &&
    (Boolean(chainedOutputId) || selectedFiles.length >= tool.minFiles);

  return (
    <div data-testid="tool-workspace" data-state={uiState} className="space-y-3">
      {/* Hidden input for "Add more" button in SortableFileGrid */}
      {isClient ? (
        <input
          ref={addMoreInputRef}
          type="file"
          tabIndex={-1}
          suppressHydrationWarning
          accept={tool.allowedExtensions.join(',')}
          multiple={tool.acceptMultiple}
          className="sr-only"
          aria-label="Add more files"
          onChange={(e) => {
            const picked = Array.from(e.target.files || []);
            if (picked.length > 0) handleFilesAdded(picked, 'picker');
            e.target.value = '';
          }}
        />
      ) : null}

      {chainedOutputId ? (
        <div className="panel-accent flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 text-xs text-ink-2">
          <div className="flex items-center gap-2">
            <Link2 className="h-4 w-4 text-accent-deep" aria-hidden="true" />
            <span>
              Chained from previous output{' '}
              <span className="mono font-semibold text-ink">{chainedOutputId}</span>
              {initialFromTool ? ` (${initialFromTool})` : ''}. No re-upload required.
            </span>
          </div>
          <button type="button" onClick={resetWorkspace} className="key key-sm key-ghost">
            Use a different file
          </button>
        </div>
      ) : null}

      {supportsLocal ? (
        <ProcessingModeSwitch
          mode={executionMode}
          disabled={['uploading', 'queued', 'processing'].includes(uiState)}
          onChange={setExecutionMode}
        />
      ) : null}

      {/* Reserved vertical workspace container to minimize CLS across state transitions */}
      <div className="min-h-[240px] space-y-3">
        {uiState === 'uploading' || uiState === 'queued' || uiState === 'processing' ? (
          <JobProgressPanel
            status={uiState}
            stage={progressStage}
            progress={progressPercent}
            onCancel={uiState === 'queued' ? handleCancelQueued : undefined}
          />
        ) : uiState === 'completed' && completedJob ? (
          <ResultCard
            tool={tool}
            job={completedJob}
            isMockMode={api.mode === 'mock' && localOutputBlobs.size === 0}
            originalFile={selectedFiles[0]?.file}
            localOutputBlob={
              completedJob.outputs[0]
                ? localOutputBlobs.get(completedJob.outputs[0].outputId)?.blob
                : undefined
            }
            onDownloadOutput={handleDownloadOutput}
            onDownloadArchive={handleDownloadArchive}
            onDeleteNow={handleDeleteNow}
            onConvertAnother={resetWorkspace}
            onExpired={() => setUiState('expired')}
          />
        ) : uiState === 'expired' ? (
          <ExpiredFileState onReset={resetWorkspace} />
        ) : (
          <>
            {(uiState === 'idle' || uiState === 'drag-hover' || uiState === 'invalid') && !chainedOutputId ? (
              <UploadDropzone
                tool={tool}
                isDragActive={isDragActive || uiState === 'drag-hover'}
                isPasteActive={isPasteActive}
                onDragActiveChange={(active) => {
                  setIsDragActive(active);
                  if (selectedFiles.length === 0) {
                    setUiState(active ? 'drag-hover' : errorInfo ? 'invalid' : 'idle');
                  }
                }}
                onFilesAdded={handleFilesAdded}
                onLoadSampleFixture={handleLoadSampleFixture}
                showSampleAction={api.mode === 'mock'}
              />
            ) : null}

            {uiState === 'invalid' && errorInfo ? (
              <ErrorState
                title={errorInfo.title}
                description={errorInfo.message}
                errorCode={errorInfo.code}
                action={
                  <button type="button" onClick={resetWorkspace} className="key key-sm key-danger">
                    Dismiss
                  </button>
                }
              />
            ) : null}

            {uiState === 'failed' && errorInfo ? (
              <ErrorState
                title={errorInfo.title}
                description={errorInfo.message}
                errorCode={errorInfo.code}
                action={
                  <>
                    <button
                      type="button"
                      onClick={() => setUiState(selectedFiles.length > 0 || chainedOutputId ? 'selected' : 'idle')}
                      className="key key-sm key-primary"
                    >
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Try again</span>
                    </button>
                    <Link href="/support" className="key key-sm key-quiet">
                      Report issue
                    </Link>
                  </>
                }
              />
            ) : null}

            {uiState === 'quota-reached' && errorInfo ? (
              <div className="panel-warn p-4">
                <div className="flex items-start gap-3">
                  <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-warning" aria-hidden="true" />
                  <div className="flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-semibold text-ink">{errorInfo.title}</h3>
                      <span className="mono text-[11px] font-medium text-muted">QUOTA_EXCEEDED</span>
                    </div>
                    <p className="mt-1 text-sm text-ink-2">{errorInfo.message}</p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Link href="/register" className="key key-sm key-primary">
                        <span>Optional free account (10/day)</span>
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </Link>
                      <Link href="/pricing" className="key key-sm key-quiet">
                        View limits and plans
                      </Link>
                    </div>
                  </div>
                </div>
              </div>
            ) : null}

            {uiState === 'network-blocked' && errorInfo ? (
              <div className="cut p-4">
                <div className="flex items-start gap-3">
                  <WifiOff className="mt-0.5 h-5 w-5 shrink-0 text-error" aria-hidden="true" />
                  <div className="flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-semibold text-ink">{errorInfo.title}</h3>
                      <span className="mono text-[11px] font-medium text-error">
                        NETWORK_OR_CORS_BLOCKED
                      </span>
                    </div>
                    <p className="mt-1 text-sm leading-relaxed text-ink-2">{errorInfo.message}</p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button type="button" onClick={handleRunJob} className="key key-sm key-primary">
                        <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Retry upload</span>
                      </button>
                      <button type="button" onClick={resetWorkspace} className="key key-sm key-quiet">
                        Reset
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ) : null}

            {selectedFiles.length > 0 ? (
              <SortableFileGrid
                tool={tool}
                files={selectedFiles}
                onReorder={handleReorder}
                onRemove={handleRemoveFile}
                onAddMoreClick={() => addMoreInputRef.current?.click()}
                onClearAll={resetWorkspace}
              />
            ) : null}

            {selectedFiles.length > 0 || chainedOutputId || !compactHeroMode ? (
              <ToolSettingsPanel
                tool={tool}
                settings={settings}
                onChange={(next) => {
                  setSettings(next);
                  if (errorInfo) setErrorInfo(null);
                }}
              />
            ) : null}

            {!compactHeroMode && executionMode === 'server' && !chainedOutputId ? (
              <RecipeBuilder
                primaryTool={tool}
                primarySettings={settings}
                extraSteps={recipeExtraSteps}
                disabled={['uploading', 'queued', 'processing'].includes(uiState)}
                onChangeExtraSteps={(nextSteps) => {
                  setRecipeExtraSteps(nextSteps);
                  if (errorInfo) setErrorInfo(null);
                }}
              />
            ) : null}

            {errorInfo && uiState === 'selected' ? (
              <ErrorState
                title={errorInfo.title}
                description={errorInfo.message}
                errorCode={errorInfo.code}
              />
            ) : null}

            {(selectedFiles.length > 0 || chainedOutputId) && (
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-rule pt-3">
                <p className="text-xs text-muted">
                  {api.mode === 'mock'
                    ? 'Mock mode active: simulates upload and worker stages without modifying real files.'
                    : 'Files upload directly to private storage and expire in 1 hour.'}
                </p>
                <button
                  type="button"
                  disabled={!canSubmit}
                  onClick={handleRunJob}
                  data-testid="primary-action-button"
                  className="key key-primary"
                >
                  <span>
                    {recipeExtraSteps.length > 0
                      ? `Run ${1 + recipeExtraSteps.length}-Step Recipe`
                      : tool.primaryActionLabel}
                  </span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {!compactHeroMode ? <PrivacyNotice compact /> : null}

      <DemoStateSwitcher apiMode={api.mode} activeState={uiState} onSelectState={handleDemoStatePreview} />
    </div>
  );
}
