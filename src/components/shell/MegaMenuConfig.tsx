import React from 'react';
import Link from 'next/link';
import {
  Archive,
  BookOpen,
  Code2,
  Combine,
  Crop,
  Eraser,
  FileCheck2,
  FileCode2,
  FileImage,
  FileLock2,
  FileOutput,
  FileSpreadsheet,
  FileText,
  FileType2,
  FlipHorizontal2,
  FolderArchive,
  Hash,
  Image as ImageIcon,
  KeyRound,
  Layers,
  Minimize2,
  Palette,
  PenTool,
  RefreshCw,
  RotateCw,
  Scaling,
  ScanText,
  Scissors,
  ShieldCheck,
  Sparkles,
  Stamp,
  Table2,
  Wrench,
} from 'lucide-react';
import {getToolById, isToolEnabled, type ToolConfig} from '@/config/tools';

export type BadgeColorTone =
  | 'coral'
  | 'emerald'
  | 'amber'
  | 'blue'
  | 'purple'
  | 'indigo'
  | 'teal'
  | 'rose'
  | 'violet'
  | 'cyan';

const BADGE_TONE_CLASSES: Record<BadgeColorTone, string> = {
  coral: 'bg-[#FF6B4A] text-white shadow-2xs',
  emerald: 'bg-[#16A34A] text-white shadow-2xs',
  amber: 'bg-[#F59E0B] text-white shadow-2xs',
  blue: 'bg-[#2563EB] text-white shadow-2xs',
  purple: 'bg-[#9333EA] text-white shadow-2xs',
  indigo: 'bg-[#4F46E5] text-white shadow-2xs',
  teal: 'bg-[#0D9488] text-white shadow-2xs',
  rose: 'bg-[#E11D48] text-white shadow-2xs',
  violet: 'bg-[#7C3AED] text-white shadow-2xs',
  cyan: 'bg-[#0284C7] text-white shadow-2xs',
};

const TOOL_ICON_AND_COLOR: Record<
  string,
  {icon: React.ComponentType<{className?: string}>; tone: BadgeColorTone; labelOverride?: string}
