'use client';

import React, {useCallback, useEffect, useState} from 'react';
import Link from 'next/link';
import {RefreshCw, ShieldAlert} from 'lucide-react';
import {useAppContext} from '@/components/providers/AppContext';
import {Breadcrumbs} from '@/components/shell/Breadcrumbs';
import {PageContainer} from '@/components/shell/PageContainer';

interface AdminOverviewData {
  stats: {
    totalUsers: number;
    totalJobs: number;
    completedJobs?: number;
    failedJobs?: number;
    successRatePct?: number;
    openTickets: number;
    totalTools: number;
    activeTools: number;
    hostMemoryFreeMB?: number;
    hostMemoryTotalMB?: number;
    hostUptimeMinutes?: number;
  };
  featureFlags: Record<string, unknown>;
  users: Array<{
    id: string;
    email: string;
    role: string;
    planId: string;
    status: string;
    createdAt: string;
  }>;
  jobs: Array<{
    id: string;
    toolId: string;
    status: string;
    stage: string;
    originalTotalBytes: number;
    errorCode?: string | null;
    createdAt: string;
    expiresAt: string;
  }>;
  tickets: Array<{
    ticketId: string;
    email?: string | null;
    topic: string;
    jobId?: string | null;
    message: string;
    status: string;
    createdAt: string;
  }>;
  tools: Array<{
    toolId: string;
    title: string;
    category: string;
    enabled: boolean;
    requiresFeatureFlag?: string | null;
    maxFileMB: number;
    maxPages?: number | null;
  }>;
}

