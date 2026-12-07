'use client';

import React, {useCallback, useEffect, useState} from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Bookmark,
  Clock,
  CreditCard,
  Plus,
  RotateCcw,
  Settings,
  ShieldAlert,
  Star,
  Trash2,
} from 'lucide-react';
import {getActiveTools, getToolById} from '@/config/tools';
import {type RecentJobHistoryItem} from '@/contracts/api';
import {useAppContext} from '@/components/providers/AppContext';
import {Breadcrumbs} from '@/components/shell/Breadcrumbs';
import {PageContainer} from '@/components/shell/PageContainer';
import {EmptyState} from '@/components/ui/StateBlocks';
import {JobStatusBadge} from '@/features/jobs/JobResultViews';
import {formatBytes, formatRemainingTime} from '@/lib/tool-validation';

interface FavoriteRecord {
  id: string;
  toolId: string;
}

interface PresetRecord {
  id: string;
  name: string;
  toolId: string;
  settings: Record<string, unknown>;
}

export default function AccountOverviewPage() {
  const {api, usage, me, refreshUsage, addToast} = useAppContext();
  const [jobs, setJobs] = useState<RecentJobHistoryItem[]>([]);
  const [favoritesList, setFavoritesList] = useState<FavoriteRecord[]>([]);
  const [presetsList, setPresetsList] = useState<PresetRecord[]>([]);
  const [selectedFavTool, setSelectedFavTool] = useState('png-to-jpg');
  const [presetName, setPresetName] = useState('');
  const [presetToolId, setPresetToolId] = useState('image-compressor');
  const [loading, setLoading] = useState(true);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const activeTools = getActiveTools();

  const loadWorkspaceData = useCallback(async () => {
    try {
      const items = await api.getRecentJobs();
      setJobs(items);

      if (api.mode === 'live') {
        const [favRes, preRes] = await Promise.all([
          fetch('/api/v1/workspace/favorites', {credentials: 'include'}),
          fetch('/api/v1/workspace/presets', {credentials: 'include'}),
        ]);
        if (favRes.ok) {
          const favJson = await favRes.json();
          setFavoritesList(favJson.data || []);
        }
        if (preRes.ok) {
          const preJson = await preRes.json();
          setPresetsList(preJson.data || []);
        }
      }
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    loadWorkspaceData();
  }, [loadWorkspaceData]);

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const handleDeleteJob = async (jobId: string) => {
    await api.deleteJob(jobId);
    addToast({title: 'Job deleted immediately', tone: 'success'});
    await Promise.all([loadWorkspaceData(), refreshUsage()]);
  };

  const handleAddFavorite = async () => {
    if (api.mode === 'live') {
      const res = await fetch('/api/v1/workspace/favorites', {
        method: 'POST',
        credentials: 'include',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({toolId: selectedFavTool}),
      });
      if (res.ok) {
        addToast({title: 'Favorite tool saved', tone: 'success'});
        await loadWorkspaceData();
      }
    } else {
      setFavoritesList((prev) => [
        ...prev.filter((f) => f.toolId !== selectedFavTool),
        {id: `fav_${Date.now()}`, toolId: selectedFavTool},
      ]);
      addToast({title: 'Favorite tool added (Preview)', tone: 'success'});
    }
  };

  const handleRemoveFavorite = async (toolId: string) => {
    if (api.mode === 'live') {
      await fetch(`/api/v1/workspace/favorites/${encodeURIComponent(toolId)}`, {
        method: 'DELETE',
        credentials: 'include',
      });
      await loadWorkspaceData();
    } else {
      setFavoritesList((prev) => prev.filter((f) => f.toolId !== toolId));
    }
  };

  const handleSavePreset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!presetName.trim()) return;
    const tool = getToolById(presetToolId);
    const defaultSettings = tool?.defaultSettings || {};

    if (api.mode === 'live') {
      const res = await fetch('/api/v1/workspace/presets', {
        method: 'POST',
        credentials: 'include',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          name: presetName.trim(),
          toolId: presetToolId,
          settings: defaultSettings,
        }),
      });
      if (res.ok) {
        setPresetName('');
        addToast({title: 'Conversion preset saved', tone: 'success'});
        await loadWorkspaceData();
      }
    } else {
      setPresetsList((prev) => [
        {id: `pre_${Date.now()}`, name: presetName.trim(), toolId: presetToolId, settings: defaultSettings},
        ...prev,
      ]);
      setPresetName('');
      addToast({title: 'Preset added (Preview)', tone: 'success'});
    }
  };

  const handleDeletePreset = async (id: string) => {
    if (api.mode === 'live') {
      await fetch(`/api/v1/workspace/presets/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        credentials: 'include',
      });
      await loadWorkspaceData();
    } else {
      setPresetsList((prev) => prev.filter((p) => p.id !== id));
    }
  };

  const jobsPct = usage ? Math.min(100, Math.round((usage.jobsUsed / Math.max(1, usage.dailyJobsLimit)) * 100)) : 0;
  const bytesPct = usage ? Math.min(100, Math.round((usage.bytesUsed / Math.max(1, usage.dailyBytesLimit)) * 100)) : 0;

  return (
    <PageContainer className="py-6 sm:py-8">
      <Breadcrumbs
        items={[
          {name: 'Home', href: '/'},
          {name: 'Customer Workspace', href: '/app'},
        ]}
      />

      <div className="mt-3 flex flex-wrap items-end justify-between gap-4 border-b border-rule pb-5">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-[length:var(--text-display-s)] text-ink">Customer Workspace</h1>
            <span className="tag tag-ok">{me?.planId || 'FREE'} Plan</span>
          </div>
          <p className="mt-1.5 text-sm text-ink-2">
            {me?.authenticated
              ? `${[me.firstName, me.lastName].filter(Boolean).join(' ') || 'Account'}${me.company ? ` (${me.company})` : ''} · ${me.email}${me.mobileNumber ? ` · ${me.countryCode || ''} ${me.mobileNumber}` : ''}`
              : 'Guest session active. Sign in is optional. All files expire within 1 hour.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Link href="/app/billing" className="key key-sm key-quiet">
            <CreditCard className="h-4 w-4" aria-hidden="true" />
            <span>Plans &amp; Billing</span>
          </Link>
          <Link href="/app/settings" className="key key-sm key-quiet">
            <Settings className="h-4 w-4" aria-hidden="true" />
            <span>Settings</span>
          </Link>
        </div>
      </div>

      {/* Daily usage */}
      <div className="mt-5 grid gap-3 md:grid-cols-2">
        <div className="cut p-4">
          <div className="flex items-center justify-between text-sm">
            <span className="font-semibold text-ink">Daily tasks used</span>
            <span className="mono font-semibold text-ink">
              {usage ? `${usage.jobsUsed} / ${usage.dailyJobsLimit}` : 'n/a'}
            </span>
          </div>
          <div className="progress-track mt-3">
            <div className="progress-fill" style={{width: `${jobsPct}%`}} />
          </div>
          <p className="mt-2 text-xs text-muted">
            {usage
              ? `${Math.max(0, usage.dailyJobsLimit - usage.jobsUsed)} tasks remaining before 00:00 UTC reset.`
              : 'Loading usage...'}
          </p>
        </div>

        <div className="cut p-4">
          <div className="flex items-center justify-between text-sm">
            <span className="font-semibold text-ink">Daily volume uploaded</span>
            <span className="mono font-semibold text-ink">
              {usage ? `${formatBytes(usage.bytesUsed)} / ${formatBytes(usage.dailyBytesLimit)}` : 'n/a'}
            </span>
          </div>
          <div className="progress-track mt-3">
            <div className="h-full rounded-[999px] bg-accent-2" style={{width: `${bytesPct}%`}} />
          </div>
          <p className="mt-2 text-xs text-muted">
            {usage ? `Max ${formatBytes(usage.maxFileBytes)} per individual file.` : 'Loading allowance...'}
          </p>
        </div>
      </div>

      {/* Favorites and presets */}
      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <section className="cut p-4 sm:p-5">
          <div className="flex items-center gap-2">
            <Star className="h-4 w-4 text-accent-deep" aria-hidden="true" />
            <h2 className="text-base font-bold text-ink">Favorite Tools</h2>
          </div>
          <p className="mt-1 text-xs text-muted">
            Pin frequently used converters for one-click access.
          </p>

          <div className="mt-3 flex gap-1.5">
            <select
              aria-label="Select tool to pin"
              value={selectedFavTool}
              onChange={(e) => setSelectedFavTool(e.target.value)}
              className="field h-9 flex-1 text-xs"
            >
              {activeTools.map((t) => (
                <option key={t.toolId} value={t.toolId}>
                  {t.title}
                </option>
              ))}
            </select>
            <button type="button" onClick={handleAddFavorite} className="key key-sm key-primary">
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Pin tool</span>
            </button>
          </div>

          {favoritesList.length === 0 ? (
            <p className="mt-4 text-xs text-muted">No favorite tools pinned yet.</p>
          ) : (
            <ul className="mt-4 flex flex-wrap gap-1.5">
              {favoritesList.map((fav) => {
                const tool = getToolById(fav.toolId);
                if (!tool) return null;
                return (
                  <li key={fav.toolId} className="tag">
                    <Link href={tool.routePath} className="link font-medium">
                      {tool.title}
                    </Link>
                    <button
                      type="button"
                      onClick={() => handleRemoveFavorite(fav.toolId)}
                      aria-label={`Unpin ${tool.title}`}
                      className="text-muted hover:text-error"
                    >
                      ×
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="cut p-4 sm:p-5">
          <div className="flex items-center gap-2">
            <Bookmark className="h-4 w-4 text-accent-deep" aria-hidden="true" />
            <h2 className="text-base font-bold text-ink">Saved Conversion Presets</h2>
          </div>
          <p className="mt-1 text-xs text-muted">
            Save reusable tool profiles (stores tool settings metadata only, never private files).
          </p>

          <form onSubmit={handleSavePreset} className="mt-3 flex flex-wrap gap-1.5">
            <input
              type="text"
              required
              maxLength={40}
              value={presetName}
              onChange={(e) => setPresetName(e.target.value)}
              placeholder="Preset label (e.g., Webp 80%)"
              className="field h-9 flex-1 text-xs"
            />
            <select
              aria-label="Preset tool"
              value={presetToolId}
              onChange={(e) => setPresetToolId(e.target.value)}
              className="field h-9 w-auto text-xs"
            >
              {activeTools.map((t) => (
                <option key={t.toolId} value={t.toolId}>
                  {t.shortTitle}
                </option>
              ))}
            </select>
            <button type="submit" className="key key-sm key-primary">
              <span>Save</span>
            </button>
          </form>

          {presetsList.length === 0 ? (
            <p className="mt-4 text-xs text-muted">No saved presets yet.</p>
          ) : (
            <ul className="mt-4 divide-y divide-rule text-xs">
              {presetsList.map((preset) => {
                const tool = getToolById(preset.toolId);
                return (
                  <li key={preset.id} className="flex items-center justify-between gap-2 py-2">
                    <div>
                      <span className="font-semibold text-ink">{preset.name}</span>
                      <span className="mx-1.5 text-muted" aria-hidden="true">/</span>
                      <span className="text-ink-2">{tool?.title || preset.toolId}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      {tool ? (
                        <Link href={tool.routePath} className="link inline-flex items-center gap-1 font-medium">
                          <span>Launch</span>
                          <ArrowRight className="h-3 w-3" />
                        </Link>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => handleDeletePreset(preset.id)}
                        aria-label={`Delete preset ${preset.name}`}
                        className="text-muted hover:text-error"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      {/* Recent jobs */}
      <section aria-labelledby="recent-jobs-heading" className="mt-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="recent-jobs-heading" className="text-lg font-bold text-ink">
            Recent Jobs (metadata history, 1-hour file retention)
          </h2>
          <span className="text-xs text-muted">
            Source and output files are automatically deleted within 1 hour.
          </span>
        </div>

        {loading ? (
          <div className="cut mt-3 p-5 text-sm text-muted">
            Loading job metadata…
          </div>
        ) : jobs.length === 0 ? (
          <div className="mt-3">
            <EmptyState
              title="No recent conversion jobs"
              description="Files converted in your current session appear here with their 1-hour retention countdown."
              action={
                <Link href="/tools" className="key key-sm key-primary">
                  Open a tool
                </Link>
              }
            />
          </div>
        ) : (
          <div className="mt-3 overflow-x-auto rounded-[8px] border border-rule">
            <table className="w-full min-w-[740px] text-left text-sm">
              <thead className="border-b border-rule bg-paper-2 text-xs font-semibold text-ink-2">
                <tr>
                  <th className="px-3 py-2.5">Job ID</th>
                  <th className="px-3 py-2.5">Tool</th>
                  <th className="px-3 py-2.5">Created</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5">Retention</th>
                  <th className="px-3 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-rule">
                {jobs.map((job) => {
                  const retention = formatRemainingTime(job.expiresAt, nowMs);
                  const isActive = !retention.expired && job.status !== 'expired' && job.status !== 'cancelled';
                  const tool = getToolById(job.toolId);

                  return (
                    <tr key={job.jobId} className="hover:bg-paper-2">
                      <td className="mono px-3 py-2.5 text-xs text-ink-2">{job.jobId}</td>
                      <td className="px-3 py-2.5 font-medium text-ink">{job.toolTitle}</td>
                      <td className="mono px-3 py-2.5 text-xs text-muted">
                        {new Date(job.createdAt).toISOString().slice(11, 16)} UTC
                      </td>
                      <td className="px-3 py-2.5">
                        <JobStatusBadge status={retention.expired && job.status === 'completed' ? 'expired' : job.status} />
                      </td>
                      <td className="px-3 py-2.5 text-xs">
                        {isActive ? (
                          <span className="mono inline-flex items-center gap-1 text-success">
                            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{retention.label}</span>
                          </span>
                        ) : (
                          <span className="font-medium text-muted">Expired, files deleted</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          {tool ? (
                            <Link href={tool.routePath} className="key key-sm key-quiet">
                              <RotateCcw className="h-3 w-3" aria-hidden="true" />
                              <span>Repeat tool</span>
                            </Link>
                          ) : null}
                          {isActive ? (
                            <button type="button" onClick={() => handleDeleteJob(job.jobId)} className="key key-sm key-danger">
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Delete</span>
                            </button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </PageContainer>
  );
}
