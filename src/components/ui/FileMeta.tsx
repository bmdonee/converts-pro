import React from 'react';
import {formatBytes} from '@/lib/tool-validation';

export function FileTypeBadge({mimeOrExt, filename}: {mimeOrExt?: string; filename?: string}) {
  let label = 'FILE';
  const source = (mimeOrExt || filename || '').toLowerCase();
  if (source.includes('png')) label = 'PNG';
  else if (source.includes('jpeg') || source.includes('jpg')) label = 'JPG';
  else if (source.includes('webp')) label = 'WEBP';
  else if (source.includes('pdf')) label = 'PDF';
  else if (source.includes('wordprocessingml') || source.endsWith('.docx')) label = 'DOCX';
  else if (source.includes('spreadsheetml') || source.endsWith('.xlsx')) label = 'XLSX';
  else if (source.includes('presentationml') || source.endsWith('.pptx')) label = 'PPTX';
  else if (source.includes('csv') || source.endsWith('.csv')) label = 'CSV';
  else if (source.includes('html') || source.endsWith('.html') || source.endsWith('.htm')) label = 'HTML';
  else if (source.includes('icon') || source.endsWith('.ico')) label = 'ICO';
  else if (source.includes('zip')) label = 'ZIP';
  else if (source.includes('plain') || source.endsWith('.txt')) label = 'TXT';
  else if (source.endsWith('.md')) label = 'MD';

  return <span className="tag">{label}</span>;
}

export function FileSizeLabel({bytes, className = ''}: {bytes: number; className?: string}) {
  return <span className={`mono text-xs text-muted ${className}`}>{formatBytes(bytes)}</span>;
}
