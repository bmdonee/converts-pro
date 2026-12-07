export type AnalyticsEventName =
  | 'tool_selected'
  | 'upload_started'
  | 'job_completed'
  | 'job_failed'
  | 'tool_chained'
  | 'download_clicked'
  | 'job_deleted_manually';

export interface AnalyticsPayload {
  toolId: string;
  fileCount?: number;
  totalBytes?: number;
  targetToolId?: string;
  errorCode?: string;
  isArchive?: boolean;
}

/**
 * Privacy-safe analytics hook.
 * Strictly prohibits logging or transmitting file contents, personal filenames, or signed URLs.
 */
export function trackEvent(event: AnalyticsEventName, payload: AnalyticsPayload): void {
  const sanitizedPayload: AnalyticsPayload = {
    toolId: payload.toolId,
    ...(typeof payload.fileCount === 'number' ? {fileCount: payload.fileCount} : {}),
    ...(typeof payload.totalBytes === 'number' ? {totalBytes: payload.totalBytes} : {}),
    ...(payload.targetToolId ? {targetToolId: payload.targetToolId} : {}),
    ...(payload.errorCode ? {errorCode: payload.errorCode} : {}),
    ...(typeof payload.isArchive === 'boolean' ? {isArchive: payload.isArchive} : {}),
  };

  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(
      new CustomEvent('fileconvert:analytics', {
        detail: {event, payload: sanitizedPayload, timestamp: new Date().toISOString()},
      }),
    );
  }
}
