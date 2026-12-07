'use client';

import React, {use, useEffect, useState} from 'react';
import Link from 'next/link';
import {Clock, Download, ShieldAlert, ShieldCheck} from 'lucide-react';
import {type RedeemShareResponse} from '@/contracts/api';
import {Breadcrumbs} from '@/components/shell/Breadcrumbs';
import {PageContainer} from '@/components/shell/PageContainer';
import {FileSizeLabel, FileTypeBadge} from '@/components/ui/FileMeta';
import {formatRemainingTime} from '@/lib/tool-validation';

export default function RedeemSharePage({
  params,
}: {
  params: Promise<{token: string}>;
}) {
  const {token} = use(params);
  const [data, setData] = useState<RedeemShareResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    let active = true;
    async function loadShare() {
      try {
        const res = await fetch(`/api/v1/shares/${encodeURIComponent(token)}`);
        const json = await res.json();
        if (!res.ok) {
          throw new Error(
            json?.error?.message || 'This temporary share link has expired or been revoked.',
          );
        }
        if (active) setData(json.data);
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Share link is invalid or expired.');
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    loadShare();
    return () => {
      active = false;
    };
  }, [token]);

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const countdown = data ? formatRemainingTime(data.expiresAt, nowMs) : null;

  return (
    <PageContainer className="py-8">
      <Breadcrumbs
        items={[
          {name: 'Home', href: '/'},
          {name: 'Shared File', href: `/share/${token}`},
        ]}
      />

      <div className="mx-auto mt-6 max-w-lg">
        {loading ? (
          <div className="cut p-6 text-center text-sm text-muted">
            Validating temporary share token…
          </div>
        ) : error || !data || countdown?.expired ? (
          <div className="panel-error p-6">
            <div className="flex items-start gap-3">
              <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-error" aria-hidden="true" />
              <div>
                <h1 className="text-base font-bold text-ink">Share link expired or revoked</h1>
                <p className="mt-1 text-xs leading-relaxed text-ink-2">
                  {error || 'The 1-hour retention window for this shared output has ended and the file was permanently deleted.'}
                </p>
                <Link href="/tools" className="key key-sm key-primary mt-4 inline-flex">
                  Convert a new file
                </Link>
              </div>
            </div>
          </div>
        ) : (
          <div className="cut p-6 sm:p-8">
            <div className="flex items-center gap-2 text-xs text-success">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              <span className="font-semibold">Verified temporary share link</span>
            </div>

            <h1 className="mt-2 truncate text-xl font-bold text-ink" title={data.filename}>
              {data.filename}
            </h1>

            <div className="mt-3 flex flex-wrap items-center gap-2">
              <FileTypeBadge mimeOrExt={data.mimeType} filename={data.filename} />
              <FileSizeLabel bytes={data.sizeBytes} />
              {countdown ? (
                <span className="mono inline-flex items-center gap-1 text-xs text-muted">
                  <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{countdown.label}</span>
                </span>
              ) : null}
            </div>

            <div className="mt-6">
              <a
                href={data.downloadUrl}
                download={data.filename}
                className="key key-primary flex w-full items-center justify-center gap-2"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                <span>Download Shared File</span>
              </a>
            </div>

            <p className="mt-4 text-[11px] leading-relaxed text-muted">
              Shared files automatically self-destruct when the 1-hour retention timer reaches zero.
            </p>
          </div>
        )}
      </div>
    </PageContainer>
  );
}