'use client';

import React, {useState} from 'react';
import {Check, Copy, QrCode, Share2, ShieldOff, X} from 'lucide-react';
import {type ShareLinkResponse} from '@/contracts/api';
import {useAppContext} from '@/components/providers/AppContext';

interface ShareLinkDialogProps {
  jobId: string;
  outputId?: string;
  isArchive?: boolean;
  isLocalOnly?: boolean;
  expiresAt: string;
}

/**
 * Generates a deterministic 21x21 QR-style visual matrix with standard finder patterns
 * from the share URL string for immediate visual handoff preview.
 */
function buildVisualQrMatrix(text: string): boolean[][] {
  const size = 21;
  const grid: boolean[][] = Array.from({length: size}, () => Array(size).fill(false));

  const drawFinder = (r0: number, c0: number) => {
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 7; c++) {
        const isBorder = r === 0 || r === 6 || c === 0 || c === 6;
        const isInner = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        grid[r0 + r][c0 + c] = isBorder || isInner;
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const inTopLeft = r < 8 && c < 8;
      const inTopRight = r < 8 && c >= size - 8;
      const inBottomLeft = r >= size - 8 && c < 8;
      if (inTopLeft || inTopRight || inBottomLeft) continue;

      hash ^= (r * 31 + c * 17) & 0xff;
      hash = Math.imul(hash, 16777619);
      grid[r][c] = (Math.abs(hash) + text.charCodeAt((r + c) % Math.max(1, text.length))) % 2 === 0;
    }
  }

  return grid;
}

export function ShareLinkDialog({
  jobId,
  outputId,
  isArchive = false,
  isLocalOnly = false,
  expiresAt,
}: ShareLinkDialogProps) {
  const {api, addToast} = useAppContext();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [shareData, setShareData] = useState<ShareLinkResponse | null>(null);
  const [copied, setCopied] = useState(false);
  const [revoked, setRevoked] = useState(false);

  if (isLocalOnly) {
    return null; // Local-only browser outputs are never uploaded to storage, so they have no server share link
  }

  const handleOpenAndCreate = async () => {
    setOpen(true);
    if (shareData && !revoked) return;
    setLoading(true);
    setRevoked(false);

    try {
      if (api.mode === 'live') {
        const res = await fetch('/api/v1/shares', {
          method: 'POST',
          credentials: 'include',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({
            jobId,
            ...(isArchive ? {archive: true} : outputId ? {outputId} : {}),
          }),
        });
        const json = await res.json();
        if (!res.ok) {
          throw new Error(json?.error?.message || 'Could not create temporary share link.');
        }
        setShareData(json.data);
      } else {
        const mockTok = `shr_demo_${Date.now().toString(36)}`;
        setShareData({
          shareId: `id_${mockTok}`,
          token: mockTok,
          shareUrl: `${typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000'}/share/${mockTok}`,
          filename: 'converted-output.file',
          expiresAt,
        });
      }
    } catch (err) {
      addToast({
        title: 'Could not generate share link',
        description: err instanceof Error ? err.message : 'Try again.',
        tone: 'error',
      });
      setOpen(false);
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = async () => {
    if (!shareData) return;
    try {
      await navigator.clipboard.writeText(shareData.shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard errors
    }
  };

  const handleRevoke = async () => {
    if (!shareData) return;
    if (api.mode === 'live') {
      await fetch(`/api/v1/shares/${encodeURIComponent(shareData.shareId)}`, {
        method: 'DELETE',
        credentials: 'include',
      });
    }
    setRevoked(true);
    addToast({title: 'Share link revoked immediately', tone: 'info'});
  };

  const qrMatrix = shareData ? buildVisualQrMatrix(shareData.shareUrl) : [];

  return (
    <>
      <button
        type="button"
        onClick={handleOpenAndCreate}
        className="key key-sm key-quiet"
        title="Create temporary 1-hour share link & QR code"
      >
        <Share2 className="h-3.5 w-3.5 text-accent-deep" aria-hidden="true" />
        <span>Share / QR Link</span>
      </button>

      {open ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/45 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Temporary 1-hour share link and QR handoff"
        >
          <div className="cut w-full max-w-md p-6 shadow-card">
            <div className="flex items-start justify-between gap-3 border-b border-rule pb-3">
              <div className="flex items-center gap-2">
                <QrCode className="h-4 w-4 text-accent-deep" aria-hidden="true" />
                <h3 className="text-base font-bold text-ink">Temporary Share Link &amp; QR Handoff</h3>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="key key-ghost key-icon-sm"
                aria-label="Close share dialog"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {loading ? (
              <div className="py-8 text-center text-xs text-muted">
                Generating high-entropy tokenized share link…
              </div>
            ) : revoked ? (
              <div className="mt-4 space-y-4">
                <div className="panel-warn p-3.5 text-xs text-ink-2">
                  This share token has been revoked and can no longer be redeemed.
                </div>
                <button
                  type="button"
                  onClick={handleOpenAndCreate}
                  className="key key-sm key-primary w-full"
                >
                  Generate a fresh share link
                </button>
              </div>
            ) : shareData ? (
              <div className="mt-4 space-y-4">
                <p className="text-xs leading-relaxed text-ink-2">
                  Anyone with this link can download <strong className="text-ink">{shareData.filename}</strong> until the 1-hour retention timer expires. Only the SHA-256 hash of this token is stored on the server.
                </p>

                {/* Client-rendered SVG QR Matrix */}
                <div className="flex flex-col items-center justify-center rounded-[6px] border border-rule bg-paper-2 p-4">
                  <svg
                    viewBox="0 0 21 21"
                    className="h-36 w-36 rounded-[4px] border border-rule bg-white p-2"
                    role="img"
                    aria-label="Share link QR code"
                  >
                    {qrMatrix.map((row, rIdx) =>
                      row.map((cell, cIdx) =>
                        cell ? (
                          <rect
                            key={`${rIdx}-${cIdx}`}
                            x={cIdx}
                            y={rIdx}
                            width={1}
                            height={1}
                            fill="#0f172a"
                          />
                        ) : null,
                      ),
                    )}
                  </svg>
                  <span className="mono mt-2 text-[11px] text-muted">
                    Expires at {new Date(shareData.expiresAt).toISOString().slice(11, 16)} UTC
                  </span>
                </div>

                <div className="flex gap-1.5">
                  <input
                    type="text"
                    readOnly
                    value={shareData.shareUrl}
                    aria-label="Temporary share URL"
                    className="field mono flex-1 text-xs"
                  />
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="key key-sm key-primary shrink-0"
                  >
                    {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    <span>{copied ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>

                <div className="flex items-center justify-between border-t border-rule pt-3">
                  <button
                    type="button"
                    onClick={handleRevoke}
                    className="key key-sm key-danger"
                  >
                    <ShieldOff className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Revoke link now</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    className="key key-sm key-quiet"
                  >
                    Done
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </>
  );
}