import {type ToolCategory} from '@/contracts/api';

export const CATEGORY_COPY: Record<
  ToolCategory,
  {
    id: ToolCategory;
    title: string;
    shortTitle: string;
    href: string;
    summary: string;
    intro: string;
    seoTitle: string;
    seoDescription: string;
  }
> = {
  images: {
    id: 'images',
    title: 'Image Utilities',
    shortTitle: 'Image Tools',
    href: '/tools/images',
    summary: 'Convert between JPG, PNG, and WebP, reduce image weight, and resize dimensions with EXIF privacy stripping.',
    intro:
      'Convert everyday image formats, compress heavy screenshots and photos, and resize dimensions with aspect-ratio lock. All image tools support direct Ctrl+V clipboard paste and strip private EXIF/GPS camera metadata by default.',
    seoTitle: 'Image Conversion, Compression & Resize Tools | FileConvert.app',
    seoDescription: 'Convert JPG, PNG, and WebP images, compress file sizes, and resize dimensions online with automatic EXIF privacy removal.',
  },
  pdf: {
    id: 'pdf',
    title: 'PDF Utilities',
    shortTitle: 'PDF Tools',
    href: '/tools/pdf',
    summary: 'Assemble images into a PDF, merge, split, compress, rotate, watermark, number pages, or render pages to JPG and PNG.',
    intro:
      'Handle everyday PDF tasks without installing desktop software. Reorder multi-file batches visually, split or organize pages with bundled ZIP downloads, and render PDF pages as sharp JPGs or PNGs.',
    seoTitle: 'PDF Merge, Split, Compress, Organize & Convert Tools | FileConvert.app',
    seoDescription: 'Combine images into PDF, merge, split, compress, rotate, watermark, and convert PDF pages to JPG or PNG with 1-hour auto-deletion.',
  },
  documents: {
    id: 'documents',
    title: 'Office & Document Converters',
    shortTitle: 'Document Tools',
    href: '/tools/documents',
    summary: 'Convert Word (DOCX), Excel (XLSX), PowerPoint (PPTX), HTML, and TXT files to PDF, or convert CSV data into XLSX spreadsheets.',
    intro:
      'Convert everyday Office documents, spreadsheets, presentations, and structured text files inside an isolated document workspace with 1-hour automatic file deletion.',
    seoTitle: 'Document Converters — DOCX, XLSX, PPTX, HTML & TXT to PDF | FileConvert.app',
    seoDescription: 'Convert Word (DOCX), Excel (XLSX), PowerPoint (PPTX), HTML, and TXT to PDF, or convert CSV to XLSX online with 1-hour auto-deletion.',
  },
  ocr: {
    id: 'ocr',
    title: 'OCR & Text Extraction',
    shortTitle: 'OCR Tools',
    href: '/tools/ocr',
    summary: 'Extract editable text from screenshots, photos, and PDFs with copy, .TXT, and .MD export.',
    intro:
      'Turn screenshots, scans, and PDFs into clean editable text. Paste screenshots directly with Ctrl+V, extract embedded PDF text with automatic OCR fallback on scanned pages, and export to .TXT or .MD.',
    seoTitle: 'OCR & Text Extraction Tools (Image & PDF to Text) | FileConvert.app',
    seoDescription: 'Extract editable text from images and PDFs online using OCR. Paste screenshots with Ctrl+V and export .TXT or .MD files.',
  },
};

export const UI_COPY = {
  hero: {
    title: 'Convert, Compress, And Extract From Everyday Image and PDF Files',
    // Every File. One Simple Workspace.
    subtitle:
      'Start right away with no account required. transparent limits, and automatic deletion within 1 hour.',
    primaryCta: 'Open Selected Tool',
    secondaryCta: 'Browse All 12 Tools',
  },
  trust: {
    heading: 'Clear privacy & retention practices — without exaggerated claims',
    items: [
      {
        title: '1-hour hard retention',
        description:
          'Uploaded source files, output files, and OCR extracted text are scheduled for automatic deletion within 1 hour of creation.',
      },
      {
        title: 'Immediate manual delete',
        description:
          'Every completed result includes a Delete Files Now action that requests immediate server-side object removal before the 1-hour window ends.',
      },
      {
        title: 'EXIF & GPS stripping on by default',
        description:
          'Image tools remove camera location and device metadata by default; you can override this anytime under Advanced options.',
      },
      {
        title: 'Honest limits & no false claims',
        description:
          'Files upload to private storage for server-side processing (up to 25 MB/file). We do not claim "lossless everything" or "military-grade security".',
      },
    ],
  },
  homeFaqs: [
    {
      question: 'Do I need to create an account before converting files?',
      answer: 'No. Guest usage is the primary workflow—up to 5 free tasks per day and 25 MB per file with no registration wall.',
    },
    {
      question: 'How long are uploaded and converted files stored?',
      answer: 'All uploaded inputs, converted outputs, and extracted OCR text are deleted within 1 hour, and you can trigger immediate deletion right after downloading.',
    },
    {
      question: 'Are my files converted locally in the browser or uploaded?',
      answer: 'Files are uploaded via short-lived presigned storage URLs for isolated processing and deleted within 1 hour. In this frontend preview, mock fixtures simulate the exact lifecycle without transferring real files.',
    },
    {
      question: 'Can I chain one tool output directly into another tool?',
      answer: 'Yes. Result screens include a Continue with this file bar so you can pass your converted output directly into Compress, Resize, PDF, or OCR without re-uploading.',
    },
  ],
  howItWorksSteps: [
    {
      step: '01',
      title: 'Select or paste your file',
      description: 'Drag and drop files, pick from your device, or press Ctrl+V / Cmd+V to paste a screenshot directly.',
    },
    {
      step: '02',
      title: 'Configure essential options',
      description: 'Adjust the key settings you need—such as quality, page order, or background color—with privacy controls tucked cleanly under Advanced options.',
    },
    {
      step: '03',
      title: 'Download, chain, or delete immediately',
      description: 'Download individual files or bundled .ZIP archives, continue straight to another compatible tool, or click Delete Files Now.',
    },
  ],
  mockNotice: {
    banner: 'Frontend Preview (Mock API Mode) — No real files are uploaded or converted.',
    resultTag: '[DEMO MOCK RESULT]',
    authTag: 'Demo Mode: Optional accounts are simulated in this frontend preview. Guest conversions work without an account.',
  },
} as const;
