'use client';

import React, {useState} from 'react';
import Link from 'next/link';
import {ArrowRight, ChevronDown} from 'lucide-react';
import {getToolById, isToolEnabled, type ToolConfig} from '@/config/tools';
import {type FaqEntry} from '@/components/seo/JsonLdSchema';
import {formatBytes} from '@/lib/tool-validation';

export function HowToSteps({tool}: {tool: ToolConfig}) {
  return (
    <section aria-labelledby="how-to-heading" className="py-8">
      <h2 id="how-to-heading" className="text-[length:var(--text-section)] text-ink">
        How to use {tool.title}
      </h2>
      <div className="mt-5 grid gap-3 md:grid-cols-3">
        {tool.howToSteps.map((step, idx) => (
          <div key={step.title} className="cut p-5">
            <span className="mono text-xs font-semibold text-accent-deep">0{idx + 1}.</span>
            <h3 className="mt-2 text-base font-semibold text-ink">{step.title}</h3>
            <p className="mt-1.5 text-sm leading-relaxed text-ink-2">{step.description}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

export function SupportedFormatsTable({tool}: {tool: ToolConfig}) {
  return (
    <section aria-labelledby="formats-heading" className="py-8">
      <h2 id="formats-heading" className="text-[length:var(--text-section)] text-ink">
        Supported formats and limits
      </h2>
      <div className="mt-4 overflow-x-auto rounded-[8px] border border-rule">
        <table className="w-full min-w-[460px] text-left text-sm">
          <tbody className="divide-y divide-rule">
            <tr>
              <th scope="row" className="w-48 bg-paper-2 px-4 py-3 font-medium text-ink-2">
                Accepted input formats
              </th>
              <td className="mono px-4 py-3 text-ink">
                {tool.allowedExtensions.map((e) => e.toUpperCase()).join(', ')}
              </td>
            </tr>
            <tr>
              <th scope="row" className="bg-paper-2 px-4 py-3 font-medium text-ink-2">
                Output format
              </th>
              <td className="px-4 py-3 font-medium text-ink">{tool.outputLabel}</td>
            </tr>
            <tr>
              <th scope="row" className="bg-paper-2 px-4 py-3 font-medium text-ink-2">
                Max per-file size
              </th>
              <td className="mono px-4 py-3 text-ink">{formatBytes(tool.maxFileSizeBytes)}</td>
            </tr>
            <tr>
              <th scope="row" className="bg-paper-2 px-4 py-3 font-medium text-ink-2">
                Batch and page limits
              </th>
              <td className="mono px-4 py-3 text-ink">
                {tool.acceptMultiple ? `Up to ${tool.maxFiles} files (${formatBytes(tool.maxBatchTotalBytes)} total)` : '1 file per job'}
                {tool.maxPages ? `, max ${tool.maxPages} pages` : ''}
              </td>
            </tr>
            <tr>
              <th scope="row" className="bg-paper-2 px-4 py-3 font-medium text-ink-2">
                Retention policy
              </th>
              <td className="px-4 py-3 text-ink">
                Automatic deletion within 1 hour, immediate manual delete supported
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function FAQList({
  title = 'Frequently asked questions',
  faqs,
}: {
  title?: string;
  faqs: readonly FaqEntry[];
}) {
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  return (
    <section aria-labelledby="faq-heading" className="py-8">
      <h2 id="faq-heading" className="text-[length:var(--text-section)] text-ink">
        {title}
      </h2>
      <div className="mt-4 divide-y divide-rule rounded-[8px] border border-rule">
        {faqs.map((faq, idx) => {
          const isOpen = openIndex === idx;
          return (
            <div key={faq.question}>
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => setOpenIndex(isOpen ? null : idx)}
                className="flex w-full items-center justify-between gap-4 px-4 py-3.5 text-start text-sm font-semibold text-ink hover:bg-paper-2"
              >
                <span>{faq.question}</span>
                <ChevronDown
                  className={`h-4 w-4 shrink-0 text-muted transition-transform ${isOpen ? 'rotate-180' : ''}`}
                  aria-hidden="true"
                />
              </button>
              {isOpen ? (
                <div className="px-4 pb-4 text-sm leading-relaxed text-ink-2">{faq.answer}</div>
              ) : null}
            </div>
          );
        })}
      </div>
    </section>
  );
}

export function RelatedTools({toolIds}: {toolIds: string[]}) {
  const tools = toolIds
    .map((id) => getToolById(id))
    .filter((t): t is ToolConfig => Boolean(t && isToolEnabled(t)));

  if (tools.length === 0) return null;

  return (
    <section aria-labelledby="related-tools-heading" className="py-8">
      <h2 id="related-tools-heading" className="text-[length:var(--text-section)] text-ink">
        Related tools
      </h2>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {tools.map((item) => (
          <Link key={item.toolId} href={item.routePath} className="cut group flex flex-col justify-between p-4 transition-colors hover:border-rule-2">
            <div>
              <p className="mono text-xs text-muted">
                {item.inputLabel} to {item.outputLabel}
              </p>
              <h3 className="mt-1.5 text-sm font-semibold text-ink group-hover:text-accent-deep">
                {item.title}
              </h3>
              <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-ink-2">{item.description}</p>
            </div>
            <span className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-accent-deep">
              <span>Open tool</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}