> = {
  // PDF Organize (Coral / Orange)
  'merge-pdf': {icon: Combine, tone: 'coral', labelOverride: 'Merge PDF'},
  'split-pdf': {icon: Scissors, tone: 'coral', labelOverride: 'Split PDF'},
  'delete-pdf-pages': {icon: Eraser, tone: 'coral', labelOverride: 'Remove Pages'},
  'organize-pdf': {icon: Layers, tone: 'coral', labelOverride: 'Organize PDF'},
  'extract-pdf-images': {icon: FileImage, tone: 'coral', labelOverride: 'Extract PDF Images'},

  // PDF Optimize & Recover (Emerald Green)
  'compress-pdf': {icon: Minimize2, tone: 'emerald', labelOverride: 'Compress PDF'},
  'pdf-repair': {icon: Wrench, tone: 'emerald', labelOverride: 'Repair PDF'},
  'pdf-grayscale': {icon: Palette, tone: 'emerald', labelOverride: 'Grayscale PDF'},
  'flatten-pdf': {icon: FileCheck2, tone: 'emerald', labelOverride: 'Flatten PDF Forms'},

  // Convert To & From PDF (Amber / Blue / Teal)
  'images-to-pdf': {icon: FileImage, tone: 'amber', labelOverride: 'JPG / Images to PDF'},
  'tiff-to-pdf': {icon: FileOutput, tone: 'amber', labelOverride: 'TIFF to PDF'},
  'pdf-to-jpg': {icon: ImageIcon, tone: 'amber', labelOverride: 'PDF to JPG'},
  'pdf-to-png': {icon: ImageIcon, tone: 'cyan', labelOverride: 'PDF to PNG'},
  'pdf-to-docx': {icon: FileText, tone: 'blue', labelOverride: 'PDF to WORD'},
  'pdf-table-extractor': {icon: Table2, tone: 'emerald', labelOverride: 'PDF to EXCEL / CSV'},

  // Edit PDF & Security (Purple / Indigo)
  'rotate-pdf': {icon: RotateCw, tone: 'purple', labelOverride: 'Rotate PDF'},
  'page-numbers-pdf': {icon: Hash, tone: 'purple', labelOverride: 'Add Page Numbers'},
  'watermark-pdf': {icon: Stamp, tone: 'purple', labelOverride: 'Add Watermark'},
  'crop-pdf-margins': {icon: Crop, tone: 'purple', labelOverride: 'Crop PDF Margins'},
  'add-signature-pdf': {icon: PenTool, tone: 'indigo', labelOverride: 'Sign PDF'},
  'protect-pdf': {icon: FileLock2, tone: 'indigo', labelOverride: 'Protect PDF'},
  'unlock-pdf': {icon: KeyRound, tone: 'indigo', labelOverride: 'Unlock PDF'},

  // Image Format Conversions (Amber & Cyan)
  'jpg-to-png': {icon: ImageIcon, tone: 'amber', labelOverride: 'JPG to PNG'},
  'png-to-jpg': {icon: ImageIcon, tone: 'amber', labelOverride: 'PNG to JPG'},
  'webp-to-jpg': {icon: RefreshCw, tone: 'amber', labelOverride: 'WEBP to JPG'},
  'jpg-to-webp': {icon: RefreshCw, tone: 'amber', labelOverride: 'JPG to WEBP'},
  'png-to-webp': {icon: RefreshCw, tone: 'cyan', labelOverride: 'PNG to WEBP'},
  'webp-to-png': {icon: RefreshCw, tone: 'cyan', labelOverride: 'WEBP to PNG'},
  'avif-to-jpg': {icon: Sparkles, tone: 'blue', labelOverride: 'AVIF to JPG'},
  'avif-to-png': {icon: Sparkles, tone: 'blue', labelOverride: 'AVIF to PNG'},
  'image-to-avif': {icon: Sparkles, tone: 'blue', labelOverride: 'JPG / PNG to AVIF'},
  'heic-to-jpg': {icon: ImageIcon, tone: 'indigo', labelOverride: 'HEIC to JPG'},
  'heic-to-png': {icon: ImageIcon, tone: 'indigo', labelOverride: 'HEIC to PNG'},

  // Vector, Scanner & Web Icons (Cyan / Teal)
  'svg-to-png': {icon: Code2, tone: 'cyan', labelOverride: 'SVG to PNG'},
  'svg-to-jpg': {icon: Code2, tone: 'cyan', labelOverride: 'SVG to JPG'},
  'tiff-to-jpg': {icon: FileImage, tone: 'teal', labelOverride: 'TIFF to JPG'},
  'tiff-to-png': {icon: FileImage, tone: 'teal', labelOverride: 'TIFF to PNG'},
  'favicon-generator': {icon: Sparkles, tone: 'indigo', labelOverride: 'Favicon (.ICO) Generator'},
  'image-base64': {icon: FileCode2, tone: 'teal', labelOverride: 'Image ↔ Base64'},

  // Edit, Optimize & Privacy Images (Emerald & Purple)
  'image-compressor': {icon: Minimize2, tone: 'emerald', labelOverride: 'Compress Image'},
  'image-resizer': {icon: Scaling, tone: 'purple', labelOverride: 'Resize Image'},
  'crop-image': {icon: Crop, tone: 'purple', labelOverride: 'Crop Image'},
  'rotate-image': {icon: RotateCw, tone: 'purple', labelOverride: 'Rotate Image'},
  'flip-image': {icon: FlipHorizontal2, tone: 'purple', labelOverride: 'Flip Image'},
  'watermark-image': {icon: Stamp, tone: 'purple', labelOverride: 'Watermark Image'},
  'image-grayscale': {icon: Palette, tone: 'indigo', labelOverride: 'Grayscale / B&W'},
  'invert-image': {icon: Palette, tone: 'indigo', labelOverride: 'Invert Colors'},
  'image-metadata': {icon: ShieldCheck, tone: 'emerald', labelOverride: 'EXIF Metadata Remover'},
  'privacy-scrub': {icon: ShieldCheck, tone: 'emerald', labelOverride: 'Privacy Scrub & Verifier'},

  // Office, Ebooks, Web & Data (Blue / Rose / Emerald / Teal)
  'docx-to-pdf': {icon: FileText, tone: 'blue', labelOverride: 'WORD to PDF'},
  'xlsx-to-pdf': {icon: FileSpreadsheet, tone: 'emerald', labelOverride: 'EXCEL to PDF'},
  'pptx-to-pdf': {icon: FileType2, tone: 'coral', labelOverride: 'POWERPOINT to PDF'},
  'html-to-pdf': {icon: Code2, tone: 'amber', labelOverride: 'HTML to PDF'},
  'txt-to-pdf': {icon: FileText, tone: 'cyan', labelOverride: 'TXT to PDF'},
  'markdown-to-pdf': {icon: FileCode2, tone: 'violet', labelOverride: 'Markdown to PDF'},
  'markdown-to-html': {icon: Code2, tone: 'violet', labelOverride: 'Markdown to HTML'},
  'epub-to-pdf': {icon: BookOpen, tone: 'amber', labelOverride: 'EPUB to PDF'},
  'epub-to-txt': {icon: BookOpen, tone: 'amber', labelOverride: 'EPUB to TXT'},
  'csv-to-xlsx': {icon: FileSpreadsheet, tone: 'emerald', labelOverride: 'CSV to EXCEL'},
  'xlsx-to-csv': {icon: Table2, tone: 'emerald', labelOverride: 'EXCEL to CSV'},
  'json-to-csv': {icon: FileCode2, tone: 'teal', labelOverride: 'JSON to CSV'},
  'csv-to-json': {icon: FileCode2, tone: 'teal', labelOverride: 'CSV to JSON'},
  'json-to-xlsx': {icon: FileSpreadsheet, tone: 'teal', labelOverride: 'JSON to EXCEL'},
  'create-zip': {icon: FolderArchive, tone: 'amber', labelOverride: 'Create ZIP Archive'},
  'extract-zip': {icon: Archive, tone: 'amber', labelOverride: 'Extract ZIP (Unzip)'},
  'extract-tar-gz': {icon: Archive, tone: 'amber', labelOverride: 'Extract TAR.GZ'},

  // OCR & Text Intelligence (Violet)
  'image-to-text': {icon: ScanText, tone: 'violet', labelOverride: 'Image to Text (OCR)'},
  'image-to-docx': {icon: FileText, tone: 'violet', labelOverride: 'Image to WORD (OCR)'},
  'pdf-to-text': {icon: ScanText, tone: 'violet', labelOverride: 'PDF to Text (OCR)'},
  'searchable-pdf': {icon: ScanText, tone: 'violet', labelOverride: 'Searchable PDF (OCR)'},
};

