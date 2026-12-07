'use client';

import React, {useState} from 'react';
import {ChevronDown, Lock, Shield, Unlock} from 'lucide-react';
import {type ToolConfig} from '@/config/tools';
import {type ToolSettings} from '@/contracts/api';
import {isValidHexColor} from '@/lib/tool-validation';

interface ToolSettingsPanelProps {
  tool: ToolConfig;
  settings: ToolSettings;
  disabled?: boolean;
  onChange: (next: ToolSettings) => void;
}

export function ToolSettingsPanel({
  tool,
  settings,
  disabled = false,
  onChange,
}: ToolSettingsPanelProps) {
  const [advancedOpen, setAdvancedOpen] = useState(false);

  const update = (patch: Partial<ToolSettings>) => {
    onChange({...settings, ...patch});
  };

  const renderPrimaryControls = () => {
    switch (tool.settingsKind) {
      case 'png-to-jpg': {
        const bg = settings.backgroundColor || '#FFFFFF';
        const presets = [
          {label: 'White', hex: '#FFFFFF'},
          {label: 'Black', hex: '#000000'},
          {label: 'Slate', hex: '#F1F5F9'},
        ];
        const hexValid = isValidHexColor(bg);
        return (
          <div className="space-y-3">
            <div>
              <label className="label mb-1 block text-sm text-ink">
                Background fill for transparent areas
              </label>
              <p className="label mt-0.5">
                JPG does not support alpha transparency. Transparent pixels are flattened onto this color.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {presets.map((p) => (
                <button
                  key={p.hex}
                  type="button"
                  disabled={disabled}
                  onClick={() => update({backgroundColor: p.hex})}
                  className="option-key" aria-pressed={bg.toUpperCase() === p.hex}
                >
                  <span
                    className="h-3.5 w-3.5 rounded border border-rule-2"
                    style={{backgroundColor: p.hex}}
                    aria-hidden="true"
                  />
                  <span>{p.label}</span>
                </button>
              ))}

              <div className="flex items-center gap-2">
                <label htmlFor="custom-bg-hex" className="label">
                  Custom hex:
                </label>
                <input
                  id="custom-bg-hex"
                  type="text"
                  value={bg}
                  disabled={disabled}
                  onChange={(e) => update({backgroundColor: e.target.value})}
                  placeholder="#FFFFFF"
                  className={`field mono h-10 w-28 text-xs ${hexValid ? '' : 'border-error bg-error/5'}`}
                />
              </div>
            </div>
            {!hexValid ? (
              <p className="text-xs text-error">Enter a 6-digit hex color such as #FFFFFF.</p>
            ) : null}
          </div>
        );
      }

      case 'jpg-to-webp':
      case 'png-to-webp':
      case 'heic-to-jpg':
      case 'avif-to-jpg':
      case 'image-to-avif':
      case 'image-compressor': {
        const minQ = 10;
        const maxQ = tool.settingsKind === 'image-compressor' ? 95 : 100;
        const quality = settings.quality ?? (tool.settingsKind === 'image-compressor' ? 75 : 80);
        return (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="quality-slider" className="text-sm font-medium text-ink">
                Compression quality
              </label>
              <span className="mono text-sm font-semibold text-accent-deep">{quality}%</span>
            </div>
            <input
              id="quality-slider"
              type="range"
              min={minQ}
              max={maxQ}
              step={1}
              disabled={disabled}
              value={quality}
              onChange={(e) => update({quality: Number(e.target.value)})}
              className="h-2 w-full cursor-pointer accent-accent"
            />
            <div className="label flex justify-between">
              <span>Smaller file size ({minQ})</span>
              <span>Balanced (75 to 85)</span>
              <span>Higher detail ({maxQ})</span>
            </div>
          </div>
        );
      }

      case 'image-resizer': {
        const width = settings.width ?? 1200;
        const height = settings.height ?? 1200;
        const locked = settings.lockAspectRatio ?? true;
        const fit = settings.fit || 'inside';

        const applyPreset = (percent: number) => {
          const factor = percent / 100;
          update({
            scalePercent: percent,
            width: Math.max(1, Math.round(1600 * factor)),
            height: Math.max(1, Math.round(1200 * factor)),
          });
        };

        return (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="resize-width" className="label mb-1 block">
                  Max Width (px)
                </label>
                <input
                  id="resize-width"
                  type="number"
                  min={1}
                  max={8000}
                  disabled={disabled}
                  value={width}
                  onChange={(e) => update({width: Math.min(8000, Math.max(1, Number(e.target.value) || 1))})}
                  className="field mono mt-1"
                />
              </div>
              <div>
                <label htmlFor="resize-height" className="label mb-1 block">
                  Max Height (px)
                </label>
                <input
                  id="resize-height"
                  type="number"
                  min={1}
                  max={8000}
                  disabled={disabled}
                  value={height}
                  onChange={(e) => update({height: Math.min(8000, Math.max(1, Number(e.target.value) || 1))})}
                  className="field mono mt-1"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="label">Quick scale:</span>
                {[25, 50, 75].map((pct) => (
                  <button
                    key={pct}
                    type="button"
                    disabled={disabled}
                    onClick={() => applyPreset(pct)}
                    className="option-key mono" aria-pressed={settings.scalePercent === pct}
                  >
                    {pct}%
                  </button>
                ))}
              </div>

              <button
                type="button"
                disabled={disabled}
                onClick={() => update({lockAspectRatio: !locked})}
                aria-pressed={locked}
                className="option-key"
              >
                {locked ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
                <span>Lock aspect ratio</span>
              </button>
            </div>

            <div>
              <label htmlFor="resize-fit" className="label mb-1 block">
                Fit mode
              </label>
              <select
                id="resize-fit"
                disabled={disabled}
                value={fit}
                onChange={(e) => update({fit: e.target.value as ToolSettings['fit']})}
                className="field mt-1"
              >
                <option value="inside">Inside (preserve proportions within bounds)</option>
                <option value="cover">Cover (fill dimensions and crop excess)</option>
                <option value="contain">Contain (fit with background padding)</option>
                <option value="fill">Fill (stretch to exact dimensions)</option>
              </select>
            </div>
          </div>
        );
      }

      case 'crop-image': {
        const ratio = settings.cropAspectRatio || '1:1';
        const ratios: Array<{id: NonNullable<ToolSettings['cropAspectRatio']>; label: string}> = [
          {id: '1:1', label: '1:1 Square'},
          {id: '16:9', label: '16:9 Widescreen'},
          {id: '4:3', label: '4:3 Standard'},
          {id: '3:2', label: '3:2 Photo'},
          {id: 'FREE', label: 'Custom Pixels'},
        ];
        return (
          <div className="space-y-4">
            <div>
              <label className="label mb-1 block">Aspect ratio preset</label>
              <div className="mt-1.5 flex flex-wrap gap-2">
                {ratios.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    disabled={disabled}
                    onClick={() => update({cropAspectRatio: r.id})}
                    className="option-key" aria-pressed={ratio === r.id}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
            </div>
            {ratio === 'FREE' ? (
              <div className="grid gap-3 sm:grid-cols-4">
                <div>
                  <label htmlFor="crop-x" className="label mb-1 block">
                    X Offset (px)
                  </label>
                  <input
                    id="crop-x"
                    type="number"
                    min={0}
                    max={8000}
                    disabled={disabled}
                    value={settings.cropX ?? 0}
                    onChange={(e) => update({cropX: Math.max(0, Number(e.target.value) || 0)})}
                    className="field mono mt-1"
                  />
                </div>
                <div>
                  <label htmlFor="crop-y" className="label mb-1 block">
                    Y Offset (px)
                  </label>
                  <input
                    id="crop-y"
                    type="number"
                    min={0}
                    max={8000}
                    disabled={disabled}
                    value={settings.cropY ?? 0}
                    onChange={(e) => update({cropY: Math.max(0, Number(e.target.value) || 0)})}
                    className="field mono mt-1"
                  />
                </div>
                <div>
                  <label htmlFor="crop-w" className="label mb-1 block">
                    Width (px)
                  </label>
                  <input
                    id="crop-w"
                    type="number"
                    min={16}
                    max={8000}
                    disabled={disabled}
                    value={settings.cropWidth ?? 800}
                    onChange={(e) => update({cropWidth: Math.max(16, Number(e.target.value) || 16)})}
                    className="field mono mt-1"
                  />
                </div>
                <div>
                  <label htmlFor="crop-h" className="label mb-1 block">
                    Height (px)
                  </label>
                  <input
                    id="crop-h"
                    type="number"
                    min={16}
                    max={8000}
                    disabled={disabled}
                    value={settings.cropHeight ?? 800}
                    onChange={(e) => update({cropHeight: Math.max(16, Number(e.target.value) || 16)})}
                    className="field mono mt-1"
                  />
                </div>
              </div>
            ) : (
              <p className="label">
                Extracts the largest centered {ratio} region automatically.
              </p>
            )}
          </div>
        );
      }

      case 'rotate-image': {
        const angle = settings.rotationAngle ?? 90;
        const angles: Array<{deg: 90 | 180 | 270; label: string}> = [
          {deg: 90, label: '90° Clockwise'},
          {deg: 180, label: '180° Upside Down'},
          {deg: 270, label: '270° (90° Counter-Clockwise)'},
        ];
        return (
          <div>
            <label className="label mb-1 block">Rotation angle</label>
            <div className="mt-1.5 flex flex-wrap gap-2">
              {angles.map((a) => (
                <button
                  key={a.deg}
                  type="button"
                  disabled={disabled}
                  onClick={() => update({rotationAngle: a.deg})}
                  className="option-key" aria-pressed={angle === a.deg}
                >
                  {a.label}
                </button>
              ))}
            </div>
          </div>
        );
      }

      case 'flip-image': {
        const dir = settings.flipDirection || 'horizontal';
        const dirs: Array<{id: 'horizontal' | 'vertical' | 'both'; label: string}> = [
          {id: 'horizontal', label: 'Horizontal (Mirror Left and Right)'},
          {id: 'vertical', label: 'Vertical (Flip Top and Bottom)'},
          {id: 'both', label: 'Both Axes'},
        ];
        return (
          <div>
            <label className="label mb-1 block">Flip direction</label>
            <div className="mt-1.5 flex flex-wrap gap-2">
              {dirs.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  disabled={disabled}
                  onClick={() => update({flipDirection: d.id})}
                  className="option-key" aria-pressed={dir === d.id}
                >
                  {d.label}
                </button>
              ))}
            </div>
          </div>
        );
      }

      case 'watermark-image': {
        const text = settings.watermarkText ?? 'CONFIDENTIAL';
        const opacity = settings.watermarkOpacity ?? 45;
        const pos = settings.watermarkPosition || 'bottom-right';
        return (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="wm-text" className="label mb-1 block">
                  Watermark text (max 60 chars)
                </label>
                <input
                  id="wm-text"
                  type="text"
                  maxLength={60}
                  disabled={disabled}
                  value={text}
                  onChange={(e) => update({watermarkText: e.target.value})}
                  placeholder="CONFIDENTIAL"
                  className="field mt-1"
                />
              </div>
              <div>
                <label htmlFor="wm-pos" className="label mb-1 block">
                  Placement
                </label>
                <select
                  id="wm-pos"
                  disabled={disabled}
                  value={pos}
                  onChange={(e) =>
                    update({watermarkPosition: e.target.value as ToolSettings['watermarkPosition']})
                  }
                  className="field mt-1"
                >
                  <option value="bottom-right">Bottom-Right Corner</option>
                  <option value="top-right">Top-Right Corner</option>
                  <option value="center">Centered</option>
                  <option value="tiled">Tiled Diagonal Grid</option>
                </select>
              </div>
            </div>
            <div>
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="wm-opacity" className="label text-ink-2">
                  Watermark opacity
                </label>
                <span className="mono font-semibold text-accent-deep">{opacity}%</span>
              </div>
              <input
                id="wm-opacity"
                type="range"
                min={10}
                max={90}
                step={5}
                disabled={disabled}
                value={opacity}
                onChange={(e) => update({watermarkOpacity: Number(e.target.value)})}
                className="mt-1.5 h-2 w-full cursor-pointer accent-accent"
              />
            </div>
          </div>
        );
      }

      case 'image-metadata':
        return (
          <p className="text-xs leading-relaxed text-ink-2">
            Extracts a complete technical report (format, resolution, color space, EXIF/ICC profile status) into the viewer and outputs a scrubbed image with all private EXIF/GPS tags removed.
          </p>
        );

      case 'image-base64': {
        const mode = settings.base64Mode || 'encode';
        return (
          <div className="space-y-2">
            <label className="label mb-1 block">Operation mode</label>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={disabled}
                onClick={() => update({base64Mode: 'encode'})}
                className="option-key" aria-pressed={mode === 'encode'}
              >
                Encode to Base64
              </button>
              <button
                type="button"
                disabled={disabled}
                onClick={() => update({base64Mode: 'decode'})}
                className="option-key" aria-pressed={mode === 'decode'}
              >
                Decode Base64
              </button>
            </div>
          </div>
        );
      }

      case 'favicon-generator':
        return (
          <p className="text-xs leading-relaxed text-ink-2">
            Generates a multi-resolution <span className="mono font-medium">favicon.ico</span> (16×16, 32×32, 48×48) plus 16×16, 32×32, 48×48, 64×64, and 180×180 PNG icons packaged in a downloadable ZIP archive.
          </p>
        );

      case 'svg-to-png':
      case 'svg-to-jpg': {
        const w = settings.svgWidth ?? 1024;
        const isJpg = tool.settingsKind === 'svg-to-jpg';
        return (
          <div className="space-y-4">
            <div>
              <label className="label mb-1 block">Output pixel width (height scales proportionally)</label>
              <div className="mt-1.5 flex flex-wrap items-center gap-2">
                {[512, 1024, 2048].map((presetW) => (
                  <button
                    key={presetW}
                    type="button"
                    disabled={disabled}
                    onClick={() => update({svgWidth: presetW})}
                    className="option-key mono"
                    aria-pressed={w === presetW}
                  >
                    {presetW} px
                  </button>
                ))}
                <input
                  type="number"
                  min={64}
                  max={4096}
                  disabled={disabled}
                  value={w}
                  onChange={(e) => update({svgWidth: Math.min(4096, Math.max(64, Number(e.target.value) || 1024))})}
                  className="field mono h-9 w-28 text-xs"
                  aria-label="Custom SVG pixel width"
                />
              </div>
            </div>
            {isJpg ? (
              <div className="flex items-center gap-2">
                <label htmlFor="svg-bg-hex" className="label">
                  Background fill hex:
                </label>
                <input
                  id="svg-bg-hex"
                  type="text"
                  disabled={disabled}
                  value={settings.backgroundColor || '#FFFFFF'}
                  onChange={(e) => update({backgroundColor: e.target.value})}
                  className="field mono h-9 w-28 text-xs"
                />
              </div>
            ) : null}
          </div>
        );
      }

      case 'tiff-to-jpg':
      case 'tiff-to-png':
      case 'tiff-to-pdf': {
        const pageMode = settings.tiffPageMode || 'ALL';
        return (
          <div className="space-y-3">
            <label className="label mb-1 block">Multi-page TIFF handling</label>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={disabled}
                onClick={() => update({tiffPageMode: 'FIRST'})}
                className="option-key"
                aria-pressed={pageMode === 'FIRST'}
              >
                First page only
              </button>
              <button
                type="button"
                disabled={disabled}
                onClick={() => update({tiffPageMode: 'ALL'})}
                className="option-key"
                aria-pressed={pageMode === 'ALL'}
              >
                All pages (up to 10 pages)
              </button>
            </div>
          </div>
        );
      }

      case 'image-grayscale': {
        const fMode = settings.filterMode || 'grayscale';
        const thresh = settings.bwThreshold ?? 128;
        return (
          <div className="space-y-4">
            <div>
              <label className="label mb-1 block">Filter mode</label>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => update({filterMode: 'grayscale'})}
                  className="option-key"
                  aria-pressed={fMode === 'grayscale'}
                >
                  Smooth Grayscale (256 shades)
                </button>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => update({filterMode: 'bw-threshold'})}
                  className="option-key"
                  aria-pressed={fMode === 'bw-threshold'}
                >
                  High-Contrast Black &amp; White Threshold
                </button>
              </div>
            </div>
            {fMode === 'bw-threshold' ? (
              <div>
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="bw-thresh-slider" className="label text-ink-2">
                    B&amp;W luminance threshold (1–254)
                  </label>
                  <span className="mono font-semibold text-accent-deep">{thresh}</span>
                </div>
                <input
                  id="bw-thresh-slider"
                  type="range"
                  min={20}
                  max={235}
                  step={1}
                  disabled={disabled}
                  value={thresh}
                  onChange={(e) => update({bwThreshold: Number(e.target.value)})}
                  className="mt-1.5 h-2 w-full cursor-pointer accent-accent"
                />
              </div>
            ) : null}
          </div>
        );
      }

      case 'csv-to-json': {
        const hasHeader = settings.csvHasHeader !== false;
        const indent = settings.jsonIndent ?? 2;
        return (
          <div className="flex flex-wrap items-center justify-between gap-4">
            <label className="flex cursor-pointer items-center gap-2 text-xs text-ink">
              <input
                type="checkbox"
                disabled={disabled}
                checked={hasHeader}
                onChange={(e) => update({csvHasHeader: e.target.checked})}
                className="h-4 w-4 rounded border-rule-2 accent-accent"
              />
              <span className="font-medium">Use first row as JSON object keys</span>
            </label>
            <div className="flex items-center gap-2">
              <span className="label">JSON indent:</span>
              {([2, 4] as const).map((sp) => (
                <button
                  key={sp}
                  type="button"
                  disabled={disabled}
                  onClick={() => update({jsonIndent: sp})}
                  className="option-key mono"
                  aria-pressed={indent === sp}
                >
                  {sp} spaces
                </button>
              ))}
            </div>
          </div>
        );
      }

      case 'images-to-pdf':
        return (
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="pdf-page-size" className="label mb-1 block">
                Page size
              </label>
              <select
                id="pdf-page-size"
                disabled={disabled}
                value={settings.pageSize || 'A4'}
                onChange={(e) => update({pageSize: e.target.value as ToolSettings['pageSize']})}
                className="field mt-1"
              >
                <option value="A4">A4</option>
                <option value="LETTER">US Letter</option>
                <option value="FIT">Fit to Image Dimensions</option>
              </select>
            </div>
            <div>
              <label htmlFor="pdf-orientation" className="label mb-1 block">
                Orientation
              </label>
              <select
                id="pdf-orientation"
                disabled={disabled}
                value={settings.orientation || 'AUTO'}
                onChange={(e) => update({orientation: e.target.value as ToolSettings['orientation']})}
                className="field mt-1"
              >
                <option value="AUTO">Auto</option>
                <option value="PORTRAIT">Portrait</option>
                <option value="LANDSCAPE">Landscape</option>
              </select>
            </div>
            <div>
              <label htmlFor="pdf-margin" className="label mb-1 block">
                Margins
              </label>
              <select
                id="pdf-margin"
                disabled={disabled}
                value={settings.margin || 'SMALL'}
                onChange={(e) => update({margin: e.target.value as ToolSettings['margin']})}
                className="field mt-1"
              >
                <option value="NONE">None</option>
                <option value="SMALL">Small</option>
                <option value="NORMAL">Normal</option>
              </select>
            </div>
          </div>
        );

      case 'split-pdf':
      case 'pdf-to-jpg':
      case 'pdf-to-png': {
        const mode = settings.pageRangeMode || (tool.settingsKind === 'split-pdf' ? 'CUSTOM' : 'ALL');
        const isPdfToJpg = tool.settingsKind === 'pdf-to-jpg' || tool.settingsKind === 'pdf-to-png';
        return (
          <div className="space-y-4">
            <div>
              <label className="label mb-1 block text-sm text-ink">Page selection</label>
              <div className="mt-2 flex flex-wrap gap-2">
                {isPdfToJpg ? (
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => update({pageRangeMode: 'ALL'})}
                    className="option-key" aria-pressed={mode === 'ALL'}
                  >
                    All pages (max 10)
                  </button>
                ) : null}
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => update({pageRangeMode: 'CUSTOM'})}
                  className="option-key" aria-pressed={mode === 'CUSTOM'}
                >
                  Custom range
                </button>
                {!isPdfToJpg ? (
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => update({pageRangeMode: 'INDIVIDUAL'})}
                    className="option-key" aria-pressed={mode === 'INDIVIDUAL'}
                  >
                    Extract individual pages
                  </button>
                ) : null}
              </div>
            </div>

            {mode === 'CUSTOM' ? (
              <div>
                <label htmlFor="page-ranges-input" className="label mb-1 block">
                  Page ranges (max {tool.maxPages} pages)
                </label>
                <input
                  id="page-ranges-input"
                  type="text"
                  disabled={disabled}
                  value={settings.pageRanges || ''}
                  onChange={(e) => update({pageRanges: e.target.value})}
                  placeholder="1-3, 5"
                  className="field mono mt-1"
                />
              </div>
            ) : null}

            {isPdfToJpg ? (
              <div>
                <label className="label mb-1 block">Render quality (DPI)</label>
                <div className="mt-1.5 flex flex-wrap gap-2">
                  {[
                    {dpi: 150 as const, label: 'Standard 150 DPI (Faster)'},
                    {dpi: 300 as const, label: 'High 300 DPI (Print sharp)'},
                  ].map((opt) => (
                    <button
                      key={opt.dpi}
                      type="button"
                      disabled={disabled}
                      onClick={() => update({dpi: opt.dpi})}
                      className="option-key" aria-pressed={(settings.dpi ?? 150) === opt.dpi}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        );
      }

      case 'compress-pdf': {
        const level = settings.compressionLevel || 'balanced';
        return (
          <div className="space-y-2">
            <label className="label mb-1 block">Compression mode</label>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={disabled}
                onClick={() => update({compressionLevel: 'balanced'})}
                className="option-key" aria-pressed={level === 'balanced'}
              >
                Balanced
              </button>
              <button
                type="button"
                disabled={disabled}
                onClick={() => update({compressionLevel: 'strong'})}
                className="option-key" aria-pressed={level === 'strong'}
              >
                Strong
              </button>
            </div>
          </div>
        );
      }

      case 'rotate-pdf': {
        const angle = settings.rotationAngle ?? 90;
        const mode = settings.pageRangeMode || 'ALL';
        return (
          <div className="space-y-4">
            <div>
              <label className="label mb-1 block">Rotation angle</label>
              <div className="mt-1.5 flex flex-wrap gap-2">
                {([90, 180, 270] as const).map((deg) => (
                  <button
                    key={deg}
                    type="button"
                    disabled={disabled}
                    onClick={() => update({rotationAngle: deg})}
                    className="option-key" aria-pressed={angle === deg}
                  >
                    {deg === 90 ? '90° Clockwise' : deg === 180 ? '180° Upside Down' : '270° (90° CCW)'}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="label mb-1 block">Apply to pages</label>
              <div className="mt-1.5 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => update({pageRangeMode: 'ALL'})}
                  className="option-key" aria-pressed={mode === 'ALL'}
                >
                  All pages
                </button>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => update({pageRangeMode: 'CUSTOM'})}
                  className="option-key" aria-pressed={mode === 'CUSTOM'}
                >
                  Custom page range
                </button>
              </div>
            </div>
            {mode === 'CUSTOM' ? (
              <div>
                <label htmlFor="rotate-pdf-ranges" className="label mb-1 block">
                  Pages to rotate (e.g. 1-3, 5)
                </label>
                <input
                  id="rotate-pdf-ranges"
                  type="text"
                  disabled={disabled}
                  value={settings.pageRanges || ''}
                  onChange={(e) => update({pageRanges: e.target.value})}
                  placeholder="1-3, 5"
                  className="field mono mt-1"
                />
              </div>
            ) : null}
          </div>
        );
      }

      case 'organize-pdf':
        return (
          <div>
            <label htmlFor="organize-order" className="label mb-1 block">
              New page sequence (comma-separated pages or ranges, max 50 pages)
            </label>
            <input
              id="organize-order"
              type="text"
              disabled={disabled}
              value={settings.pageOrder || ''}
              onChange={(e) => update({pageOrder: e.target.value})}
              placeholder="e.g. 2, 1, 3-5"
              className="field mono mt-1"
            />
            <p className="label mt-1">
              Pages will be assembled in the exact order listed above.
            </p>
          </div>
        );

      case 'delete-pdf-pages':
        return (
          <div>
            <label htmlFor="delete-pages-input" className="label mb-1 block">
              Pages or ranges to remove (e.g. 2, 4-5)
            </label>
            <input
              id="delete-pages-input"
              type="text"
              disabled={disabled}
              value={settings.deletePages || ''}
              onChange={(e) => update({deletePages: e.target.value})}
              placeholder="2"
              className="field mono mt-1"
            />
            <p className="label mt-1">
              All other pages in the PDF will be preserved in order.
            </p>
          </div>
        );

      case 'watermark-pdf': {
        const text = settings.watermarkText ?? 'CONFIDENTIAL';
        const opacity = settings.watermarkOpacity ?? 30;
        const pos = settings.watermarkPosition || 'center';
        return (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="pdf-wm-text" className="label mb-1 block">
                  Watermark text (max 60 chars)
                </label>
                <input
                  id="pdf-wm-text"
                  type="text"
                  maxLength={60}
                  disabled={disabled}
                  value={text}
                  onChange={(e) => update({watermarkText: e.target.value})}
                  placeholder="CONFIDENTIAL"
                  className="field mt-1"
                />
              </div>
              <div>
                <label htmlFor="pdf-wm-pos" className="label mb-1 block">
                  Placement
                </label>
                <select
                  id="pdf-wm-pos"
                  disabled={disabled}
                  value={pos}
                  onChange={(e) =>
                    update({watermarkPosition: e.target.value as ToolSettings['watermarkPosition']})
                  }
                  className="field mt-1"
                >
                  <option value="center">Diagonal Centered</option>
                  <option value="bottom-right">Bottom-Right Footer</option>
                  <option value="top-right">Top-Right Header</option>
                </select>
              </div>
            </div>
            <div>
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="pdf-wm-op" className="label text-ink-2">
                  Opacity
                </label>
                <span className="mono font-semibold text-accent-deep">{opacity}%</span>
              </div>
              <input
                id="pdf-wm-op"
                type="range"
                min={10}
                max={80}
                step={5}
                disabled={disabled}
                value={opacity}
                onChange={(e) => update({watermarkOpacity: Number(e.target.value)})}
                className="mt-1.5 h-2 w-full cursor-pointer accent-accent"
              />
            </div>
          </div>
        );
      }

      case 'page-numbers-pdf': {
        const pos = settings.pageNumberPosition || 'bottom-center';
        return (
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="pnum-pos" className="label mb-1 block">
                Number placement
              </label>
              <select
                id="pnum-pos"
                disabled={disabled}
                value={pos}
                onChange={(e) =>
                  update({pageNumberPosition: e.target.value as ToolSettings['pageNumberPosition']})
                }
                className="field mt-1"
              >
                <option value="bottom-center">Bottom-Center Footer</option>
                <option value="bottom-right">Bottom-Right Footer</option>
                <option value="top-right">Top-Right Header</option>
              </select>
            </div>
            <div>
              <label htmlFor="pnum-start" className="label mb-1 block">
                Starting page number
              </label>
              <input
                id="pnum-start"
                type="number"
                min={1}
                max={9999}
                disabled={disabled}
                value={settings.startPageNumber ?? 1}
                onChange={(e) => update({startPageNumber: Math.max(1, Number(e.target.value) || 1)})}
                className="field mono mt-1"
              />
            </div>
          </div>
        );
      }

      case 'extract-pdf-images':
        return (
          <p className="text-xs leading-relaxed text-ink-2">
            Extracts up to 30 embedded images from PDFs up to 20 pages in length as individual PNGs plus a bundled .ZIP archive.
          </p>
        );

      case 'protect-pdf':
      case 'unlock-pdf': {
        const isProtect = tool.settingsKind === 'protect-pdf';
        const currentPw = settings.pdfPassword || '';
        const pwValid = currentPw.trim().length >= 4;
        return (
          <div>
            <div className="mb-1 flex items-center justify-between max-w-md">
              <label className="label">
                {isProtect
                  ? 'Set password required to open PDF (4 to 64 characters) *'
                  : 'Enter current authorized PDF password *'}
              </label>
              {pwValid ? (
                <span className="tag tag-ok text-[10px] font-semibold">Password set</span>
              ) : (
                <span className="tag tag-warn text-[10px] font-semibold">Required (4+ chars)</span>
              )}
            </div>
            <input
              type="text"
              autoComplete="off"
              disabled={disabled}
              maxLength={64}
              value={currentPw}
              onChange={(e) => update({pdfPassword: e.target.value})}
              placeholder={isProtect ? 'Type PDF password (e.g. Secret123)' : 'Type existing PDF password'}
              className="field mono mt-1 max-w-md"
            />
            <p className="label mt-1">
              Passwords are redacted from logs, used transiently in memory, and never stored.
            </p>
          </div>
        );
      }

      case 'txt-to-pdf':
      case 'markdown-to-pdf':
      case 'epub-to-pdf':
        return (
          <div>
            <label htmlFor="txt-pdf-size" className="label mb-1 block">
              PDF page size
            </label>
            <select
              id="txt-pdf-size"
              disabled={disabled}
              value={settings.pageSize || 'A4'}
              onChange={(e) => update({pageSize: e.target.value as ToolSettings['pageSize']})}
              className="field mt-1 max-w-xs"
            >
              <option value="A4">A4 (210 × 297 mm)</option>
              <option value="LETTER">US Letter (8.5 × 11 in)</option>
            </select>
          </div>
        );

      case 'docx-to-pdf':
      case 'xlsx-to-pdf':
      case 'pptx-to-pdf':
      case 'html-to-pdf':
      case 'csv-to-xlsx':
        return (
          <p className="text-xs leading-relaxed text-ink-2">
            Processed inside an isolated document workspace with no external network requests and automatic 1-hour cleanup.
          </p>
        );

      case 'add-signature-pdf': {
        const sigText = settings.signatureText ?? 'Authorized Signature';
        const sigPage = settings.signaturePage ?? 1;
        const sigPos = settings.signaturePosition || 'bottom-right';
        return (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label htmlFor="sig-text" className="label mb-1 block">
                  Signature text (max 50 chars)
                </label>
                <input
                  id="sig-text"
                  type="text"
                  maxLength={50}
                  disabled={disabled}
                  value={sigText}
                  onChange={(e) => update({signatureText: e.target.value})}
                  placeholder="Yusuf Al-Mansoori"
                  className="field mt-1"
                />
              </div>
              <div>
                <label htmlFor="sig-page" className="label mb-1 block">
                  Target page number
                </label>
                <input
                  id="sig-page"
                  type="number"
                  min={1}
                  max={50}
                  disabled={disabled}
                  value={sigPage}
                  onChange={(e) => update({signaturePage: Math.max(1, Number(e.target.value) || 1)})}
                  className="field mono mt-1"
                />
              </div>
              <div>
                <label htmlFor="sig-pos" className="label mb-1 block">
                  Page placement
                </label>
                <select
                  id="sig-pos"
                  disabled={disabled}
                  value={sigPos}
                  onChange={(e) =>
                    update({signaturePosition: e.target.value as ToolSettings['signaturePosition']})
                  }
                  className="field mt-1"
                >
                  <option value="bottom-right">Bottom-Right Corner</option>
                  <option value="bottom-center">Bottom-Center</option>
                  <option value="bottom-left">Bottom-Left Corner</option>
                </select>
              </div>
            </div>
            <p className="label">
              Visual signature placement only — stamps your signature text onto the chosen page (not a cryptographic PKI digital certificate).
            </p>
          </div>
        );
      }

      case 'crop-pdf-margins':
        return (
          <div className="space-y-3">
            <label className="label block">Margin trim in PDF points (72 pt = 1 inch, max 200 pt per edge)</label>
            <div className="grid gap-3 sm:grid-cols-4">
              <div>
                <label htmlFor="crop-pt-top" className="label mb-1 block">
                  Top (pt)
                </label>
                <input
                  id="crop-pt-top"
                  type="number"
                  min={0}
                  max={200}
                  disabled={disabled}
                  value={settings.cropMarginTop ?? 24}
                  onChange={(e) => update({cropMarginTop: Math.min(200, Math.max(0, Number(e.target.value) || 0))})}
                  className="field mono"
                />
              </div>
              <div>
                <label htmlFor="crop-pt-bottom" className="label mb-1 block">
                  Bottom (pt)
                </label>
                <input
                  id="crop-pt-bottom"
                  type="number"
                  min={0}
                  max={200}
                  disabled={disabled}
                  value={settings.cropMarginBottom ?? 24}
                  onChange={(e) => update({cropMarginBottom: Math.min(200, Math.max(0, Number(e.target.value) || 0))})}
                  className="field mono"
                />
              </div>
              <div>
                <label htmlFor="crop-pt-left" className="label mb-1 block">
                  Left (pt)
                </label>
                <input
                  id="crop-pt-left"
                  type="number"
                  min={0}
                  max={200}
                  disabled={disabled}
                  value={settings.cropMarginLeft ?? 24}
                  onChange={(e) => update({cropMarginLeft: Math.min(200, Math.max(0, Number(e.target.value) || 0))})}
                  className="field mono"
                />
              </div>
              <div>
                <label htmlFor="crop-pt-right" className="label mb-1 block">
                  Right (pt)
                </label>
                <input
                  id="crop-pt-right"
                  type="number"
                  min={0}
                  max={200}
                  disabled={disabled}
                  value={settings.cropMarginRight ?? 24}
                  onChange={(e) => update({cropMarginRight: Math.min(200, Math.max(0, Number(e.target.value) || 0))})}
                  className="field mono"
                />
              </div>
            </div>
          </div>
        );

      case 'flatten-pdf':
      case 'pdf-grayscale':
      case 'pdf-repair':
      case 'create-zip':
      case 'extract-zip':
      case 'privacy-scrub':
        return (
          <p className="text-xs leading-relaxed text-ink-2">
            {tool.description}
          </p>
        );

      case 'image-to-text':
      case 'pdf-to-text':
      case 'searchable-pdf':
      case 'image-to-docx':
      case 'pdf-to-docx':
        return (
          <div>
            <label htmlFor="ocr-lang" className="label mb-1 block">
              Document language (installed OCR language packs)
            </label>
            <select
              id="ocr-lang"
              disabled={disabled}
              value={settings.language || 'eng'}
              onChange={(e) => update({language: e.target.value as ToolSettings['language']})}
              className="field mt-1 max-w-xs"
            >
              <option value="eng">English (eng)</option>
              <option value="ara">Arabic, العربية (ara)</option>
              <option value="eng+ara">English + Arabic Bilingual (eng+ara)</option>
            </select>
            {tool.maxPages ? (
              <p className="label mt-1.5">
                Up to {tool.maxPages} pages per job. Embedded text is extracted first; OCR runs on scanned pages.
              </p>
            ) : null}
          </div>
        );

      case 'merge-pdf':
        return (
          <p className="text-xs leading-relaxed text-ink-2">
            Select 2 to {tool.maxFiles} unencrypted PDFs (50 pages and 50 MB total max). Reorder cards above before merging.
          </p>
        );

      default:
        return (
          <p className="text-xs leading-relaxed text-ink-2">
            Orientation is normalized automatically and output format matches {tool.outputLabel}.
          </p>
        );
    }
  };

  return (
    <div className="cut p-4 sm:p-5">
      {renderPrimaryControls()}

      {tool.supportsExifStrip ? (
        <div className="mt-4 border-t border-rule pt-3">
          <button
            type="button"
            aria-expanded={advancedOpen}
            onClick={() => setAdvancedOpen((prev) => !prev)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-2 hover:text-ink"
          >
            <ChevronDown
              className={`h-3.5 w-3.5 transition-transform ${advancedOpen ? 'rotate-180' : ''}`}
              aria-hidden="true"
            />
            <span>Advanced options</span>
          </button>

          {advancedOpen ? (
            <div className="well-3 mt-3 border border-rule p-3.5">
              <label className="flex cursor-pointer items-start gap-2.5">
                <input
                  type="checkbox"
                  disabled={disabled}
                  checked={settings.stripMetadata !== false}
                  onChange={(e) => update({stripMetadata: e.target.checked})}
                  className="mt-0.5 h-4 w-4 rounded border-rule-2 accent-accent"
                />
                <div>
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink">
                    <Shield className="h-3.5 w-3.5 text-success" aria-hidden="true" />
                    <span>Strip private EXIF &amp; GPS camera metadata (Recommended)</span>
                  </span>
                  <p className="mt-0.5 text-xs text-ink-2">
                    Removes embedded location coordinates, camera serial tags, and capture timestamps while preserving visual orientation.
                  </p>
                </div>
              </label>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
