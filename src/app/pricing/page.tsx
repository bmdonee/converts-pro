'use client';

import React, {useEffect, useState} from 'react';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {ArrowRight, Check, CreditCard, Sparkles} from 'lucide-react';
import {BRAND_CONFIG} from '@/config/brand';
import {PLANS_CATALOG} from '@/config/plans';
import {useAppContext} from '@/components/providers/AppContext';
import {JsonLdSchema} from '@/components/seo/JsonLdSchema';
import {Breadcrumbs} from '@/components/shell/Breadcrumbs';
import {PageContainer} from '@/components/shell/PageContainer';

interface LivePlanItem {
  planId: 'FREE' | 'STARTER' | 'PRO' | 'BUSINESS';
  name: string;
  badge: string | null;
  tagline: string;
  monthlyPriceUsd: number;
  annualPriceUsd: number;
  dailyJobsLimit: number;
  dailyUnitsLimit: number;
  maxFileMB: number;
  maxPdfPages: number;
  ocrMaxPages: number;
  concurrencyLimit: number;
  checkoutEnabled: boolean;
}

export default function PricingPage() {
  const router = useRouter();
  const {api, me, refreshMe, refreshUsage, addToast} = useAppContext();
  const [interval, setInterval] = useState<'monthly' | 'annual'>('monthly');
  const [livePlans, setLivePlans] = useState<LivePlanItem[] | null>(null);
  const [subscribingPlan, setSubscribingPlan] = useState<string | null>(null);

  useEffect(() => {
    if (api.mode !== 'live') return;
    fetch('/api/v1/plans')
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (json?.data) setLivePlans(json.data);
      })
      .catch(() => {});
  }, [api.mode]);

  const handleSelectPlan = async (planId: 'FREE' | 'STARTER' | 'PRO' | 'BUSINESS') => {
    if (!me?.authenticated) {
      addToast({
        title: 'Sign in required for subscription checkout',
        description: 'Create or sign in to your account to activate this plan.',
        tone: 'info',
      });
      router.push('/login');
      return;
    }

    setSubscribingPlan(planId);
    try {
      const res = await fetch('/api/v1/billing/subscribe', {
        method: 'POST',
        credentials: 'include',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          planId,
          billingPeriod: interval,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json?.error?.message || 'Could not update subscription plan.');
      }

      await Promise.all([refreshMe(), refreshUsage()]);
      addToast({
        title: `Switched to ${planId} (${interval})`,
        description: json.data.invoiceNumber
          ? `Receipt ${json.data.invoiceNumber} issued.`
          : 'Plan entitlements updated immediately.',
        tone: 'success',
      });
      router.push('/app/billing');
    } catch (err) {
      addToast({
        title: 'Subscription update failed',
        description: err instanceof Error ? err.message : 'Please try again.',
        tone: 'error',
      });
    } finally {
      setSubscribingPlan(null);
    }
  };

  const breadcrumbs = [
    {name: 'Home', href: '/'},
    {name: 'Pricing & Plans', href: '/pricing'},
  ];

  const activeUserPlan = me?.planId || 'FREE';

  const displayPlans = PLANS_CATALOG.map((staticPlan) => {
    const live = livePlans?.find((lp) => lp.planId === staticPlan.planId);
    return {
      planId: staticPlan.planId,
      name: live?.name || staticPlan.name,
      badge: live?.badge ?? staticPlan.badge,
      tagline: live?.tagline || staticPlan.tagline,
      monthlyPriceUsd: live?.monthlyPriceUsd ?? staticPlan.monthlyPriceUsd,
      annualPriceUsd: live?.annualPriceUsd ?? staticPlan.annualPriceUsd,
      dailyJobs: live
        ? `${live.dailyJobsLimit} tasks / ${live.dailyUnitsLimit} usage units per day`
        : staticPlan.dailyJobs,
      maxFileSize: live ? `${live.maxFileMB} MB per file` : staticPlan.maxFileSize,
      maxPdfPages: live
        ? `${live.ocrMaxPages} pages OCR/render · ${live.maxPdfPages} pages merge/split`
        : staticPlan.maxPdfPages,
      concurrency: live ? `${live.concurrencyLimit} concurrent tasks` : staticPlan.concurrency,
      features: staticPlan.features,
      checkoutEnabled: live?.checkoutEnabled ?? true,
    };
  });

  return (
    <>
      <JsonLdSchema
        pageTitle={`Pricing and Plans | ${BRAND_CONFIG.name}`}
        pageDescription="Centralized plan entitlements, usage-unit allowances, and monthly/annual subscription options."
        pagePath="/pricing"
        breadcrumbs={breadcrumbs}
        includeSoftwareApplication={false}
      />

      <PageContainer className="py-6 sm:py-8">
        <Breadcrumbs items={breadcrumbs} />

        <div className="mt-3 flex flex-col gap-4 border-b border-rule pb-6 sm:flex-row sm:items-end sm:justify-between">
          <header className="max-w-2xl">
            <h1 className="text-[length:var(--text-display-s)] text-ink">
              Plans, Usage Units &amp; Centralized Entitlements
            </h1>
            <p className="mt-2.5 text-base leading-relaxed text-ink-2">
              Start free with zero signup, or upgrade to Starter, Pro, or Business for higher daily usage-unit balances, larger file caps, and parallel worker concurrency.
            </p>
          </header>

          <div role="tablist" aria-label="Billing interval" className="option-tray self-start">
            <button
              type="button"
              role="tab"
              aria-selected={interval === 'monthly'}
              onClick={() => setInterval('monthly')}
              className="option-key"
            >
              Monthly Billing
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={interval === 'annual'}
              onClick={() => setInterval('annual')}
              className="option-key"
            >
              Annual (Save ~17%)
            </button>
          </div>
        </div>

        <div className="mt-6 grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {displayPlans.map((plan) => {
            const isCurrent = me?.authenticated && activeUserPlan === plan.planId;
            const isFree = plan.planId === 'FREE';
            const price = interval === 'annual' ? plan.annualPriceUsd : plan.monthlyPriceUsd;
            const periodLabel = isFree ? 'forever' : interval === 'annual' ? '/ year' : '/ month';

            return (
              <div
                key={plan.planId}
                className={`flex flex-col justify-between rounded-[8px] border p-5 ${
                  isCurrent
                    ? 'border-accent-edge bg-accent-wash'
                    : plan.planId === 'PRO'
                      ? 'border-rule-2 bg-paper shadow-2xs'
                      : 'border-rule bg-paper'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-lg font-bold text-ink">{plan.name}</h2>
                    {isCurrent ? (
                      <span className="tag tag-ok font-semibold">Current Plan</span>
                    ) : plan.badge ? (
                      <span className="tag">{plan.badge}</span>
                    ) : null}
                  </div>

                  <p className="mt-2 text-xs leading-relaxed text-ink-2">{plan.tagline}</p>

                  <div className="mt-5 flex items-baseline gap-1 border-b border-rule pb-4">
                    <span className="mono text-3xl font-bold text-ink">
                      ${price === 0 ? '0' : price.toFixed(2)}
                    </span>
                    <span className="text-xs text-muted">{periodLabel}</span>
                  </div>

                  <dl className="mt-4 space-y-2 text-xs">
                    <div>
                      <dt className="label">Daily allowance &amp; units</dt>
                      <dd className="mono font-semibold text-ink">{plan.dailyJobs}</dd>
                    </div>
                    <div>
                      <dt className="label">Max file size</dt>
                      <dd className="mono font-semibold text-ink">{plan.maxFileSize}</dd>
                    </div>
                    <div>
                      <dt className="label">Page &amp; batch caps</dt>
                      <dd className="mono text-ink-2">{plan.maxPdfPages}</dd>
                    </div>
                    <div>
                      <dt className="label">Worker concurrency</dt>
                      <dd className="mono text-ink-2">{plan.concurrency}</dd>
                    </div>
                  </dl>

                  <ul className="mt-4 space-y-2 border-t border-rule pt-4 text-xs text-ink-2">
                    {plan.features.map((feat) => (
                      <li key={feat} className="flex items-start gap-2">
                        <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" aria-hidden="true" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-6 pt-2">
                  {isCurrent ? (
                    <Link href="/app/billing" className="key key-quiet w-full justify-center">
                      <span>Manage active plan</span>
                    </Link>
                  ) : isFree && !me?.authenticated ? (
                    <Link href="/tools" className="key key-primary w-full justify-center">
                      <span>Start converting free</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  ) : (
                    <button
                      type="button"
                      disabled={subscribingPlan === plan.planId || !plan.checkoutEnabled}
                      onClick={() => handleSelectPlan(plan.planId)}
                      className="key key-primary w-full justify-center"
                    >
                      <CreditCard className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        {subscribingPlan === plan.planId
                          ? 'Activating…'
                          : isFree
                            ? 'Downgrade to Free'
                            : `Subscribe to ${plan.name}`}
                      </span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <div className="cut mt-8 flex flex-wrap items-center justify-between gap-4 p-5">
          <div className="flex items-center gap-2.5 text-xs text-ink-2">
            <Sparkles className="h-4 w-4 shrink-0 text-accent-deep" aria-hidden="true" />
            <span>
              <strong>Fair Usage-Unit Protection:</strong> Standard image/PDF tools use 1 unit; OCR &amp; Office document tools use 2 units. Failed jobs are automatically refunded 100%.
            </span>
          </div>
          <Link href="/app/billing" className="key key-sm key-quiet">
            View Usage-Unit Balance &amp; Invoices →
          </Link>
        </div>
      </PageContainer>
    </>
  );
}