export interface MegaMenuColumnGroup {
  heading: string;
  toolIds: string[];
}

export const PDF_MEGA_COLUMNS: MegaMenuColumnGroup[] = [
  {
    heading: 'ORGANIZE PDF',
    toolIds: ['merge-pdf', 'split-pdf', 'delete-pdf-pages', 'organize-pdf', 'extract-pdf-images'],
  },
  {
    heading: 'OPTIMIZE & RECOVER',
    toolIds: ['compress-pdf', 'pdf-repair', 'pdf-grayscale', 'flatten-pdf'],
  },
  {
    heading: 'CONVERT TO & FROM PDF',
    toolIds: ['images-to-pdf', 'tiff-to-pdf', 'pdf-to-jpg', 'pdf-to-png', 'pdf-to-docx', 'pdf-table-extractor'],
  },
  {
    heading: 'EDIT & PDF SECURITY',
    toolIds: [
      'rotate-pdf',
      'page-numbers-pdf',
      'watermark-pdf',
      'crop-pdf-margins',
      'add-signature-pdf',
      'protect-pdf',
      'unlock-pdf',
    ],
  },
];

export const IMAGE_MEGA_COLUMNS: MegaMenuColumnGroup[] = [
  {
    heading: 'CONVERT IMAGE FORMATS',
    toolIds: [
      'jpg-to-png',
      'png-to-jpg',
      'webp-to-jpg',
      'jpg-to-webp',
      'png-to-webp',
      'webp-to-png',
      'avif-to-jpg',
      'avif-to-png',
      'image-to-avif',
      'heic-to-jpg',
      'heic-to-png',
    ],
  },
  {
    heading: 'VECTOR, SCANNER & ICONS',
    toolIds: ['svg-to-png', 'svg-to-jpg', 'tiff-to-jpg', 'tiff-to-png', 'favicon-generator', 'image-base64'],
  },
  {
    heading: 'EDIT, OPTIMIZE & PRIVACY',
    toolIds: [
      'image-compressor',
      'image-resizer',
      'crop-image',
      'rotate-image',
      'flip-image',
      'watermark-image',
      'image-grayscale',
      'invert-image',
      'image-metadata',
      'privacy-scrub',
    ],
  },
];

