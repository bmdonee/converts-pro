'use client';

import React, {useCallback, useEffect, useState} from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  CreditCard,
  FileText,
  Printer,
  Receipt,
  RefreshCw,
  RotateCcw,
  X,
} from 'lucide-react';
import {useAppContext} from '@/components/providers/AppContext';
import {Breadcrumbs} from '@/components/shell/Breadcrumbs';
import {PageContainer} from '@/components/shell/PageContainer';
import {formatBytes} from '@/lib/tool-validation';

interface InvoiceItem {
  id: string;
  invoiceNumber: string;
  planId: string;
  billingPeriod: string;
  amountUsd: string;
  currency: string;
  status: string;
  periodStart: string;
  periodEnd: string;
  createdAt: string;
}

interface BillingOverview {
  planId: 'FREE' | 'STARTER' | 'PRO' | 'BUSINESS';
  dailyJobsLimit: number;
  jobsUsed: number;
  unitsUsed: number;
  dailyUnitsLimit: number;
  unitsRemaining: number;
  maxFileBytes: number;
  concurrencyLimit: number;
  resetAt: string;
  plans: Array<{
    planId: 'FREE' | 'STARTER' | 'PRO' | 'BUSINESS';
    name: string;
    monthlyPriceUsd: number;
    annualPriceUsd: number;
    dailyJobsLimit: number;
    dailyUnitsLimit: number;
    maxFileMB: number;
    concurrencyLimit: number;
  }>;
  subscription: {
    id: string;
    planId: string;
    status: 'active' | 'past_due' | 'cancelled';
    billingPeriod: 'monthly' | 'annual';
    cancelAtPeriodEnd: boolean;
    lastPaymentError: string | null;
    renewsAt: string | null;
  } | null;
  invoices: InvoiceItem[];
  ledger: Array<{
    id: string;
    jobId: string;
    unitsReserved: number;
    bytesReserved: number;
    status: 'reserved' | 'settled' | 'refunded';
    createdAt: string;
  }>;
}

