'use client';

import React, {useCallback, useEffect, useState} from 'react';
import {
  Activity,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  KeyRound,
  Lock,
  LogOut,
  Megaphone,
  MessageSquare,
  PauseCircle,
  PlayCircle,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
  Wrench,
} from 'lucide-react';
import {COUNTRY_DIAL_CODES} from '@/components/auth/AuthWidgets';
import {useAppContext} from '@/components/providers/AppContext';
import {PageContainer} from '@/components/shell/PageContainer';

interface AdminSessionInfo {
  authenticated: boolean;
  userId: string;
  email: string;
  fullName: string;
  role: string;
  adminRole: string;
}

interface AdminTeamMember {
  id: string;
  email: string;
  fullName: string;
  countryCode: string;
  mobileNumber: string;
  role: string;
  adminRole: string;
  status: string;
  isRootSuperAdmin: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

interface EngineDiagnosticCheck {
  engine: string;
  status: 'ok' | 'unavailable';
  durationMs: number;
  detail: string;
}

interface AdminPlanConfigItem {
  planId: string;
  name: string;
  monthlyPriceUsd: number;
  annualPriceUsd: number;
  dailyJobsLimit: number;
  dailyUnitsLimit: number;
  maxFileMB: number;
  maxPdfPages: number;
  ocrMaxPages: number;
  concurrencyLimit: number;
}

interface AdminSubscriptionItem {
  id: string;
  userId: string;
  email: string;
  planId: string;
  status: string;
  billingPeriod: string;
  cancelAtPeriodEnd: boolean;
  renewsAt: string | null;
  createdAt: string;
}

interface AdminOverviewData {
  stats: {
    totalUsers: number;
    suspendedUsers?: number;
    totalJobs: number;
    completedJobs: number;
    failedJobs: number;
    queuedJobs?: number;
    successRatePct: number;
    openTickets: number;
    totalTools: number;
    activeTools: number;
    hostCpuCores?: number;
    hostCpuLoadPct?: number;
    hostMemoryFreeMB: number;
    hostMemoryTotalMB: number;
    hostDiskFreeGB?: number;
    hostDiskTotalGB?: number;
    hostUptimeMinutes: number;
    r2ActiveObjectsCount?: number;
    r2ActiveStorageMB?: number;
    r2OverdueCleanupCount?: number;
    mrrUsd?: string;
    arrUsd?: string;
    totalRevenueUsd?: string;
    pastDueRevenueUsd?: string;
    activeSubscriptionsCount?: number;
  };
  plans?: AdminPlanConfigItem[];
  subscriptions?: AdminSubscriptionItem[];
  featureFlags: Record<string, unknown>;
  announcements: Array<{
    id: string;
    message: string;
    tone: string;
    pauseUploads: boolean;
    createdAt: string;
  }>;
  users: Array<{
    id: string;
    email: string;
    fullName: string;
    countryCode?: string;
    mobileNumber?: string;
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
    processingDurationMs?: number | null;
    errorCode?: string | null;
    createdAt: string;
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
  auditEvents: Array<{
    id: string;
    actorType: string;
    actorId: string;
    eventType: string;
    resourceId?: string | null;
    createdAt: string;
  }>;
  tools: Array<{
    toolId: string;
    title: string;
    category: string;
    enabled: boolean;
    minPlanId?: string;
    unitCost?: number;
    requiresFeatureFlag?: string | null;
    maxFileMB: number;
    maxPages?: number | null;
    totalJobs: number;
    completedJobs: number;
    failedJobs: number;
    avgDurationMs: number;
    totalBytes?: number;
  }>;
}

function generateClientTempPassword(): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%&*';
  const all = upper + lower + digits + symbols;
  const pick = (pool: string) => pool[Math.floor(Math.random() * pool.length)];

  const chars = [pick(upper), pick(lower), pick(digits), pick(symbols)];
  for (let i = 4; i < 16; i++) chars.push(pick(all));
  return chars.join('');
}

function PaginationBar({
  currentPage,
  totalItems,
  pageSize,
  onPageChange,
}: {
  currentPage: number;
  totalItems: number;
  pageSize: number;
  onPageChange: (page: number) => void;
}) {
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(totalPages, Math.max(1, currentPage));
  const startItem = totalItems === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const endItem = Math.min(totalItems, safePage * pageSize);

  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-rule pt-3 text-xs">
      <span className="mono text-muted">
        Showing {startItem}–{endItem} of {totalItems}
      </span>

      <div className="flex items-center gap-1.5">
        <button
          type="button"
          disabled={safePage <= 1}
          onClick={() => onPageChange(safePage - 1)}
          aria-label="Previous page"
          className="key key-sm key-quiet disabled:opacity-40"
        >
          <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Prev</span>
        </button>

        <span className="mono rounded-[4px] border border-rule bg-paper-2 px-2.5 py-1 text-xs font-semibold text-ink">
          Page {safePage} / {totalPages}
        </span>

        <button
          type="button"
          disabled={safePage >= totalPages}
          onClick={() => onPageChange(safePage + 1)}
          aria-label="Next page"
          className="key key-sm key-quiet disabled:opacity-40"
        >
          <span>Next</span>
          <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

const TOOLS_PER_PAGE = 12;
const CUSTOMERS_PER_PAGE = 8;
const AUDITS_PER_PAGE = 8;

export default function StealthSuperAdminPortalPage() {
  const {addToast} = useAppContext();

  const [session, setSession] = useState<AdminSessionInfo | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);

  // Dedicated Admin-Only Login Form State
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loggingIn, setLoggingIn] = useState(false);

  // Portal Navigation & Data
  const [activeTab, setActiveTab] = useState<
    'ops' | 'jobs' | 'billing' | 'team' | 'tools' | 'customers' | 'tickets'
  >('ops');
  const [jobStatusFilter, setJobStatusFilter] = useState<string>('all');
  const [editingPlans, setEditingPlans] = useState<Record<string, AdminPlanConfigItem>>({});
  const [overview, setOverview] = useState<AdminOverviewData | null>(null);
  const [team, setTeam] = useState<AdminTeamMember[]>([]);
  const [diagnostics, setDiagnostics] = useState<EngineDiagnosticCheck[] | null>(null);
  const [runningDiagnostics, setRunningDiagnostics] = useState(false);
  const [cleaningStorage, setCleaningStorage] = useState(false);

  // Pagination States
  const [toolsPage, setToolsPage] = useState(1);
  const [toolFilter, setToolFilter] = useState('');
  const [toolCategoryFilter, setToolCategoryFilter] = useState<string>('all');
  const [customersPage, setCustomersPage] = useState(1);
  const [customerSearch, setCustomerSearch] = useState('');
  const [auditsPage, setAuditsPage] = useState(1);

  // Announcement / Emergency Upload Pause Form
  const [annMessage, setAnnMessage] = useState('');
  const [annTone, setAnnTone] = useState<'info' | 'warning' | 'maintenance'>('info');
  const [annPauseUploads, setAnnPauseUploads] = useState(false);

  // Admin Team Creator Form
  const [newAdminName, setNewAdminName] = useState('');
  const [newAdminRole, setNewAdminRole] = useState('super_admin');
  const [newAdminCountry, setNewAdminCountry] = useState('+971');
  const [newAdminMobile, setNewAdminMobile] = useState('');
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [newAdminPassword, setNewAdminPassword] = useState(() => generateClientTempPassword());
  const [sendEmailFlag, setSendEmailFlag] = useState(true);
  const [creatingAdmin, setCreatingAdmin] = useState(false);
  const [teamError, setTeamError] = useState<string | null>(null);
  const [provisionedCreds, setProvisionedCreds] = useState<{
    fullName: string;
    email: string;
    adminRole: string;
    tempPassword: string;
  } | null>(null);
  const [copiedCreds, setCopiedCreds] = useState(false);