export default function AdminPortalPage() {
  const {addToast} = useAppContext();
  const [data, setData] = useState<AdminOverviewData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/v1/admin/overview', {credentials: 'include'});
      const json = await res.json();
      if (!res.ok) {
        throw new Error(
          json?.error?.message ||
            'Server denied admin access (HTTP 403). Sign in with an account listed in ADMIN_EMAILS.',
        );
      }
      setData(json.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load admin overview.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  const handleUpdateUserPlan = async (userId: string, planId: string) => {
    const res = await fetch(`/api/v1/admin/users/${encodeURIComponent(userId)}`, {
      method: 'PATCH',
      credentials: 'include',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({planId}),
    });
    if (res.ok) {
      addToast({title: `Updated user plan to ${planId}`, tone: 'success'});
      await loadOverview();
    }
  };

  const handleUpdateTicketStatus = async (ticketId: string, status: string) => {
    const res = await fetch(`/api/v1/admin/tickets/${encodeURIComponent(ticketId)}`, {
      method: 'PATCH',
      credentials: 'include',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({status}),
    });
    if (res.ok) {
      addToast({title: `Ticket marked ${status}`, tone: 'success'});
      await loadOverview();
    }
  };

  const handleToggleToolStatus = async (toolId: string, nextEnabled: boolean) => {
    const res = await fetch(`/api/v1/admin/tools/${encodeURIComponent(toolId)}`, {
      method: 'PATCH',
      credentials: 'include',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({enabled: nextEnabled}),
    });
    if (res.ok) {
      addToast({
        title: `${toolId} ${nextEnabled ? 'enabled' : 'disabled'} at runtime`,
        tone: nextEnabled ? 'success' : 'info',
      });
      await loadOverview();
    }
  };

  return (
    <PageContainer className="py-6 sm:py-8">
      <Breadcrumbs
        items={[
          {name: 'Home', href: '/'},
          {name: 'Workspace', href: '/app'},
          {name: 'Admin Portal', href: '/admin'},
        ]}
      />

      <div className="mt-3 flex flex-wrap items-end justify-between gap-4 border-b border-rule pb-5">
        <div>
          <h1 className="text-[length:var(--text-display-s)] text-ink">Admin Operations Portal</h1>
          <p className="mt-1.5 text-sm text-ink-2">
            Server-authorized overview of users, jobs, tool registry, feature flags, and support tickets.
          </p>
        </div>
        <button type="button" onClick={loadOverview} className="key key-sm key-quiet">
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Refresh</span>
        </button>
      </div>

      {loading ? (
        <div className="cut mt-5 p-6 text-sm text-muted">
          Verifying server-side admin session…
        </div>
      ) : error || !data ? (
        <div className="panel-error mt-5 p-5">
          <div className="flex items-start gap-3">
            <ShieldAlert className="mt-0.5 h-5 w-5 text-error" aria-hidden="true" />
            <div>
              <h2 className="text-base font-semibold text-error">Admin Authorization Required (403)</h2>
              <p className="mt-1 text-sm text-ink-2">{error}</p>
              {/* <div className="mt-4 flex flex-wrap gap-2">
                <Link href="/login" className="key key-sm key-primary">
                  Sign in as Admin
                </Link>
                <Link href="/register" className="key key-sm key-quiet">
                  Register admin@fileconvert.app
                </Link>
              </div> */}
            </div>
          </div>
        </div>
      ) : (
        <div className="mt-5 space-y-5">
          {/* KPI summary */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="cut p-4">
              <p className="label">Registered Users</p>
              <p className="mono mt-1 text-2xl font-bold text-ink">{data.stats.totalUsers}</p>
            </div>
            <div className="cut p-4">
              <p className="label">Total Jobs Processed</p>
              <p className="mono mt-1 text-2xl font-bold text-ink">{data.stats.totalJobs}</p>
            </div>
            <div className="cut p-4">
              <p className="label">Active / Total Tools</p>
              <p className="mono mt-1 text-2xl font-bold text-accent-deep">
                {data.stats.activeTools} / {data.stats.totalTools}
              </p>
            </div>
            <div className="cut p-4">
              <p className="label">Open Support Tickets</p>
              <p className="mono mt-1 text-2xl font-bold text-success">{data.stats.openTickets}</p>
            </div>
          </div>

          {/* Feature flags */}
          <section className="cut p-5">
            <h2 className="text-base font-bold text-ink">Server Feature Flags and Worker Controls</h2>
            <div className="mt-3 flex flex-wrap gap-2">
              {Object.entries(data.featureFlags).map(([key, val]) => (
                <div key={key} className="mono rounded-[4px] border border-rule bg-paper-2 px-2.5 py-1.5 text-xs">
                  <span className="font-semibold text-ink-2">{key}:</span>{' '}
                  <span className={val ? 'font-bold text-success' : 'text-muted'}>{String(val)}</span>
                </div>
              ))}
            </div>
          </section>

          {/* Support tickets */}
          <section className="cut p-5">
            <h2 className="text-base font-bold text-ink">Support Tickets ({data.tickets.length})</h2>
            {data.tickets.length === 0 ? (
              <p className="mt-3 text-xs text-muted">No support tickets submitted yet.</p>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[640px] text-left text-xs">
                  <thead className="border-b border-rule text-muted">
                    <tr>
                      <th className="py-2 pr-3">ID</th>
                      <th className="py-2 pr-3">Topic</th>
                      <th className="py-2 pr-3">Contact</th>
                      <th className="py-2 pr-3">Message</th>
                      <th className="py-2 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-rule">
                    {data.tickets.map((t) => (
                      <tr key={t.ticketId}>
                        <td className="mono py-2.5 pr-3 text-ink-2">{t.ticketId.slice(0, 8)}</td>
                        <td className="py-2.5 pr-3 font-medium text-ink">{t.topic}</td>
                        <td className="py-2.5 pr-3 text-ink-2">{t.email || 'Guest'}</td>
                        <td className="max-w-md py-2.5 pr-3 text-ink-2">{t.message}</td>
                        <td className="py-2.5 text-right">
                          <select
                            aria-label={`Status for ticket ${t.ticketId}`}
                            value={t.status}
                            onChange={(e) => handleUpdateTicketStatus(t.ticketId, e.target.value)}
                            className="field h-8 w-auto px-2 text-xs"
                          >
                            <option value="open">Open</option>
                            <option value="in_progress">In Progress</option>
                            <option value="resolved">Resolved</option>
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Users */}
          <section className="cut p-5">
            <h2 className="text-base font-bold text-ink">Registered Users ({data.users.length})</h2>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[600px] text-left text-xs">
                <thead className="border-b border-rule text-muted">
                  <tr>
                    <th className="py-2 pr-3">Email</th>
                    <th className="py-2 pr-3">Role</th>
                    <th className="py-2 pr-3">Plan Entitlement</th>
                    <th className="py-2 text-right">Created</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-rule">
                  {data.users.map((u) => (
                    <tr key={u.id}>
                      <td className="py-2.5 pr-3 font-medium text-ink">{u.email}</td>
                      <td className="py-2.5 pr-3 capitalize text-ink-2">{u.role}</td>
                      <td className="py-2.5 pr-3">
                        <select
                          aria-label={`Plan for ${u.email}`}
                          value={u.planId}
                          onChange={(e) => handleUpdateUserPlan(u.id, e.target.value)}
                          className="field h-8 w-auto px-2 text-xs font-medium"
                        >
                          <option value="FREE">FREE (10/day)</option>
                          <option value="STARTER">STARTER (50/day)</option>
                          <option value="PRO">PRO (200/day)</option>
                          <option value="BUSINESS">BUSINESS (1000/day)</option>
                        </select>
                      </td>
                      <td className="mono py-2.5 text-right text-muted">
                        {u.createdAt.slice(0, 10)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Tool registry */}
          <section className="cut p-5">
            <h2 className="text-base font-bold text-ink">
              Synchronized Tool Registry ({data.tools.length} Tools)
            </h2>
            <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {data.tools.map((tool) => (
                <div
                  key={tool.toolId}
                  className="flex items-center justify-between rounded-[4px] border border-rule bg-paper-2 px-3 py-2 text-xs"
                >
                  <div>
                    <p className="font-semibold text-ink">{tool.title}</p>
                    <p className="mono text-[11px] text-muted">
                      {tool.category}, {tool.maxFileMB}MB{tool.maxPages ? `, ${tool.maxPages}p` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleToggleToolStatus(tool.toolId, !tool.enabled)}
                    className={`tag cursor-pointer font-semibold transition-opacity hover:opacity-80 ${
                      tool.enabled ? 'tag-ok' : 'tag-warn'
                    }`}
                    title="Click to toggle tool runtime availability"
                  >
                    {tool.enabled ? 'Active (Disable)' : 'Disabled (Enable)'}
                  </button>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}
    </PageContainer>
  );
}
