import React, {Suspense} from 'react';
import {type ToolConfig} from '@/config/tools';
import {CATEGORY_COPY} from '@/content/en';
import {getToolVisualMeta} from '@/components/shell/MegaMenuConfig';
import {SponsorSlot} from '@/components/compliance/ComplianceNotices';
import {JsonLdSchema, type BreadcrumbItem} from '@/components/seo/JsonLdSchema';
import {Breadcrumbs} from '@/components/shell/Breadcrumbs';
import {PageContainer} from '@/components/shell/PageContainer';
import {
  FAQList,
  HowToSteps,
  RelatedTools,
  SupportedFormatsTable,
} from '@/components/tools/ToolSupportingSections';
import {ToolWorkspaceClientEntry} from '@/features/jobs/ToolWorkspaceClientEntry';
import {UsageMeter} from '@/features/usage/UsageMeter';

export function ToolPageTemplate({tool}: {tool: ToolConfig}) {
  const categoryInfo = CATEGORY_COPY[tool.category];
  const {Icon, toneClass} = getToolVisualMeta(tool);
  const breadcrumbs: BreadcrumbItem[] = [
    {name: 'Home', href: '/'},
    {name: 'Tools', href: '/tools'},
    {name: categoryInfo.shortTitle, href: categoryInfo.href},
    {name: tool.title, href: tool.routePath},
  ];

  return (
    <>
      <JsonLdSchema
        pageTitle={tool.title}
        pageDescription={tool.seoDescription}
        pagePath={tool.routePath}
        breadcrumbs={breadcrumbs}
        faqs={tool.faqs}
      />

      <PageContainer className="py-6 sm:py-8">
        <Breadcrumbs items={breadcrumbs} />

        {/* Workbench header: the tool is the page */}
        <header className="mt-3 border-b border-rule pb-5">
          <div className="mono flex flex-wrap items-center gap-2 text-[11px] text-muted">
            <span>{categoryInfo.title}</span>
            <span aria-hidden="true">/</span>
            <span>
              {tool.inputLabel} to {tool.outputLabel}
            </span>
          </div>
          <div className="mt-2.5 flex items-center gap-3">
            <span
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-[8px] ${toneClass}`}
            >
              <Icon className="h-5 w-5" aria-hidden="true" />
            </span>
            <h1 className="text-[length:var(--text-display-s)] text-ink">
              {tool.title}
            </h1>
          </div>
          <p className="mt-2.5 max-w-2xl text-base leading-relaxed text-ink-2">
            {tool.description}
          </p>
        </header>

        <div className="mt-4">
          <UsageMeter />
        </div>

        <div className="mt-4">
          <Suspense
            fallback={
              <div className="cut min-h-[260px] p-8 text-center text-sm text-muted">
                Loading tool workspace...
              </div>
            }
          >
            <ToolWorkspaceClientEntry tool={tool} />
          </Suspense>
        </div>

        <div className="mt-6">
          <SponsorSlot />
        </div>

        <div className="mt-8 border-t border-rule pt-4">
          <HowToSteps tool={tool} />
          <SupportedFormatsTable tool={tool} />
          <FAQList title={`${tool.title} FAQs`} faqs={tool.faqs} />
          <RelatedTools toolIds={tool.relatedTools} />
        </div>
      </PageContainer>
    </>
  );
}
