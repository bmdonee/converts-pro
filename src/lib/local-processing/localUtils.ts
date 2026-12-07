export function stripExtension(filename: string): string {
  const idx = filename.lastIndexOf('.');
  const raw = idx === -1 ? filename : filename.slice(0, idx);
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_') || 'file';
}