export default function CustomerBillingPage() {
  const {api, me, refreshMe, refreshUsage, addToast} = useAppContext();
  const [data, setData] = useState<BillingOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [billingPeriod, setBillingPeriod] = useState<'monthly' | 'annual'>('monthly');
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [selectedReceipt, setSelectedReceipt] = useState<InvoiceItem | null>(null);

  const loadBilling = useCallback(async () => {
    setLoading(true);
    try {
      if (api.mode === 'live') {
        const res = await fetch('/api/v1/billing/overview', {credentials: 'include'});
        if (res.ok) {
          const json = await res.json();
          setData(json.data);
          if (json.data?.subscription?.billingPeriod) {
            setBillingPeriod(json.data.subscription.billingPeriod);
          }
        }
      }
    } finally {
      setLoading(false);
    }
  }, [api.mode]);

  useEffect(() => {
    loadBilling();
  }, [loadBilling]);

  const handlePlanChange = async (targetPlanId: 'FREE' | 'STARTER' | 'PRO' | 'BUSINESS') => {
    setBusyAction(targetPlanId);
    try {
      const res = await fetch('/api/v1/billing/subscribe', {
        method: 'POST',
        credentials: 'include',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({planId: targetPlanId, billingPeriod}),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error?.message || 'Plan change failed.');
      await Promise.all([loadBilling(), refreshMe(), refreshUsage()]);
      addToast({
        title: `Plan updated to ${targetPlanId} (${billingPeriod})`,
        description: json.data.invoiceNumber ? `Receipt ${json.data.invoiceNumber} generated.` : undefined,
        tone: 'success',
      });
    } catch (err) {
      addToast({
        title: 'Could not change plan',
        description: err instanceof Error ? err.message : 'Sign in required.',
        tone: 'error',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleCancelSubscription = async (immediate: boolean) => {
    setBusyAction('cancel');
    try {
      const res = await fetch('/api/v1/billing/cancel', {
        method: 'POST',
        credentials: 'include',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({immediate}),
      });
      if (res.ok) {
        await Promise.all([loadBilling(), refreshMe(), refreshUsage()]);
        addToast({
          title: immediate
            ? 'Subscription cancelled immediately'
            : 'Subscription scheduled to cancel at period end',
          tone: 'info',
        });
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleReactivateSubscription = async () => {
    setBusyAction('reactivate');
    try {
      const res = await fetch('/api/v1/billing/reactivate', {
        method: 'POST',
        credentials: 'include',
      });
      if (res.ok) {
        await Promise.all([loadBilling(), refreshMe(), refreshUsage()]);
        addToast({title: 'Subscription reactivated!', tone: 'success'});
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleSimulateRenewal = async (outcome: 'paid' | 'payment_failed') => {
    setBusyAction(outcome);
    try {
      const res = await fetch('/api/v1/billing/simulate-renewal', {
        method: 'POST',
        credentials: 'include',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({outcome}),
      });
      const json = await res.json();
      if (res.ok) {
        await Promise.all([loadBilling(), refreshMe(), refreshUsage()]);
        addToast({
          title:
            outcome === 'paid'
              ? `Renewal succeeded (${json.data.invoiceNumber})`
              : 'Payment failure recorded (Status: Past Due)',
          tone: outcome === 'paid' ? 'success' : 'error',
        });
      }
    } finally {
      setBusyAction(null);
    }
  };

  const unitsPct = data
    ? Math.min(100, Math.round((data.unitsUsed / Math.max(1, data.dailyUnitsLimit)) * 100))
    : 0;
  const jobsPct = data
    ? Math.min(100, Math.round((data.jobsUsed / Math.max(1, data.dailyJobsLimit)) * 100))
    : 0;

  return (
    <PageContainer className="py-6 sm:py-8">
      <Breadcrumbs
        items={[
          {name: 'Home', href: '/'},
          {name: 'Workspace', href: '/app'},
          {name: 'Subscription, Billing & Usage Ledger', href: '/app/billing'},
        ]}
      />

      <div className="mt-3 flex flex-wrap items-end justify-between gap-3 border-b border-rule pb-5">
        <div>
          <h1 className="text-[length:var(--text-display-s)] text-ink">
            Subscription, Billing &amp; Usage-Unit Balance
          </h1>
          <p className="mt-1.5 text-sm text-ink-2">
            Manage your monthly or annual subscription, upgrade/downgrade tiers, download invoice receipts, and audit your usage-unit ledger.
          </p>
        </div>
        <Link href="/app" className="key key-sm key-ghost">
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Back to workspace</span>
        </Link>
      </div>

      {/* Payment Failure / Past-Due Alert Banner */}
      {data?.subscription?.status === 'past_due' ? (
        <div role="alert" className="panel-error mt-5 flex flex-wrap items-center justify-between gap-4 p-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-error" aria-hidden="true" />
            <div>
              <h2 className="text-sm font-bold text-ink">Payment Renewal Failed — Subscription Past Due</h2>
              <p className="mt-0.5 text-xs text-ink-2">
                {data.subscription.lastPaymentError || 'Your latest renewal payment could not be processed.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busyAction === 'paid'}
            onClick={() => handleSimulateRenewal('paid')}
            className="key key-sm key-primary"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Retry Payment &amp; Restore Active Status</span>
          </button>
        </div>
      ) : null}

      {/* Usage-Unit Balance & Daily Task Meters */}
      <div className="mt-6 grid gap-4 md:grid-cols-2">
        <div className="cut p-5">
          <div className="flex items-center justify-between text-sm">
            <span className="font-bold text-ink">Daily Usage-Unit Balance</span>
            <span className="mono font-bold text-accent-deep">
              {data ? `${data.unitsRemaining} / ${data.dailyUnitsLimit} units left` : '—'}
            </span>
          </div>
          <div className="progress-track mt-3">
            <div className="progress-fill" style={{width: `${unitsPct}%`}} />
          </div>
          <p className="mt-2 text-xs text-muted">
            {data
              ? `${data.unitsUsed} units consumed today · Standard image/PDF = 1 unit, OCR/Office = 2 units.`
              : 'Loading usage-unit balance…'}
          </p>
        </div>

        <div className="cut p-5">
          <div className="flex items-center justify-between text-sm">
            <span className="font-bold text-ink">Daily Tasks &amp; Concurrency</span>
            <span className="mono font-bold text-ink">
              {data ? `${data.jobsUsed} / ${data.dailyJobsLimit} tasks` : '—'}
            </span>
          </div>
          <div className="progress-track mt-3">
            <div className="h-full rounded-[999px] bg-accent-2" style={{width: `${jobsPct}%`}} />
          </div>
          <p className="mt-2 text-xs text-muted">
            {data
              ? `Max file size: ${formatBytes(data.maxFileBytes)} · Parallel concurrency: ${data.concurrencyLimit}x`
              : 'Loading plan entitlements…'}
          </p>
        </div>
      </div>

      {/* Active Subscription & Plan Switcher (Upgrade / Downgrade / Cancel) */}
      <section className="cut mt-6 p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-rule pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-[6px] border border-rule-2 bg-paper-2 text-accent-deep">
              <CreditCard className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-bold text-ink">
                  Active Plan: {data?.planId || me?.planId || 'FREE'}
                </h2>
                {data?.subscription ? (
                  <span
                    className={`tag font-semibold uppercase ${
                      data.subscription.status === 'active'
                        ? 'tag-ok'
                        : data.subscription.status === 'past_due'
                          ? 'tag-error'
                          : 'tag-warn'
                    }`}
                  >
                    {data.subscription.status} ({data.subscription.billingPeriod})
                  </span>
                ) : (
                  <span className="tag tag-ok font-semibold">FREE TIER</span>
                )}
              </div>
              <p className="mt-0.5 text-xs text-muted">
                {data?.subscription?.renewsAt
                  ? data.subscription.cancelAtPeriodEnd
                    ? `Scheduled to cancel on ${data.subscription.renewsAt.slice(0, 10)}`
                    : `Renews automatically on ${data.subscription.renewsAt.slice(0, 10)}`
                  : 'Upgrade or downgrade your plan anytime below.'}
              </p>
            </div>
          </div>

          {/* Monthly / Annual Interval Selector */}
          <div className="option-tray">
            <button
              type="button"
              aria-pressed={billingPeriod === 'monthly'}
              onClick={() => setBillingPeriod('monthly')}
              className="option-key text-xs"
            >
              Monthly
            </button>
            <button
              type="button"
              aria-pressed={billingPeriod === 'annual'}
              onClick={() => setBillingPeriod('annual')}
              className="option-key text-xs"
            >
              Annual (Save ~17%)
            </button>
          </div>
        </div>

        {/* Upgrade / Downgrade Plan Cards */}
        {data?.plans ? (
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {data.plans.map((p) => {
              const isCurrent = data.planId === p.planId;
              const price = billingPeriod === 'annual' ? p.annualPriceUsd : p.monthlyPriceUsd;
              return (
                <div
                  key={p.planId}
                  className={`flex flex-col justify-between rounded-[6px] border p-4 text-xs ${
                    isCurrent ? 'border-accent-edge bg-accent-wash' : 'border-rule bg-paper-2'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-ink">{p.name}</span>
                      <span className="mono font-bold text-ink">
                        ${price === 0 ? '0' : price.toFixed(2)}
                        <span className="font-normal text-muted">
                          {p.planId === 'FREE' ? '' : billingPeriod === 'annual' ? '/yr' : '/mo'}
                        </span>
                      </span>
                    </div>
                    <p className="mono mt-2 text-[11px] text-ink-2">
                      {p.dailyJobsLimit} tasks ({p.dailyUnitsLimit} units/day) · {p.maxFileMB}MB max · {p.concurrencyLimit}x concurrency
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={isCurrent || busyAction === p.planId || !me?.authenticated}
                    onClick={() => handlePlanChange(p.planId)}
                    className={`key key-sm mt-3 w-full justify-center ${
                      isCurrent ? 'key-quiet' : 'key-primary'
                    }`}
                  >
                    {isCurrent
                      ? 'Active Plan'
                      : busyAction === p.planId
                        ? 'Updating…'
                        : p.planId === 'FREE'
                          ? 'Downgrade to Free'
                          : `Switch to ${p.name}`}
                  </button>
                </div>
              );
            })}
          </div>
        ) : null}

        {/* Subscription Lifecycle Controls (Cancel, Reactivate & Renewal Testing) */}
        {data?.subscription && data.planId !== 'FREE' ? (
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-rule pt-4 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              {data.subscription.cancelAtPeriodEnd ? (
                <button
                  type="button"
                  disabled={busyAction === 'reactivate'}
                  onClick={handleReactivateSubscription}
                  className="key key-sm key-primary"
                >
                  <span>Reactivate Subscription</span>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={busyAction === 'cancel'}
                    onClick={() => handleCancelSubscription(false)}
                    className="key key-sm key-quiet"
                  >
                    Cancel at Period End
                  </button>
                  <button
                    type="button"
                    disabled={busyAction === 'cancel'}
                    onClick={() => handleCancelSubscription(true)}
                    className="key key-sm key-danger"
                  >
                    Cancel Immediately
                  </button>
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="label">Billing Renewal Controls:</span>
              <button
                type="button"
                disabled={busyAction === 'paid'}
                onClick={() => handleSimulateRenewal('paid')}
                className="key key-sm key-quiet"
              >
                Process Renewal Receipt
              </button>
              <button
                type="button"
                disabled={busyAction === 'payment_failed'}
                onClick={() => handleSimulateRenewal('payment_failed')}
                className="key key-sm key-quiet text-error"
              >
                Test Payment Failure
              </button>
            </div>
          </div>
        ) : null}
      </section>

      {/* Invoice & Receipt History */}
      <section className="cut mt-6 p-5 sm:p-6">
        <div className="flex items-center gap-2">
          <FileText className="h-4 w-4 text-accent-deep" aria-hidden="true" />
          <h2 className="text-base font-bold text-ink">Invoices &amp; Payment Receipts</h2>
        </div>

        {!data || data.invoices.length === 0 ? (
          <p className="mt-3 text-xs text-muted">No billing invoices issued yet.</p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[580px] text-left text-xs">
              <thead className="border-b border-rule text-muted">
                <tr>
                  <th className="py-2 pr-3">Invoice #</th>
                  <th className="py-2 pr-3">Plan &amp; Interval</th>
                  <th className="py-2 pr-3">Amount</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3">Date</th>
                  <th className="py-2 text-right">Receipt</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-rule">
                {data.invoices.map((inv) => (
                  <tr key={inv.id}>
                    <td className="mono py-2.5 pr-3 font-semibold text-ink">{inv.invoiceNumber}</td>
                    <td className="py-2.5 pr-3 text-ink-2">
                      {inv.planId} ({inv.billingPeriod})
                    </td>
                    <td className="mono py-2.5 pr-3 font-semibold text-ink">
                      ${inv.amountUsd} {inv.currency}
                    </td>
                    <td className="py-2.5 pr-3">
                      <span
                        className={`tag font-semibold uppercase ${
                          inv.status === 'paid' ? 'tag-ok' : 'tag-error'
                        }`}
                      >
                        {inv.status}
                      </span>
                    </td>
                    <td className="mono py-2.5 pr-3 text-muted">{inv.createdAt.slice(0, 10)}</td>
                    <td className="py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => setSelectedReceipt(inv)}
                        className="key key-sm key-quiet"
                      >
                        View Receipt
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Atomic Usage-Unit Settlement & Refund Ledger */}
      <section className="cut mt-6 p-5 sm:p-6">
        <div className="flex items-center gap-2">
          <Receipt className="h-4 w-4 text-accent-deep" aria-hidden="true" />
          <h2 className="text-base font-bold text-ink">Atomic Usage-Unit Settlement &amp; Refund Ledger</h2>
        </div>
        <p className="mt-1 text-xs text-muted">
          Units are reserved before execution, settled on verified completion, and automatically refunded on failure.
        </p>

        {loading ? (
          <p className="mt-4 text-xs text-muted">Loading usage ledger…</p>
        ) : !data || data.ledger.length === 0 ? (
          <p className="mt-4 text-xs text-muted">No usage ledger entries recorded in this period yet.</p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[540px] text-left text-xs">
              <thead className="border-b border-rule text-muted">
                <tr>
                  <th className="py-2 pr-3">Job ID</th>
                  <th className="py-2 pr-3">Units</th>
                  <th className="py-2 pr-3">Volume Processed</th>
                  <th className="py-2 pr-3">Ledger Status</th>
                  <th className="py-2 text-right">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-rule">
                {data.ledger.map((row) => (
                  <tr key={row.id}>
                    <td className="mono py-2.5 pr-3 text-ink-2">{row.jobId}</td>
                    <td className="mono py-2.5 pr-3 font-semibold text-ink">
                      {row.unitsReserved} {row.unitsReserved === 1 ? 'unit' : 'units'}
                    </td>
                    <td className="mono py-2.5 pr-3 text-ink">{formatBytes(row.bytesReserved)}</td>
                    <td className="py-2.5 pr-3">
                      {row.status === 'settled' ? (
                        <span className="tag tag-ok inline-flex items-center gap-1 font-semibold">
                          <CheckCircle2 className="h-3 w-3" />
                          <span>Settled (−{row.unitsReserved}u)</span>
                        </span>
                      ) : row.status === 'refunded' ? (
                        <span className="tag tag-warn inline-flex items-center gap-1 font-semibold">
                          <RotateCcw className="h-3 w-3" />
                          <span>Refunded (0u charged)</span>
                        </span>
                      ) : (
                        <span className="tag">Reserved ({row.unitsReserved}u)</span>
                      )}
                    </td>
                    <td className="mono py-2.5 text-right text-muted">
                      {row.createdAt.slice(0, 19).replace('T', ' ')} UTC
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Printable Invoice Receipt Modal */}
      {selectedReceipt ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/45 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Invoice receipt"
        >
          <div className="cut w-full max-w-md p-6 shadow-card">
            <div className="flex items-center justify-between border-b border-rule pb-3">
              <div>
                <p className="label">Official Payment Receipt</p>
                <h3 className="mono text-base font-bold text-ink">{selectedReceipt.invoiceNumber}</h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedReceipt(null)}
                className="key key-ghost key-icon-sm"
                aria-label="Close receipt"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <dl className="mt-4 space-y-2.5 text-xs">
              <div className="flex justify-between">
                <dt className="text-muted">Account Email:</dt>
                <dd className="mono font-medium text-ink">{me?.email || 'Registered User'}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted">Subscription Tier:</dt>
                <dd className="font-semibold text-ink">
                  {selectedReceipt.planId} ({selectedReceipt.billingPeriod})
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted">Billing Period:</dt>
                <dd className="mono text-ink-2">
                  {selectedReceipt.periodStart.slice(0, 10)} → {selectedReceipt.periodEnd.slice(0, 10)}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted">Payment Status:</dt>
                <dd className="uppercase font-semibold text-success">{selectedReceipt.status}</dd>
              </div>
              <div className="flex justify-between border-t border-rule pt-2.5 text-sm">
                <dt className="font-bold text-ink">Total Amount:</dt>
                <dd className="mono font-bold text-ink">
                  ${selectedReceipt.amountUsd} {selectedReceipt.currency}
                </dd>
              </div>
            </dl>

            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="key key-sm key-quiet"
              >
                <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Print / Save PDF</span>
              </button>
              <button
                type="button"
                onClick={() => setSelectedReceipt(null)}
                className="key key-sm key-primary"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </PageContainer>
  );
}