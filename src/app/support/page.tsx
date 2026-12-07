'use client';

import React, {useEffect, useState} from 'react';
import {CheckCircle2, Clock} from 'lucide-react';
import {BRAND_CONFIG} from '@/config/brand';
import {useAppContext} from '@/components/providers/AppContext';
import {Breadcrumbs} from '@/components/shell/Breadcrumbs';
import {PageContainer} from '@/components/shell/PageContainer';

interface TicketItem {
  ticketId: string;
  topic: string;
  jobId?: string | null;
  message: string;
  status: string;
  createdAt: string;
}

export default function SupportPage() {
  const {api, me, addToast} = useAppContext();
  const [topic, setTopic] = useState('conversion-issue');
  const [jobId, setJobId] = useState('');
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [createdTicket, setCreatedTicket] = useState<{ticketId: string; status: string} | null>(null);
  const [recentTickets, setRecentTickets] = useState<TicketItem[]>([]);

  useEffect(() => {
    if (me?.email && !email) {
      setEmail(me.email);
    }
  }, [me?.email, email]);

  useEffect(() => {
    if (api.mode !== 'live') return;
    fetch('/api/v1/support/tickets', {credentials: 'include'})
      .then((r) => (r.ok ? r.json() : null))
      .then((env) => {
        if (env?.data) setRecentTickets(env.data);
      })
      .catch(() => {});
  }, [api.mode, createdTicket]);

  const breadcrumbs = [
    {name: 'Home', href: '/'},
    {name: 'Support', href: '/support'},
  ];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (message.trim().length < 10) {
      setError('Please describe the issue in at least 10 characters.');
      return;
    }
    setError(null);
    setSubmitting(true);

    try {
      if (api.mode === 'live') {
        const res = await fetch('/api/v1/support/tickets', {
          method: 'POST',
          credentials: 'include',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({
            topic,
            jobId: jobId.trim() || undefined,
            email: email.trim() || undefined,
            message: message.trim(),
          }),
        });
        const json = await res.json();
        if (!res.ok) {
          throw new Error(json?.error?.message || 'Could not submit support ticket.');
        }
        setCreatedTicket({ticketId: json.data.ticketId, status: json.data.status});
        addToast({title: 'Support ticket submitted', tone: 'success'});
      } else {
        setCreatedTicket({ticketId: `tkt_demo_${Date.now().toString(36)}`, status: 'open'});
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit report.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <PageContainer className="py-6 sm:py-8">
      <Breadcrumbs items={breadcrumbs} />

      <div className="mt-3 max-w-2xl space-y-5">
        <header className="border-b border-rule pb-5">
          <h1 className="text-[length:var(--text-display-s)] text-ink">Support and issue reporting</h1>
          <p className="mt-2 text-sm leading-relaxed text-ink-2">{BRAND_CONFIG.supportPlaceholder}</p>
        </header>

        {createdTicket ? (
          <div className="panel-ok p-5">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="mt-0.5 h-5 w-5 text-success" aria-hidden="true" />
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-semibold text-ink">Support request recorded</h2>
                  <span className="tag">ID: {createdTicket.ticketId}</span>
                  <span className="tag tag-ok capitalize">{createdTicket.status}</span>
                </div>
                <p className="mt-1.5 text-sm text-ink-2">
                  Your report has been logged for review. Do not upload or email confidential source files when referencing this ticket.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setCreatedTicket(null);
                    setMessage('');
                    setJobId('');
                  }}
                  className="key key-sm key-quiet mt-4"
                >
                  Submit another issue
                </button>
              </div>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="cut space-y-4 p-5">
            {error ? (
              <div role="alert" className="panel-error px-3 py-2 text-xs text-error">
                {error}
              </div>
            ) : null}

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="support-topic" className="label mb-1 block">
                  Issue category
                </label>
                <select
                  id="support-topic"
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  className="field"
                >
                  <option value="conversion-issue">Conversion or OCR error</option>
                  <option value="upload-blocked">Upload / CORS / network issue</option>
                  <option value="retention-deletion">File deletion or privacy question</option>
                  <option value="billing-plans">Plan limits or account question</option>
                  <option value="feedback">Tool request or general feedback</option>
                </select>
              </div>

              <div>
                <label htmlFor="support-email" className="label mb-1 block">
                  Contact email (optional)
                </label>
                <input
                  id="support-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="field"
                />
              </div>
            </div>

            <div>
              <label htmlFor="support-job-id" className="label mb-1 block">
                Job ID (optional)
              </label>
              <input
                id="support-job-id"
                type="text"
                value={jobId}
                onChange={(e) => setJobId(e.target.value)}
                placeholder="e.g., job_..."
                className="field mono"
              />
            </div>

            <div>
              <label htmlFor="support-message" className="label mb-1 block">
                Describe what happened (minimum 10 characters)
              </label>
              <textarea
                id="support-message"
                required
                minLength={10}
                rows={4}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Include the tool used, error code (if shown), and browser type. Do not paste sensitive file contents."
                className="field"
              />
            </div>

            <button type="submit" disabled={submitting} className="key key-primary">
              {submitting ? 'Submitting...' : 'Submit support ticket'}
            </button>
          </form>
        )}

        {recentTickets.length > 0 ? (
          <section className="cut p-5">
            <h2 className="text-base font-semibold text-ink">Your recent support requests</h2>
            <ul className="mt-4 divide-y divide-rule text-xs">
              {recentTickets.map((t) => (
                <li key={t.ticketId} className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <div>
                    <span className="mono font-semibold text-ink">{t.ticketId.slice(0, 8)}</span>
                    <span className="mx-2 text-muted" aria-hidden="true">/</span>
                    <span className="font-medium text-ink">{t.topic}</span>
                    <p className="mt-0.5 line-clamp-1 text-ink-2">{t.message}</p>
                  </div>
                  <span className="tag capitalize">
                    <Clock className="h-3 w-3" aria-hidden="true" />
                    <span>{t.status}</span>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
    </PageContainer>
  );
}
