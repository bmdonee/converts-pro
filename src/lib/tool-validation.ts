import {type ToolConfig} from '@/config/tools';

export interface SelectedFileValidationResult {
  valid: boolean;
  reason?: string;
  code?: 'FILE_TOO_LARGE' | 'UNSUPPORTED_FORMAT' | 'QUOTA_EXCEEDED';
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const exponent = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / Math.pow(1024, exponent);
  return `${value >= 100 || exponent === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[exponent]}`;
}

export function calculateSavingsPercent(originalBytes: number, outputBytes: number): number {
  if (originalBytes <= 0 || outputBytes >= originalBytes) return 0;
  return Math.round(((originalBytes - outputBytes) / originalBytes) * 100);
}

export function getFileExtension(filename: string): string {
  const idx = filename.lastIndexOf('.');
  if (idx === -1) return '';
  return filename.slice(idx).toLowerCase();
}

export function validateSingleFileForTool(
  file: {name: string; size: number; type: string},
  tool: ToolConfig,
): SelectedFileValidationResult {
  if (file.size <= 0) {
    return {
      valid: false,
      code: 'UNSUPPORTED_FORMAT',
      reason: `"${file.name}" is empty (0 bytes). Please choose a valid ${tool.inputLabel} file.`,
    };
  }

  if (file.size > tool.maxFileSizeBytes) {
    return {
      valid: false,
      code: 'FILE_TOO_LARGE',
      reason: `"${file.name}" (${formatBytes(file.size)}) exceeds the ${formatBytes(tool.maxFileSizeBytes)} per-file limit for ${tool.title}.`,
    };
  }

  const ext = getFileExtension(file.name);
  const mime = (file.type || '').toLowerCase();
  const extMatches = ext !== '' && tool.allowedExtensions.includes(ext);
  const mimeMatches = mime !== '' && tool.allowedMimeTypes.includes(mime);

  if (!extMatches && !mimeMatches) {
    return {
      valid: false,
      code: 'UNSUPPORTED_FORMAT',
      reason: `"${file.name}" is not a supported format. ${tool.title} accepts ${tool.allowedExtensions.join(', ').toUpperCase()}.`,
    };
  }

  if (ext !== '' && !extMatches) {
    return {
      valid: false,
      code: 'UNSUPPORTED_FORMAT',
      reason: `Extension "${ext}" is not supported by ${tool.title}. Allowed extensions: ${tool.allowedExtensions.join(', ')}.`,
    };
  }

  return {valid: true};
}

export function validateBatchForTool(
  files: Array<{name: string; size: number; type: string}>,
  tool: ToolConfig,
): SelectedFileValidationResult {
  if (files.length < tool.minFiles) {
    return {
      valid: false,
      code: 'UNSUPPORTED_FORMAT',
      reason: `${tool.title} requires at least ${tool.minFiles} file${tool.minFiles > 1 ? 's' : ''}.`,
    };
  }

  if (files.length > tool.maxFiles) {
    return {
      valid: false,
      code: 'UNSUPPORTED_FORMAT',
      reason: `You selected ${files.length} files, but ${tool.title} allows at most ${tool.maxFiles} file${tool.maxFiles > 1 ? 's' : ''} per job.`,
    };
  }

  for (const file of files) {
    const res = validateSingleFileForTool(file, tool);
    if (!res.valid) return res;
  }

  const totalBytes = files.reduce((acc, f) => acc + f.size, 0);
  if (totalBytes > tool.maxBatchTotalBytes) {
    return {
      valid: false,
      code: 'FILE_TOO_LARGE',
      reason: `Combined file size (${formatBytes(totalBytes)}) exceeds the ${formatBytes(tool.maxBatchTotalBytes)} batch limit for ${tool.title}.`,
    };
  }

  return {valid: true};
}

export interface PageRangeValidationResult {
  valid: boolean;
  pages: number[];
  error?: string;
}

export function parsePageRanges(input: string, maxPages: number): PageRangeValidationResult {
  const cleaned = input.trim();
  if (!cleaned) {
    return {valid: false, pages: [], error: 'Enter at least one page or range (e.g., 1-3, 5).'};
  }

  const parts = cleaned
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0) {
    return {valid: false, pages: [], error: 'Enter a valid page range (e.g., 1-3, 5).'};
  }

  const pageSet = new Set<number>();

  for (const part of parts) {
    if (/^\d+$/.test(part)) {
      const page = Number(part);
      if (page < 1 || page > maxPages) {
        return {valid: false, pages: [], error: `Page ${page} is outside the allowed 1–${maxPages} page limit.`};
      }
      pageSet.add(page);
    } else if (/^\d+\s*-\s*\d+$/.test(part)) {
      const [startStr, endStr] = part.split('-').map((s) => s.trim());
      const start = Number(startStr);
      const end = Number(endStr);
      if (start < 1 || end < 1 || start > end) {
        return {valid: false, pages: [], error: `Invalid range "${part}". Start page must be less than or equal to end page.`};
      }
      if (end > maxPages) {
        return {valid: false, pages: [], error: `Range "${part}" exceeds the ${maxPages}-page limit.`};
      }
      for (let p = start; p <= end; p++) {
        pageSet.add(p);
      }
    } else {
      return {valid: false, pages: [], error: `Could not parse "${part}". Use numbers and hyphens like 1-3, 5.`};
    }
  }

  const pages = Array.from(pageSet).sort((a, b) => a - b);
  return {valid: true, pages};
}

export function formatRemainingTime(expiresAtIso: string, nowMs: number = Date.now()): {
  expired: boolean;
  label: string;
  remainingMs: number;
} {
  const expiresMs = new Date(expiresAtIso).getTime();
  if (!Number.isFinite(expiresMs)) {
    return {expired: true, label: 'Expired', remainingMs: 0};
  }
  const diff = expiresMs - nowMs;
  if (diff <= 0) {
    return {expired: true, label: 'Expired — files deleted', remainingMs: 0};
  }
  const totalSeconds = Math.floor(diff / 1000);
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return {
    expired: false,
    label: `${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s remaining`,
    remainingMs: diff,
  };
}

export function isValidHexColor(hex: string): boolean {
  return /^#([0-9A-Fa-f]{6})$/.test(hex.trim());
}

export function sanitizeCsvCell(value: string | number | boolean): string {
  const str = String(value);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}
