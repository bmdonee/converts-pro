export const DEFAULT_LIMITS = {
  maxFileSizeBytes: 25 * 1024 * 1024, // 25 MB per file
  maxBatchTotalBytes: 50 * 1024 * 1024, // 50 MB total combined batch input
  maxImagePixels: 25_000_000, // 25 megapixels max
  maxDimensionPx: 8000, // 8000x8000 px output cap
  guestDailyJobsLimit: 5,
  registeredFreeDailyJobsLimit: 10,
  guestConcurrencyLimit: 1,
  ocrMaxPages: 10,
  pdfToJpgMaxPages: 10,
  pdfMergeSplitMaxPages: 50,
  imagesToPdfMaxFiles: 20,
  mergePdfMaxFiles: 10,
  retentionSeconds: 3600, // 1 hour hard retention
} as const;