  // Rotate Own Admin Password Form
  const [currentPw, setCurrentPw] = useState('');
  const [newOwnPw, setNewOwnPw] = useState('');
  const [rotatingPw, setRotatingPw] = useState(false);

  const loadPortalData = useCallback(async () => {
    const [ovRes, tmRes] = await Promise.all([
      fetch('/api/v1/admin/overview', {credentials: 'include'}),
      fetch('/api/v1/admin/team', {credentials: 'include'}),
    ]);
    if (ovRes.ok) {
      const ovJson = await ovRes.json();
      setOverview(ovJson.data);
    }
    if (tmRes.ok) {
      const tmJson = await tmRes.json();
      setTeam(tmJson.data || []);
    }
  }, []);

  const redirectToAdminLogin = useCallback(() => {
    setSession(null);
    setOverview(null);
    setTeam([]);
    setDiagnostics(null);
    if (typeof window !== 'undefined') {
      sessionStorage.removeItem('fc_admin_active');
      window.location.replace('/adminsecpanel109327736/login');
    }
  }, []);

  const verifyAdminSession = useCallback(async () => {
    setCheckingSession(true);
    try {
      const res = await fetch('/api/v1/admin-auth/session', {
        credentials: 'include',
        cache: 'no-store',
      });
      if (!res.ok) {
        redirectToAdminLogin();
        return;
      }
      const json = await res.json();
      setSession(json.data);
      if (typeof window !== 'undefined') {
        sessionStorage.setItem('fc_admin_active', '1');
      }
      await loadPortalData();
      setCheckingSession(false);
    } catch {
      redirectToAdminLogin();
    }
  }, [loadPortalData, redirectToAdminLogin]);

  useEffect(() => {
    verifyAdminSession();

    // Back-Button (bfcache) & History Restore Guard:
    // If browser restores page from Back button after logout, immediately wipe & redirect
    const handlePageShow = (event: PageTransitionEvent) => {
      if (event.persisted || sessionStorage.getItem('fc_admin_active') !== '1') {
        verifyAdminSession();
      }
    };
    window.addEventListener('pageshow', handlePageShow);
    return () => window.removeEventListener('pageshow', handlePageShow);
  }, [verifyAdminSession]);

  const handleAdminSignOut = async () => {
    // 1. Client cleanup first: wipe memory & sessionStorage immediately
    setSession(null);
    setOverview(null);
    setTeam([]);
    setDiagnostics(null);
    if (typeof window !== 'undefined') {
      sessionStorage.removeItem('fc_admin_active');
    }

    // 2. Server session revocation: marks admin_sessions.revoked_at = NOW() and clears HttpOnly cookie
    try {
      await fetch('/api/v1/admin-auth/logout', {
        method: 'POST',
        credentials: 'include',
        cache: 'no-store',
      });
    } catch {
      // Proceed with redirect even if network interrupted
    }

    // 3. Replace browser history entry so Back button cannot return to dashboard
    if (typeof window !== 'undefined') {
      window.location.replace('/adminsecpanel109327736/login');
    }
  };

  const handleRunDiagnostics = async () => {
    setRunningDiagnostics(true);
    try {
      const res = await fetch('/api/v1/admin/self-test', {
        method: 'POST',
        credentials: 'include',
      });
      if (res.ok) {
        const json = await res.json();
        setDiagnostics(json.data.checks);
        addToast({title: 'Engine diagnostics completed', tone: 'success'});
      }
    } finally {
      setRunningDiagnostics(false);
    }
  };

  const handleForceCleanup = async () => {
    setCleaningStorage(true);
    try {
      const res = await fetch('/api/v1/admin/force-cleanup', {
        method: 'POST',
        credentials: 'include',
      });
      if (res.ok) {
        const json = await res.json();
        addToast({
          title: 'Storage cleanup executed',
          description: `Purged ${json.data.expiredUploadsCount} expired uploads and ${json.data.expiredOutputsCount} outputs.`,
          tone: 'success',
        });
        await loadPortalData();
      }
    } finally {
      setCleaningStorage(false);
    }
  };