export const DOCUMENT_MEGA_COLUMNS: MegaMenuColumnGroup[] = [
  {
    heading: 'OFFICE DOCUMENTS & WORD',
    toolIds: ['docx-to-pdf', 'pdf-to-docx', 'pptx-to-pdf', 'txt-to-pdf'],
  },
  {
    heading: 'SPREADSHEETS & TABLES',
    toolIds: ['xlsx-to-pdf', 'csv-to-xlsx', 'xlsx-to-csv', 'pdf-table-extractor'],
  },
];

export const OTHER_TOOLS_MEGA_COLUMNS: MegaMenuColumnGroup[] = [
  {
    heading: 'ARCHIVES & UNZIP',
    toolIds: ['create-zip', 'extract-zip', 'extract-tar-gz'],
  },
  {
    heading: 'EBOOKS & MARKDOWN',
    toolIds: ['epub-to-pdf', 'epub-to-txt', 'markdown-to-pdf', 'markdown-to-html', 'html-to-pdf'],
  },
  {
    heading: 'DEVELOPER, JSON & WEB',
    toolIds: ['json-to-csv', 'csv-to-json', 'json-to-xlsx', 'favicon-generator', 'image-base64'],
  },
  {
    heading: 'PRIVACY & METADATA SCRUB',
    toolIds: ['privacy-scrub', 'image-metadata'],
  },
];

export const OCR_MEGA_COLUMNS: MegaMenuColumnGroup[] = [
  {
    heading: 'IMAGE & SCREENSHOT OCR',
    toolIds: ['image-to-text', 'image-to-docx'],
  },
  {
    heading: 'PDF & BILINGUAL OCR (EN / AR)',
    toolIds: ['pdf-to-text', 'pdf-to-docx', 'pdf-table-extractor', 'searchable-pdf'],
  },
];