  const handlePublishAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!annMessage.trim()) return;
    const res = await fetch('/api/v1/admin/announcements', {
      method: 'POST',
      credentials: 'include',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        message: annMessage.trim(),
        tone: annTone,
        pauseUploads: annPauseUploads,
      }),
    });
    if (res.ok) {
      setAnnMessage('');
      addToast({
        title: annPauseUploads ? 'Emergency Upload Pause Activated' : 'System notice published',
        tone: annPauseUploads ? 'info' : 'success',
      });
      await loadPortalData();
    }
  };

  const handleClearAnnouncement = async (id: string) => {
    await fetch(`/api/v1/admin/announcements/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      credentials: 'include',
    });
    addToast({title: 'System notice cleared & uploads active', tone: 'success'});
    await loadPortalData();
  };

  const handleCreateAdminMember = async (e: React.FormEvent) => {
    e.preventDefault();
    setTeamError(null);
    setCreatingAdmin(true);
    try {
      const res = await fetch('/api/v1/admin/team', {
        method: 'POST',
        credentials: 'include',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          fullName: newAdminName.trim(),
          adminRole: newAdminRole,
          countryCode: newAdminCountry,
          mobileNumber: newAdminMobile.trim(),
          email: newAdminEmail.trim(),
          password: newAdminPassword.trim(),
          sendEmail: sendEmailFlag,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json?.error?.message || 'Could not create admin user.');
      }

      setProvisionedCreds({
        fullName: json.data.fullName,
        email: json.data.email,
        adminRole: json.data.adminRole,
        tempPassword: json.data.generatedTempPassword,
      });
      setNewAdminName('');
      setNewAdminMobile('');
      setNewAdminEmail('');
      setNewAdminPassword(generateClientTempPassword());
      addToast({title: 'New Super Admin provisioned', tone: 'success'});
      await loadPortalData();
    } catch (err) {
      setTeamError(err instanceof Error ? err.message : 'Failed to create admin user.');
    } finally {
      setCreatingAdmin(false);
    }
  };

  const handleResetMemberTempPassword = async (member: AdminTeamMember) => {
    const res = await fetch(`/api/v1/admin/team/${encodeURIComponent(member.id)}/reset-password`, {
      method: 'POST',
      credentials: 'include',
    });
    if (res.ok) {
      const json = await res.json();
      setProvisionedCreds({
        fullName: member.fullName,
        email: member.email,
        adminRole: member.adminRole,
        tempPassword: json.data.generatedTempPassword,
      });
      addToast({title: `Generated new temporary password for ${member.email}`, tone: 'success'});
    }
  };

  const handleRemoveAdminMember = async (member: AdminTeamMember) => {
    const res = await fetch(`/api/v1/admin/team/${encodeURIComponent(member.id)}`, {
      method: 'DELETE',
      credentials: 'include',
    });
    const json = await res.json();
    if (!res.ok) {
      addToast({title: 'Cannot remove admin', description: json?.error?.message, tone: 'error'});
      return;
    }
    addToast({title: `Removed admin ${member.email}`, tone: 'info'});
    await loadPortalData();
  };

  const handleRotateOwnPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newOwnPw.length < 8) return;
    setRotatingPw(true);
    try {
      const res = await fetch('/api/v1/admin-auth/change-password', {
        method: 'POST',
        credentials: 'include',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({currentPassword: currentPw, newPassword: newOwnPw}),
      });
      const json = await res.json();
      if (!res.ok) {
        addToast({title: 'Password rotation failed', description: json?.error?.message, tone: 'error'});
        return;
      }
      setCurrentPw('');
      setNewOwnPw('');
      addToast({title: 'Your Super Admin password was updated', tone: 'success'});
    } finally {
      setRotatingPw(false);
    }
  };

  const handleUpdateToolConfig = async (
    toolId: string,
    enabled: boolean,
    maxFileMB?: number,
    minPlanId?: string,
    unitCost?: number,
  ) => {
    const res = await fetch(`/api/v1/admin/tools/${encodeURIComponent(toolId)}`, {
      method: 'PATCH',
      credentials: 'include',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        enabled,
        ...(maxFileMB ? {maxFileMB} : {}),
        ...(minPlanId ? {minPlanId} : {}),
        ...(unitCost ? {unitCost} : {}),
      }),
    });
    if (res.ok) {
      addToast({title: `Updated ${toolId} entitlements`, tone: 'success'});
      await loadPortalData();
    }
  };

  const handleUpdateCustomerPlan = async (userId: string, planId: string) => {
    const res = await fetch(`/api/v1/admin/users/${encodeURIComponent(userId)}`, {
      method: 'PATCH',
      credentials: 'include',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({planId}),
    });
    if (res.ok) {
      addToast({title: `Customer plan updated to ${planId}`, tone: 'success'});
      await loadPortalData();
    }
  };

  const handleToggleUserStatus = async (userId: string, currentStatus: string) => {
    const nextStatus = currentStatus === 'active' ? 'suspended' : 'active';
    const res = await fetch(`/api/v1/admin/users/${encodeURIComponent(userId)}`, {
      method: 'PATCH',
      credentials: 'include',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({status: nextStatus}),
    });
    if (res.ok) {
      addToast({
        title: `User account ${nextStatus}`,
        tone: nextStatus === 'active' ? 'success' : 'info',
      });
      await loadPortalData();
    }
  };

  const handleSavePlanConfig = async (plan: AdminPlanConfigItem) => {
    const res = await fetch(`/api/v1/admin/plans/${encodeURIComponent(plan.planId)}`, {
      method: 'PATCH',
      credentials: 'include',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        monthlyPriceUsd: Number(plan.monthlyPriceUsd),
        annualPriceUsd: Number(plan.annualPriceUsd),
        dailyJobsLimit: Number(plan.dailyJobsLimit),
        dailyUnitsLimit: Number(plan.dailyUnitsLimit),
        maxFileMB: Number(plan.maxFileMB),
        maxPdfPages: Number(plan.maxPdfPages),
        ocrMaxPages: Number(plan.ocrMaxPages),
        concurrencyLimit: Number(plan.concurrencyLimit),
      }),
    });
    if (res.ok) {
      addToast({title: `Saved ${plan.name} pricing & entitlements`, tone: 'success'});
      await loadPortalData();
    }
  };

  const handlePurgeJob = async (jobId: string) => {
    const res = await fetch(`/api/v1/admin/jobs/${encodeURIComponent(jobId)}`, {
      method: 'DELETE',
      credentials: 'include',
    });
    if (res.ok) {
      addToast({title: `Job ${jobId.slice(0, 8)} purged`, tone: 'info'});
      await loadPortalData();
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
      await loadPortalData();
    }
  };

  // =========================================================================
  // RENDER 1: DEDICATED ADMIN-ONLY SECURITY SIGN-IN GATE
  // =========================================================================
  if (checkingSession || !session) {
    return (
      <div className="flex min-h-screen w-full items-center justify-center bg-paper p-6">
        <div className="cut max-w-md p-8 text-center text-xs text-muted">
          Verifying administrator security session…
        </div>
      </div>
    );
  }

  // =========================================================================
  // RENDER 2: CLASSIC SIDEBAR DASHBOARD LAYOUT + PAGINATED VIEWS
  // =========================================================================
  const isPaused = overview?.announcements?.some((a) => a.pauseUploads);

  // Filtered & Paginated Tools (12 per page)
  const filteredTools = (overview?.tools || []).filter((t) => {
    if (toolCategoryFilter !== 'all' && t.category !== toolCategoryFilter) return false;
    const q = toolFilter.trim().toLowerCase();
    if (!q) return true;
    return (
      t.title.toLowerCase().includes(q) ||
      t.toolId.toLowerCase().includes(q) ||
      t.category.toLowerCase().includes(q)
    );
  });
  const totalToolPages = Math.max(1, Math.ceil(filteredTools.length / TOOLS_PER_PAGE));
  const safeToolsPage = Math.min(totalToolPages, Math.max(1, toolsPage));
  const pagedTools = filteredTools.slice(
    (safeToolsPage - 1) * TOOLS_PER_PAGE,
    safeToolsPage * TOOLS_PER_PAGE,
  );

  // Filtered & Paginated Customers (8 per page)
  const filteredCustomers = (overview?.users || []).filter((u) => {
    const q = customerSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      u.email.toLowerCase().includes(q) ||
      u.fullName.toLowerCase().includes(q) ||
      u.planId.toLowerCase().includes(q)
    );
  });
  const totalCustomerPages = Math.max(1, Math.ceil(filteredCustomers.length / CUSTOMERS_PER_PAGE));
  const safeCustomersPage = Math.min(totalCustomerPages, Math.max(1, customersPage));
  const pagedCustomers = filteredCustomers.slice(
    (safeCustomersPage - 1) * CUSTOMERS_PER_PAGE,
    safeCustomersPage * CUSTOMERS_PER_PAGE,
  );

  // Paginated Security Audit Events (8 per page)
  const allAudits = overview?.auditEvents || [];
  const totalAuditPages = Math.max(1, Math.ceil(allAudits.length / AUDITS_PER_PAGE));
  const safeAuditsPage = Math.min(totalAuditPages, Math.max(1, auditsPage));
  const pagedAudits = allAudits.slice(
    (safeAuditsPage - 1) * AUDITS_PER_PAGE,
    safeAuditsPage * AUDITS_PER_PAGE,
  );

  const sidebarItems: Array<{
    id: 'ops' | 'jobs' | 'billing' | 'team' | 'tools' | 'customers' | 'tickets';
    label: string;
    badge?: string | number;
    icon: React.ComponentType<{className?: string}>;
  }> = [
    {
      id: 'ops',
      label: 'Contabo, R2 & Analytics',
      icon: Activity,
    },
    {
      id: 'jobs',
      label: 'Conversion Jobs Monitor',
      badge: overview?.stats.totalJobs || 0,
      icon: RefreshCw,
    },
    {
      id: 'billing',
      label: 'Revenue, Plans & Limits',
      badge: `$${overview?.stats.mrrUsd || '0'}`,
      icon: Sparkles,
    },
    {
      id: 'team',
      label: 'Admin Team Access',
      badge: team.length,
      icon: UserPlus,
    },
    {
      id: 'tools',
      label: 'Tool Registry & Access',
      badge: overview?.tools.length || 70,
      icon: Wrench,
    },
    {
      id: 'customers',
      label: 'Customers & Security Log',
      badge: overview?.users.length || 0,
      icon: Users,
    },
    {
      id: 'tickets',
      label: 'Support Tickets',
      badge: overview?.stats.openTickets || 0,
      icon: MessageSquare,
    },
  ];

  return (
    <div className="flex min-h-screen w-full flex-col bg-paper lg:flex-row">
      {/* =============================================================== */}
      {/* LEFT CLASSIC FULL-HEIGHT EDGE-TO-EDGE DASHBOARD SIDEBAR         */}
      {/* =============================================================== */}
      <aside
        aria-label="Admin dashboard sidebar"
        className="flex w-full shrink-0 flex-col justify-between border-b border-rule bg-paper-2 p-4 lg:sticky lg:top-0 lg:h-screen lg:w-64 lg:border-b-0 lg:border-e"
      >
          <div>
            {/* Admin Identity Header */}
            <div className="border-b border-rule pb-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="tag tag-accent font-semibold uppercase">{session.adminRole}</span>
                {isPaused ? (
                  <span className="tag tag-error text-[10px] font-semibold">PAUSED</span>
                ) : (
                  <span className="tag tag-ok text-[10px] font-semibold">LIVE</span>
                )}
              </div>
              <p className="mt-2 truncate text-sm font-bold text-ink">{session.fullName}</p>
              <p className="mono truncate text-[11px] text-muted" title={session.email}>
                {session.email}
              </p>
            </div>

            {/* Sidebar Menu Links */}
            <nav aria-label="Mission control sections" className="mt-3 space-y-1">
              <p className="label mb-1.5 px-2">Mission Control</p>
              {sidebarItems.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveTab(item.id)}
                    aria-current={active ? 'page' : undefined}
                    className={`flex w-full items-center justify-between gap-2 rounded-[6px] px-3 py-2.5 text-left text-xs font-medium transition-colors ${
                      active
                        ? 'border border-accent-edge bg-accent-wash font-semibold text-ink'
                        : 'text-ink-2 hover:bg-paper-2 hover:text-ink'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 truncate">
                      <Icon
                        className={`h-4 w-4 shrink-0 ${active ? 'text-accent-deep' : 'text-muted'}`}
                      />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.badge !== undefined ? (
                      <span className="mono rounded-[4px] border border-rule bg-paper px-1.5 py-0.5 text-[10px] font-semibold text-ink-2">
                        {item.badge}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Sidebar Footer Actions */}
          <div className="mt-6 space-y-2 border-t border-rule pt-3.5">
            <button
              type="button"
              onClick={loadPortalData}
              className="key key-sm key-quiet w-full justify-center"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Refresh Telemetry</span>
            </button>
            <button
              type="button"
              onClick={handleAdminSignOut}
              className="key key-sm key-danger w-full justify-center"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Lock &amp; Sign Out</span>
            </button>
          </div>
        </aside>

        {/* =============================================================== */}
      {/* RIGHT FULL-WIDTH MAIN DASHBOARD WORKSPACE                       */}
      {/* =============================================================== */}
      <div className="min-w-0 flex-1 space-y-5 p-5 sm:p-6">
          {/* Top KPI Summary Bar */}
          {overview ? (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
              <div className="cut p-4">
                <p className="label">Conversion Success</p>
                <p className="mono mt-1 text-2xl font-bold text-success">
                  {overview.stats.successRatePct}%
                </p>
                <p className="mono text-[11px] text-muted">
                  {overview.stats.completedJobs} ok / {overview.stats.failedJobs} failed
                </p>
              </div>
              <div className="cut p-4">
                <p className="label">Active / Total Tools</p>
                <p className="mono mt-1 text-2xl font-bold text-accent-deep">
                  {overview.stats.activeTools} / {overview.stats.totalTools}
                </p>
                <p className="text-[11px] text-muted">Synchronized registry</p>
              </div>
              <div className="cut p-4">
                <p className="label">Users &amp; Admins</p>
                <p className="mono mt-1 text-2xl font-bold text-ink">{overview.stats.totalUsers}</p>
                <p className="text-[11px] text-muted">{team.length} Super Admin(s)</p>
              </div>
              <div className="cut p-4">
                <p className="label">Host RAM Free</p>
                <p className="mono mt-1 text-lg font-bold text-ink">
                  {overview.stats.hostMemoryFreeMB} / {overview.stats.hostMemoryTotalMB} MB
                </p>
                <p className="mono text-[11px] text-muted">
                  Uptime: {overview.stats.hostUptimeMinutes}m
                </p>
              </div>
              <div className="cut p-4">
                <p className="label">Open Tickets</p>
                <p className="mono mt-1 text-2xl font-bold text-ink">
                  {overview.stats.openTickets}
                </p>
                <p className="text-[11px] text-muted">Support queue</p>
              </div>
            </div>
          ) : null}

          {/* ============================================================= */}
          {/* VIEW 1: OPERATIONS, ENGINE DIAGNOSTICS & EMERGENCY CONTROLS   */}
          {/* ============================================================= */}
{activeTab === 'ops' ? (
            <div className="space-y-5">
              {/* Contabo Resource Monitor & Cloudflare R2 Storage Monitor */}
              {overview ? (
                <div className="grid gap-4 md:grid-cols-3">
                  <div className="cut p-4">
                    <p className="label">Contabo CPU &amp; Worker Load</p>
                    <p className="mono mt-1 text-xl font-bold text-ink">
                      {overview.stats.hostCpuLoadPct ?? 0}% Load ({overview.stats.hostCpuCores ?? 2} vCPU)
                    </p>
                    <p className="mono mt-1 text-[11px] text-muted">
                      Active Queue: {overview.stats.queuedJobs ?? 0} running/queued
                    </p>
                  </div>
                  <div className="cut p-4">
                    <p className="label">Contabo Disk &amp; Temp Workspace</p>
                    <p className="mono mt-1 text-xl font-bold text-ink">
                      {overview.stats.hostDiskFreeGB ?? 0} GB Free / {overview.stats.hostDiskTotalGB ?? 0} GB
                    </p>
                    <p className="mono mt-1 text-[11px] text-muted">
                      RAM Free: {overview.stats.hostMemoryFreeMB} / {overview.stats.hostMemoryTotalMB} MB
                    </p>
                  </div>
                  <div className="cut p-4">
                    <p className="label">Cloudflare R2 / Storage Monitor</p>
                    <p className="mono mt-1 text-xl font-bold text-accent-deep">
                      {overview.stats.r2ActiveObjectsCount ?? 0} active objects ({overview.stats.r2ActiveStorageMB ?? 0} MB)
                    </p>
                    <p className="mono mt-1 text-[11px] text-muted">
                      Overdue 1h cleanup items: {overview.stats.r2OverdueCleanupCount ?? 0}
                    </p>
                  </div>
                </div>
              ) : null}

              {/* Most-Used vs. Least-Used Tool Analytics */}
              {overview ? (
                <div className="grid gap-4 xl:grid-cols-2">
                  <section className="cut p-5">
                    <h2 className="text-sm font-bold text-ink">Most-Used Conversion Tools (Top 6)</h2>
                    <ul className="mt-3 divide-y divide-rule text-xs">
                      {[...overview.tools]
                        .sort((a, b) => b.totalJobs - a.totalJobs)
                        .slice(0, 6)
                        .map((t) => (
                          <li key={t.toolId} className="flex items-center justify-between py-2">
                            <div>
                              <span className="font-semibold text-ink">{t.title}</span>
                              <span className="mono ms-2 text-[11px] text-muted">({t.category})</span>
                            </div>
                            <span className="mono font-semibold text-accent-deep">
                              {t.totalJobs} jobs · {t.avgDurationMs}ms avg
                            </span>
                          </li>
                        ))}
                    </ul>
                  </section>

                  <section className="cut p-5">
                    <h2 className="text-sm font-bold text-ink">Least-Used Tools (Bottom 6)</h2>
                    <ul className="mt-3 divide-y divide-rule text-xs">
                      {[...overview.tools]
                        .filter((t) => t.enabled)
                        .sort((a, b) => a.totalJobs - b.totalJobs)
                        .slice(0, 6)
                        .map((t) => (
                          <li key={t.toolId} className="flex items-center justify-between py-2">
                            <div>
                              <span className="font-semibold text-ink">{t.title}</span>
                              <span className="mono ms-2 text-[11px] text-muted">({t.category})</span>
                            </div>
                            <span className="mono text-muted">
                              {t.totalJobs} jobs · {t.maxFileMB}MB cap
                            </span>
                          </li>
                        ))}
                    </ul>
                  </section>
                </div>
              ) : null}

              <div className="grid gap-4 xl:grid-cols-2">
                <section className="cut p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-base font-bold text-ink">
                        Contabo Engine Self-Test &amp; Benchmark
                      </h2>
                      <p className="text-xs text-muted">
                        Verify Sharp, pdf-lib, Poppler, Tesseract OCR, qpdf, and /tmp disk readiness.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={runningDiagnostics}
                      onClick={handleRunDiagnostics}
                      className="key key-sm key-primary"
                    >
                      <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{runningDiagnostics ? 'Testing…' : 'Run Diagnostics'}</span>
                    </button>
                  </div>

                  {diagnostics ? (
                    <ul className="mt-4 divide-y divide-rule text-xs">
                      {diagnostics.map((chk) => (
                        <li key={chk.engine} className="flex items-center justify-between gap-2 py-2.5">
                          <div>
                            <p className="font-semibold text-ink">{chk.engine}</p>
                            <p className="mono text-[11px] text-muted">{chk.detail}</p>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="mono text-[11px] text-muted">{chk.durationMs}ms</span>
                            <span
                              className={`tag font-semibold ${
                                chk.status === 'ok' ? 'tag-ok' : 'tag-warn'
                              }`}
                            >
                              {chk.status === 'ok' ? 'OK' : 'MISSING'}
                            </span>
                          </div>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-4 text-xs text-muted">
                      Click &ldquo;Run Diagnostics&rdquo; to execute a live smoke test across all server conversion binaries.
                    </p>
                  )}
                </section>

                <section className="cut space-y-4 p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule pb-3">
                    <div>
                      <h2 className="text-base font-bold text-ink">
                        Storage Hygiene &amp; Emergency Controls
                      </h2>
                      <p className="text-xs text-muted">
                        Trigger immediate 1-hour expiry cleanup or post a site-wide maintenance notice.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={cleaningStorage}
                      onClick={handleForceCleanup}
                      className="key key-sm key-quiet"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{cleaningStorage ? 'Purging…' : 'Force Cleanup Now'}</span>
                    </button>
                  </div>

                  <form onSubmit={handlePublishAnnouncement} className="space-y-3">
                    <div>
                      <label htmlFor="ann-msg" className="label mb-1 block">
                        Site-Wide Announcement / Maintenance Banner
                      </label>
                      <input
                        id="ann-msg"
                        type="text"
                        required
                        maxLength={400}
                        value={annMessage}
                        onChange={(e) => setAnnMessage(e.target.value)}
                        placeholder="e.g., Scheduled worker maintenance at 02:00 UTC."
                        className="field text-xs"
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-3">
                        <select
                          aria-label="Banner tone"
                          value={annTone}
                          onChange={(e) =>
                            setAnnTone(e.target.value as 'info' | 'warning' | 'maintenance')
                          }
                          className="field h-9 w-auto text-xs"
                        >
                          <option value="info">Info Banner</option>
                          <option value="warning">Warning Banner</option>
                          <option value="maintenance">Maintenance Alert</option>
                        </select>

                        <label className="flex cursor-pointer items-center gap-1.5 text-xs font-medium text-ink">
                          <input
                            type="checkbox"
                            checked={annPauseUploads}
                            onChange={(e) => setAnnPauseUploads(e.target.checked)}
                            className="h-4 w-4 rounded border-rule-2 accent-accent"
                          />
                          <span>Pause new public uploads</span>
                        </label>
                      </div>

                      <button type="submit" className="key key-sm key-primary">
                        <Megaphone className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Publish Notice</span>
                      </button>
                    </div>
                  </form>

                  {overview && overview.announcements.length > 0 ? (
                    <div className="space-y-2 border-t border-rule pt-3">
                      <p className="label">Active Banners:</p>
                      {overview.announcements.map((a) => (
                        <div
                          key={a.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-[4px] border border-rule bg-paper-2 px-3 py-2 text-xs"
                        >
                          <div className="flex items-center gap-2">
                            {a.pauseUploads ? (
                              <PauseCircle className="h-4 w-4 text-error" />
                            ) : (
                              <PlayCircle className="h-4 w-4 text-success" />
                            )}
                            <span className="font-medium text-ink">{a.message}</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleClearAnnouncement(a.id)}
                            className="key key-sm key-danger"
                          >
                            Clear &amp; Resume
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : null}
                </section>
              </div>
            </div>
          ) : null}

          {/* ============================================================= */}
          {/* VIEW: CONVERSION JOBS MONITOR (COMPLETED / FAILED / QUEUED)   */}
          {/* ============================================================= */}
          {activeTab === 'jobs' && overview ? (
            <section className="cut p-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-rule pb-4">
                <div>
                  <h2 className="text-base font-bold text-ink">
                    Live Conversion Jobs Stream ({overview.jobs.length} recent)
                  </h2>
                  <p className="text-xs text-muted">
                    Completed: {overview.stats.completedJobs} · Failed: {overview.stats.failedJobs} · Queued/Processing: {overview.stats.queuedJobs ?? 0}
                  </p>
                </div>
                <select
                  aria-label="Filter jobs by status"
                  value={jobStatusFilter}
                  onChange={(e) => setJobStatusFilter(e.target.value)}
                  className="field h-9 w-auto text-xs"
                >
                  <option value="all">All Statuses</option>
                  <option value="completed">Completed</option>
                  <option value="failed">Failed</option>
                  <option value="queued">Queued / Processing</option>
                </select>
              </div>

              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[680px] text-left text-xs">
                  <thead className="border-b border-rule text-muted">
                    <tr>
                      <th className="py-2 pr-3">Job ID</th>
                      <th className="py-2 pr-3">Tool</th>
                      <th className="py-2 pr-3">Status &amp; Stage</th>
                      <th className="py-2 pr-3">Duration</th>
                      <th className="py-2 pr-3">Created</th>
                      <th className="py-2 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-rule">
                    {overview.jobs
                      .filter((j) =>
                        jobStatusFilter === 'all'
                          ? true
                          : jobStatusFilter === 'queued'
                            ? j.status === 'queued' || j.status === 'processing'
                            : j.status === jobStatusFilter,
                      )
                      .map((j) => (
                        <tr key={j.id}>
                          <td className="mono py-2.5 pr-3 text-ink-2">{j.id.slice(0, 12)}</td>
                          <td className="py-2.5 pr-3 font-semibold text-ink">{j.toolId}</td>
                          <td className="py-2.5 pr-3">
                            <span
                              className={`tag font-semibold uppercase ${
                                j.status === 'completed'
                                  ? 'tag-ok'
                                  : j.status === 'failed'
                                    ? 'tag-error'
                                    : 'tag-warn'
                              }`}
                            >
                              {j.status}
                            </span>
                            {j.errorCode ? (
                              <span className="mono ms-1.5 text-[11px] text-error">{j.errorCode}</span>
                            ) : null}
                          </td>
                          <td className="mono py-2.5 pr-3 text-ink-2">
                            {j.processingDurationMs ? `${j.processingDurationMs}ms` : '—'}
                          </td>
                          <td className="mono py-2.5 pr-3 text-muted">
                            {j.createdAt.slice(11, 19)} UTC
                          </td>
                          <td className="py-2.5 text-right">
                            {j.status !== 'cancelled' ? (
                              <button
                                type="button"
                                onClick={() => handlePurgeJob(j.id)}
                                className="key key-sm key-danger"
                              >
                                Purge
                              </button>
                            ) : (
                              <span className="text-muted">Purged</span>
                            )}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </section>
          ) : null}

          {/* ============================================================= */}
          {/* VIEW: REVENUE, SUBSCRIPTIONS & CENTRALIZED PLAN EDITOR        */}
          {/* ============================================================= */}
          {activeTab === 'billing' && overview ? (
            <div className="space-y-5">
              {/* Revenue & MRR Summary Cards */}
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="cut p-4">
                  <p className="label">Monthly Recurring Revenue (MRR)</p>
                  <p className="mono mt-1 text-2xl font-bold text-success">
                    ${overview.stats.mrrUsd || '0.00'}
                  </p>
                </div>
                <div className="cut p-4">
                  <p className="label">Annual Run Rate (ARR)</p>
                  <p className="mono mt-1 text-2xl font-bold text-accent-deep">
                    ${overview.stats.arrUsd || '0.00'}
                  </p>
                </div>
                <div className="cut p-4">
                  <p className="label">Total Collected Revenue</p>
                  <p className="mono mt-1 text-2xl font-bold text-ink">
                    ${overview.stats.totalRevenueUsd || '0.00'}
                  </p>
                </div>
                <div className="cut p-4">
                  <p className="label">Active Paid Subscriptions</p>
                  <p className="mono mt-1 text-2xl font-bold text-ink">
                    {overview.stats.activeSubscriptionsCount ?? 0}
                  </p>
                </div>
              </div>

              {/* Admin Centralized Plan Pricing & Entitlements Editor */}
              <section className="cut p-5">
                <h2 className="text-base font-bold text-ink">
                  Centralized Plan Pricing &amp; Entitlements Editor
                </h2>
                <p className="text-xs text-muted">
                  Changes saved here immediately update /pricing, /app/billing, upload file-size caps, usage-unit balances, and worker concurrency across the platform.
                </p>

                <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
                  {(overview.plans || []).map((plan) => {
                    const draft = editingPlans[plan.planId] || plan;
                    const updateDraft = (patch: Partial<AdminPlanConfigItem>) =>
                      setEditingPlans((prev) => ({
                        ...prev,
                        [plan.planId]: {...draft, ...patch},
                      }));

                    return (
                      <div
                        key={plan.planId}
                        className="flex flex-col justify-between space-y-3 rounded-[6px] border border-rule bg-paper-2 p-4 text-xs"
                      >
                        <div>
                          <div className="flex items-center justify-between border-b border-rule pb-2">
                            <span className="font-bold text-ink">{plan.name}</span>
                            <span className="tag font-semibold">{plan.planId}</span>
                          </div>

                          <div className="mt-3 grid grid-cols-2 gap-2">
                            <div>
                              <label className="label block">Monthly ($)</label>
                              <input
                                type="number"
                                step="0.01"
                                value={draft.monthlyPriceUsd}
                                onChange={(e) =>
                                  updateDraft({monthlyPriceUsd: Number(e.target.value)})
                                }
                                className="field mono mt-0.5 h-8 text-xs"
                              />
                            </div>
                            <div>
                              <label className="label block">Annual ($)</label>
                              <input
                                type="number"
                                step="0.01"
                                value={draft.annualPriceUsd}
                                onChange={(e) =>
                                  updateDraft({annualPriceUsd: Number(e.target.value)})
                                }
                                className="field mono mt-0.5 h-8 text-xs"
                              />
                            </div>
                            <div>
                              <label className="label block">Daily Tasks</label>
                              <input
                                type="number"
                                value={draft.dailyJobsLimit}
                                onChange={(e) =>
                                  updateDraft({dailyJobsLimit: Number(e.target.value)})
                                }
                                className="field mono mt-0.5 h-8 text-xs"
                              />
                            </div>
                            <div>
                              <label className="label block">Daily Units</label>
                              <input
                                type="number"
                                value={draft.dailyUnitsLimit}
                                onChange={(e) =>
                                  updateDraft({dailyUnitsLimit: Number(e.target.value)})
                                }
                                className="field mono mt-0.5 h-8 text-xs"
                              />
                            </div>
                            <div>
                              <label className="label block">Max File (MB)</label>
                              <input
                                type="number"
                                value={draft.maxFileMB}
                                onChange={(e) => updateDraft({maxFileMB: Number(e.target.value)})}
                                className="field mono mt-0.5 h-8 text-xs"
                              />
                            </div>
                            <div>
                              <label className="label block">Concurrency</label>
                              <input
                                type="number"
                                value={draft.concurrencyLimit}
                                onChange={(e) =>
                                  updateDraft({concurrencyLimit: Number(e.target.value)})
                                }
                                className="field mono mt-0.5 h-8 text-xs"
                              />
                            </div>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleSavePlanConfig(draft)}
                          className="key key-sm key-primary w-full justify-center"
                        >
                          Save {plan.name} Rules
                        </button>
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* Active Subscriptions & Renewals Stream */}
              <section className="cut p-5">
                <h2 className="text-base font-bold text-ink">
                  Subscriptions &amp; Renewal Schedule ({(overview.subscriptions || []).length})
                </h2>
                {!overview.subscriptions || overview.subscriptions.length === 0 ? (
                  <p className="mt-3 text-xs text-muted">No subscriptions recorded yet.</p>
                ) : (
                  <div className="mt-3 overflow-x-auto">
                    <table className="w-full min-w-[580px] text-left text-xs">
                      <thead className="border-b border-rule text-muted">
                        <tr>
                          <th className="py-2 pr-3">Subscriber</th>
                          <th className="py-2 pr-3">Plan &amp; Interval</th>
                          <th className="py-2 pr-3">Status</th>
                          <th className="py-2 text-right">Next Renewal</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-rule">
                        {overview.subscriptions.map((sub) => (
                          <tr key={sub.id}>
                            <td className="mono py-2.5 pr-3 font-medium text-ink">{sub.email}</td>
                            <td className="py-2.5 pr-3 font-semibold text-ink">
                              {sub.planId} ({sub.billingPeriod})
                            </td>
                            <td className="py-2.5 pr-3">
                              <span
                                className={`tag font-semibold uppercase ${
                                  sub.status === 'active'
                                    ? 'tag-ok'
                                    : sub.status === 'past_due'
                                      ? 'tag-error'
                                      : 'tag-warn'
                                }`}
                              >
                                {sub.status}
                                {sub.cancelAtPeriodEnd ? ' (Cancels at end)' : ''}
                              </span>
                            </td>
                            <td className="mono py-2.5 text-right text-muted">
                              {sub.renewsAt ? sub.renewsAt.slice(0, 10) : '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </div>
          ) : null}

          {/* ============================================================= */}
          {/* VIEW 2: SUPER ADMIN TEAM MANAGEMENT                           */}
          {/* ============================================================= */}
          {activeTab === 'team' ? (
            <div className="space-y-5">
              {provisionedCreds ? (
                <div className="panel-ok p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                      <CheckCircle2 className="mt-0.5 h-5 w-5 text-success" aria-hidden="true" />
                      <div>
                        <h3 className="text-sm font-bold text-ink">
                          Administrator Credentials Generated for {provisionedCreds.fullName}
                        </h3>
                        <p className="mt-0.5 text-xs text-ink-2">
                          Copy and share these credentials securely. The temporary password is shown only once:
                        </p>
                        <div className="mono mt-2.5 rounded-[4px] border border-rule bg-paper p-3 text-xs text-ink">
                          <div>
                            Portal URL:{' '}
                            {typeof window !== 'undefined'
                              ? window.location.href
                              : '/adminsecpanel109327736'}
                          </div>
                          <div>Email: {provisionedCreds.email}</div>
                          <div>Assigned Role: {provisionedCreds.adminRole}</div>
                          <div>
                            Temporary Password: <strong>{provisionedCreds.tempPassword}</strong>
                          </div>
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={async () => {
                          await navigator.clipboard.writeText(
                            `Admin Portal: ${window.location.href}\nEmail: ${provisionedCreds.email}\nRole: ${provisionedCreds.adminRole}\nTemp Password: ${provisionedCreds.tempPassword}`,
                          );
                          setCopiedCreds(true);
                          setTimeout(() => setCopiedCreds(false), 2000);
                        }}
                        className="key key-sm key-primary"
                      >
                        {copiedCreds ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                        <span>{copiedCreds ? 'Copied' : 'Copy Credentials'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setProvisionedCreds(null)}
                        className="key key-sm key-quiet"
                      >
                        Dismiss
                      </button>
                    </div>
                  </div>
                </div>
              ) : null}

              <div className="grid gap-5 xl:grid-cols-12">
                <section className="cut p-5 xl:col-span-5">
                  <div className="flex items-center gap-2">
                    <UserPlus className="h-4 w-4 text-accent-deep" aria-hidden="true" />
                    <h2 className="text-base font-bold text-ink">Provision New Admin User</h2>
                  </div>
                  <p className="mt-1 text-xs text-muted">
                    Add a trusted administrator to this security portal. Default role is Super Admin.
                  </p>

                  <form onSubmit={handleCreateAdminMember} className="mt-4 space-y-3.5">
                    {teamError ? (
                      <div role="alert" className="panel-error px-3 py-2 text-xs text-error">
                        {teamError}
                      </div>
                    ) : null}

                    <div>
                      <label htmlFor="adm-fullname" className="label mb-1 block">
                        Full Name *
                      </label>
                      <input
                        id="adm-fullname"
                        type="text"
                        required
                        value={newAdminName}
                        onChange={(e) => setNewAdminName(e.target.value)}
                        placeholder="e.g., Khalid Al-Mansoori"
                        className="field text-xs"
                      />
                    </div>

                    <div>
                      <label htmlFor="adm-role" className="label mb-1 block">
                        Assigned Admin Role
                      </label>
                      <select
                        id="adm-role"
                        value={newAdminRole}
                        onChange={(e) => setNewAdminRole(e.target.value)}
                        className="field text-xs"
                      >
                        <option value="super_admin">
                          Super Admin (Full Portal Access — Default)
                        </option>
                      </select>
                    </div>

                    <div>
                      <label htmlFor="adm-mobile" className="label mb-1 block">
                        Mobile Number *
                      </label>
                      <div className="flex gap-1.5">
                        <select
                          aria-label="Admin country code"
                          value={newAdminCountry}
                          onChange={(e) => setNewAdminCountry(e.target.value)}
                          className="field mono w-36 shrink-0 text-xs"
                        >
                          {COUNTRY_DIAL_CODES.map((c) => (
                            <option key={`${c.iso}-${c.code}`} value={c.code}>
                              {c.iso} ({c.code})
                            </option>
                          ))}
                        </select>
                        <input
                          id="adm-mobile"
                          type="tel"
                          required
                          value={newAdminMobile}
                          onChange={(e) => setNewAdminMobile(e.target.value)}
                          placeholder="50 123 4567"
                          className="field mono flex-1 text-xs"
                        />
                      </div>
                    </div>

                    <div>
                      <label htmlFor="adm-email" className="label mb-1 block">
                        Email Address *
                      </label>
                      <input
                        id="adm-email"
                        type="email"
                        required
                        value={newAdminEmail}
                        onChange={(e) => setNewAdminEmail(e.target.value)}
                        placeholder="colleague@fileconvert.app"
                        className="field text-xs"
                      />
                    </div>

                    <div>
                      <div className="mb-1 flex items-center justify-between">
                        <label htmlFor="adm-temp-pass" className="label">
                          Temporary Password *
                        </label>
                        <button
                          type="button"
                          onClick={() => setNewAdminPassword(generateClientTempPassword())}
                          className="link inline-flex items-center gap-1 text-[11px] font-medium"
                        >
                          <KeyRound className="h-3 w-3" aria-hidden="true" />
                          <span>Auto-generate strong pass</span>
                        </button>
                      </div>
                      <input
                        id="adm-temp-pass"
                        type="text"
                        required
                        minLength={8}
                        value={newAdminPassword}
                        onChange={(e) => setNewAdminPassword(e.target.value)}
                        className="field mono text-xs"
                      />
                    </div>

                    <label className="flex cursor-pointer items-center gap-2 text-xs text-ink-2">
                      <input
                        type="checkbox"
                        checked={sendEmailFlag}
                        onChange={(e) => setSendEmailFlag(e.target.checked)}
                        className="h-4 w-4 rounded border-rule-2 accent-accent"
                      />
                      <span>Send temporary credentials via Resend email</span>
                    </label>

                    <button type="submit" disabled={creatingAdmin} className="key key-primary w-full">
                      <Plus className="h-4 w-4" aria-hidden="true" />
                      <span>
                        {creatingAdmin ? 'Provisioning Admin…' : 'Create Super Admin Account'}
                      </span>
                    </button>
                  </form>
                </section>

                <div className="space-y-5 xl:col-span-7">
                  <section className="cut p-5">
                    <h2 className="text-base font-bold text-ink">
                      Authorized Administrators ({team.length})
                    </h2>
                    <p className="mt-0.5 text-xs text-muted">
                      The primary root Super Admin (admin@fileconvert.app) is protected against deletion.
                    </p>

                    <div className="mt-4 overflow-x-auto">
                      <table className="w-full min-w-[540px] text-left text-xs">
                        <thead className="border-b border-rule text-muted">
                          <tr>
                            <th className="py-2 pr-3">Full Name &amp; Email</th>
                            <th className="py-2 pr-3">Mobile</th>
                            <th className="py-2 pr-3">Assigned Role</th>
                            <th className="py-2 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-rule">
                          {team.map((member) => (
                            <tr key={member.id}>
                              <td className="py-3 pr-3">
                                <p className="font-semibold text-ink">{member.fullName}</p>
                                <p className="mono text-[11px] text-muted">{member.email}</p>
                              </td>
                              <td className="mono py-3 pr-3 text-ink-2">
                                {member.mobileNumber
                                  ? `${member.countryCode} ${member.mobileNumber}`
                                  : '—'}
                              </td>
                              <td className="py-3 pr-3">
                                <span className="tag tag-accent font-semibold uppercase">
                                  {member.adminRole}
                                </span>
                                {member.isRootSuperAdmin ? (
                                  <span className="tag tag-ok ms-1 font-semibold">ROOT OWNER</span>
                                ) : null}
                              </td>
                              <td className="py-3 text-right">
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => handleResetMemberTempPassword(member)}
                                    className="key key-sm key-quiet"
                                    title="Generate new temporary password"
                                  >
                                    <KeyRound className="h-3 w-3" aria-hidden="true" />
                                    <span>Reset Temp Pass</span>
                                  </button>
                                  {!member.isRootSuperAdmin && member.id !== session.userId ? (
                                    <button
                                      type="button"
                                      onClick={() => handleRemoveAdminMember(member)}
                                      className="key key-sm key-danger"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                      <span>Remove</span>
                                    </button>
                                  ) : null}
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>

                  <section className="cut p-5">
                    <h3 className="text-sm font-bold text-ink">
                      Rotate Your Admin Password ({session.email})
                    </h3>
                    <form onSubmit={handleRotateOwnPassword} className="mt-3 grid gap-3 sm:grid-cols-3">
                      <input
                        type="password"
                        required
                        value={currentPw}
                        onChange={(e) => setCurrentPw(e.target.value)}
                        placeholder="Current password"
                        className="field text-xs"
                      />
                      <input
                        type="password"
                        required
                        minLength={8}
                        value={newOwnPw}
                        onChange={(e) => setNewOwnPw(e.target.value)}
                        placeholder="New password (8+ chars)"
                        className="field text-xs"
                      />
                      <button type="submit" disabled={rotatingPw} className="key key-sm key-primary">
                        {rotatingPw ? 'Updating…' : 'Update My Password'}
                      </button>
                    </form>
                  </section>
                </div>
              </div>
            </div>
          ) : null}

          {/* ============================================================= */}
          {/* VIEW 3: PAGINATED 70-TOOL REGISTRY & INLINE LIMIT EDITOR      */}
          {/* ============================================================= */}
          {activeTab === 'tools' ? (
            <section className="cut p-5">
              <div className="flex flex-col gap-3 border-b border-rule pb-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="text-base font-bold text-ink">
                    Tool Registry, Telemetry &amp; Limit Controls ({filteredTools.length})
                  </h2>
                  <p className="text-xs text-muted">
                    Toggle any tool active/disabled or adjust its Max File Size (MB) at runtime.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Filter tools by category"
                    value={toolCategoryFilter}
                    onChange={(e) => {
                      setToolCategoryFilter(e.target.value);
                      setToolsPage(1);
                    }}
                    className="field h-9 w-auto text-xs"
                  >
                    <option value="all">All Categories</option>
                    <option value="images">Images</option>
                    <option value="pdf">PDF</option>
                    <option value="documents">Documents</option>
                    <option value="ocr">OCR</option>
                  </select>

                  <input
                    type="search"
                    value={toolFilter}
                    onChange={(e) => {
                      setToolFilter(e.target.value);
                      setToolsPage(1);
                    }}
                    placeholder="Filter tools (e.g., pdf, ocr, avif)..."
                    className="field h-9 w-56 text-xs"
                  />
                </div>
              </div>

              <div className="mt-4 grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
                {pagedTools.map((tool) => (
                  <div
                    key={tool.toolId}
                    className="flex flex-col justify-between rounded-[6px] border border-rule bg-paper-2 p-3 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold text-ink">{tool.title}</p>
                        <p className="mono text-[11px] text-muted">
                          {tool.toolId} · {tool.category}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          handleUpdateToolConfig(tool.toolId, !tool.enabled, tool.maxFileMB)
                        }
                        className={`tag cursor-pointer font-semibold ${
                          tool.enabled ? 'tag-ok' : 'tag-warn'
                        }`}
                      >
                        {tool.enabled ? 'Active' : 'Disabled'}
                      </button>
                    </div>

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-rule pt-2 text-[11px]">
                      <span className="mono text-muted">
                        {tool.totalJobs} jobs ({tool.avgDurationMs}ms)
                      </span>
                      <div className="flex items-center gap-1.5">
                        <select
                          aria-label={`Required plan for ${tool.title}`}
                          value={tool.minPlanId || 'FREE'}
                          onChange={(e) =>
                            handleUpdateToolConfig(
                              tool.toolId,
                              tool.enabled,
                              tool.maxFileMB,
                              e.target.value,
                              tool.unitCost,
                            )
                          }
                          className="field mono h-7 w-24 px-1.5 py-0 text-[10px]"
                          title="Minimum required subscription plan"
                        >
                          <option value="FREE">FREE+</option>
                          <option value="STARTER">STARTER+</option>
                          <option value="PRO">PRO+</option>
                          <option value="BUSINESS">BUSINESS</option>
                        </select>
                        <select
                          aria-label={`Max MB for ${tool.title}`}
                          value={tool.maxFileMB}
                          onChange={(e) =>
                            handleUpdateToolConfig(
                              tool.toolId,
                              tool.enabled,
                              Number(e.target.value),
                              tool.minPlanId,
                              tool.unitCost,
                            )
                          }
                          className="field mono h-7 w-16 px-1.5 py-0 text-[10px]"
                        >
                          {[5, 10, 15, 25, 50, 100, 200].map((mb) => (
                            <option key={mb} value={mb}>
                              {mb}MB
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <PaginationBar
                currentPage={safeToolsPage}
                totalItems={filteredTools.length}
                pageSize={TOOLS_PER_PAGE}
                onPageChange={setToolsPage}
              />
            </section>
          ) : null}

          {/* ============================================================= */}
          {/* VIEW 4: PAGINATED CUSTOMERS & PAGINATED SECURITY AUDIT LOG    */}
          {/* ============================================================= */}
          {activeTab === 'customers' && overview ? (
            <div className="grid gap-5 xl:grid-cols-2">
              {/* Paginated Customers Table */}
              <section className="cut flex flex-col justify-between p-5">
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule pb-3">
                    <h2 className="text-base font-bold text-ink">
                      Registered Accounts ({filteredCustomers.length})
                    </h2>
                    <input
                      type="search"
                      value={customerSearch}
                      onChange={(e) => {
                        setCustomerSearch(e.target.value);
                        setCustomersPage(1);
                      }}
                      placeholder="Search email or name..."
                      className="field h-8 w-48 text-xs"
                    />
                  </div>

                  <div className="mt-3 overflow-x-auto">
                    <table className="w-full min-w-[440px] text-left text-xs">
                      <thead className="border-b border-rule text-muted">
                        <tr>
                          <th className="py-2 pr-2">User</th>
                          <th className="py-2 pr-2">Role</th>
                          <th className="py-2 pr-2">Plan</th>
                          <th className="py-2 text-right">Joined</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-rule">
                        {pagedCustomers.map((u) => (
                          <tr key={u.id}>
                            <td className="py-2.5 pr-2">
                              <p className="font-semibold text-ink">{u.fullName}</p>
                              <p className="mono text-[11px] text-muted">{u.email}</p>
                            </td>
                            <td className="py-2.5 pr-2 uppercase text-ink-2">{u.role}</td>
                            <td className="py-2.5 pr-2">
                              <select
                                aria-label={`Plan for ${u.email}`}
                                value={u.planId}
                                onChange={(e) => handleUpdateCustomerPlan(u.id, e.target.value)}
                                className="field h-8 w-auto px-2 text-xs font-medium"
                              >
                                <option value="FREE">FREE (10/day)</option>
                                <option value="STARTER">STARTER (50/day)</option>
                                <option value="PRO">PRO (200/day)</option>
                                <option value="BUSINESS">BUSINESS (1000/day)</option>
                              </select>
                            </td>
                            <td className="py-2.5 text-right">
                              <button
                                type="button"
                                onClick={() => handleToggleUserStatus(u.id, u.status)}
                                className={`tag cursor-pointer font-semibold uppercase ${
                                  u.status === 'active' ? 'tag-ok' : 'tag-error'
                                }`}
                                title="Click to suspend or reactivate account"
                              >
                                {u.status}
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <PaginationBar
                  currentPage={safeCustomersPage}
                  totalItems={filteredCustomers.length}
                  pageSize={CUSTOMERS_PER_PAGE}
                  onPageChange={setCustomersPage}
                />
              </section>

              {/* Paginated Security Audit Log */}
              <section className="cut flex flex-col justify-between p-5">
                <div>
                  <div className="border-b border-rule pb-3">
                    <h2 className="text-base font-bold text-ink">
                      Immutable Security Audit Trail ({allAudits.length})
                    </h2>
                  </div>

                  <ul className="mt-3 divide-y divide-rule text-xs">
                    {pagedAudits.map((ev) => (
                      <li key={ev.id} className="flex items-center justify-between gap-2 py-2.5">
                        <div>
                          <span className="mono font-semibold text-ink">{ev.eventType}</span>
                          <p className="mono text-[11px] text-muted">
                            Actor: {ev.actorType} ({ev.actorId.slice(0, 14)})
                            {ev.resourceId ? ` · Target: ${ev.resourceId.slice(0, 14)}` : ''}
                          </p>
                        </div>
                        <span className="mono shrink-0 text-[11px] text-muted">
                          {ev.createdAt.slice(0, 19).replace('T', ' ')} UTC
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>

                <PaginationBar
                  currentPage={safeAuditsPage}
                  totalItems={allAudits.length}
                  pageSize={AUDITS_PER_PAGE}
                  onPageChange={setAuditsPage}
                />
              </section>
            </div>
          ) : null}

          {/* ============================================================= */}
          {/* VIEW 5: SUPPORT TICKETS QUEUE                                 */}
          {/* ============================================================= */}
          {activeTab === 'tickets' && overview ? (
            <section className="cut p-5">
              <h2 className="text-base font-bold text-ink">
                Support Tickets ({overview.tickets.length})
              </h2>
              {overview.tickets.length === 0 ? (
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
                      {overview.tickets.map((t) => (
                        <tr key={t.ticketId}>
                          <td className="mono py-2.5 pr-3 text-ink-2">{t.ticketId.slice(0, 8)}</td>
                          <td className="py-2.5 pr-3 font-medium text-ink">{t.topic}</td>
                          <td className="py-2.5 pr-3 text-ink-2">{t.email || 'Guest'}</td>
                          <td className="max-w-md py-2.5 pr-3 text-ink-2">{t.message}</td>
                          <td className="py-2.5 text-right">
                            <select
                              aria-label={`Status for ticket ${t.ticketId}`}
                              value={t.status}
                              onChange={(e) =>
                                handleUpdateTicketStatus(t.ticketId, e.target.value)
                              }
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
          ) : null}
        </div>
      </div>
  );
}