export const ALL_TOOLS_MEGA_COLUMNS: MegaMenuColumnGroup[] = [
  {
    heading: 'ORGANIZE & EDIT PDF',
    toolIds: [
      'merge-pdf',
      'split-pdf',
      'compress-pdf',
      'delete-pdf-pages',
      'organize-pdf',
      'rotate-pdf',
      'page-numbers-pdf',
      'watermark-pdf',
      'crop-pdf-margins',
      'pdf-repair',
    ],
  },
  {
    heading: 'PDF SECURITY & CONVERT',
    toolIds: [
      'protect-pdf',
      'unlock-pdf',
      'add-signature-pdf',
      'flatten-pdf',
      'pdf-grayscale',
      'images-to-pdf',
      'pdf-to-jpg',
      'pdf-to-png',
      'extract-pdf-images',
      'tiff-to-pdf',
    ],
  },
  {
    heading: 'IMAGE FORMAT CONVERTERS',
    toolIds: [
      'png-to-jpg',
      'jpg-to-png',
      'webp-to-jpg',
      'jpg-to-webp',
      'png-to-webp',
      'webp-to-png',
      'avif-to-jpg',
      'avif-to-png',
      'image-to-avif',
      'svg-to-png',
      'svg-to-jpg',
      'tiff-to-jpg',
      'tiff-to-png',
    ],
  },
  {
    heading: 'EDIT & OPTIMIZE IMAGES',
    toolIds: [
      'image-compressor',
      'image-resizer',
      'crop-image',
      'rotate-image',
      'flip-image',
      'watermark-image',
      'image-grayscale',
      'invert-image',
      'favicon-generator',
      'image-base64',
      'image-metadata',
      'privacy-scrub',
    ],
  },
  {
    heading: 'OFFICE, EBOOKS & ARCHIVES',
    toolIds: [
      'docx-to-pdf',
      'pdf-to-docx',
      'xlsx-to-pdf',
      'pptx-to-pdf',
      'html-to-pdf',
      'txt-to-pdf',
      'markdown-to-pdf',
      'markdown-to-html',
      'epub-to-pdf',
      'epub-to-txt',
      'create-zip',
      'extract-zip',
      'extract-tar-gz',
    ],
  },
  {
    heading: 'OCR & DATA TABLES',
    toolIds: [
      'image-to-text',
      'image-to-docx',
      'pdf-to-text',
      'pdf-table-extractor',
      'csv-to-xlsx',
      'xlsx-to-csv',
      'json-to-csv',
      'csv-to-json',
      'json-to-xlsx',
    ],
  },
];

export function getToolVisualMeta(tool: Pick<ToolConfig, 'toolId' | 'shortTitle'>): {
  Icon: React.ComponentType<{className?: string}>;
  toneClass: string;
  displayLabel: string;
} {
  const meta = TOOL_ICON_AND_COLOR[tool.toolId] || {icon: FileText, tone: 'blue' as const};
  return {
    Icon: meta.icon,
    toneClass: BADGE_TONE_CLASSES[meta.tone],
    displayLabel: meta.labelOverride || tool.shortTitle,
  };
}

export function resolveEnabledToolsForColumn(toolIds: string[]): Array<{
  tool: ToolConfig;
  icon: React.ComponentType<{className?: string}>;
  toneClass: string;
  displayLabel: string;
}> {
  const items: Array<{
    tool: ToolConfig;
    icon: React.ComponentType<{className?: string}>;
    toneClass: string;
    displayLabel: string;
  }> = [];

  for (const id of toolIds) {
    const tool = getToolById(id);
    if (!tool || !isToolEnabled(tool)) continue;
    const meta = TOOL_ICON_AND_COLOR[id] || {icon: FileText, tone: 'blue' as const};
    items.push({
      tool,
      icon: meta.icon,
      toneClass: BADGE_TONE_CLASSES[meta.tone],
      displayLabel: meta.labelOverride || tool.shortTitle,
    });
  }

  return items;
}

export function MegaMenuToolLink({
  tool,
  Icon,
  toneClass,
  displayLabel,
  onSelect,
}: {
  tool: ToolConfig;
  Icon: React.ComponentType<{className?: string}>;
  toneClass: string;
  displayLabel: string;
  onSelect: () => void;
}) {
  return (
    <Link
      href={tool.routePath}
      onClick={onSelect}
      role="menuitem"
      className="group flex items-center gap-2.5 rounded-[7px] px-2 py-1.5 text-[13px] font-semibold text-ink transition-colors hover:bg-paper-2"
    >
      <span
        className={`flex h-5.5 w-5.5 shrink-0 items-center justify-center rounded-[6px] transition-transform duration-150 group-hover:scale-105 ${toneClass}`}
      >
        <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      </span>
      <span className="whitespace-nowrap transition-colors group-hover:text-accent-deep">
        {displayLabel}
      </span>
    </Link>
  );
}