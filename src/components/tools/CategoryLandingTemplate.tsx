import React from 'react';
import Link from 'next/link';
import {ArrowRight} from 'lucide-react';
import {getToolsByCategory} from '@/config/tools';
import {CATEGORY_COPY} from '@/content/en';
import {type ToolCategory} from '@/contracts/api';
import {JsonLdSchema} from '@/components/seo/JsonLdSchema';
import {Breadcrumbs} from '@/components/shell/Breadcrumbs';
import {PageContainer} from '@/components/shell/PageContainer';
import {ToolCard} from '@/components/tools/ToolDirectoryView';

export function CategoryLandingTemplate({category}: {category: ToolCategory}) {
  const copy = CATEGORY_COPY[category];
  const tools = getToolsByCategory(category);
  const breadcrumbs = [
    {name: 'Home', href: '/'},
    {name: 'Tools', href: '/tools'},
    {name: copy.shortTitle, href: copy.href},
  ];

  return (
    <>
      <JsonLdSchema
        pageTitle={copy.title}
        pageDescription={copy.seoDescription}
        pagePath={copy.href}
        breadcrumbs={breadcrumbs}
      />

      <PageContainer className="py-6 sm:py-8">
        <Breadcrumbs items={breadcrumbs} />

        <header className="mt-3 border-b border-rule pb-6">
          <h1 className="text-[length:var(--text-display-s)] text-ink">
            {copy.title}
          </h1>
          <p className="mt-3 max-w-2xl text-base leading-relaxed text-ink-2">{copy.intro}</p>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <span className="tag">{tools.length} active {copy.shortTitle.toLowerCase()}</span>
            <Link href="/tools" className="key key-sm key-ghost">
              <span>Browse all categories</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </header>

        <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {tools.map((tool) => (
            <ToolCard key={tool.toolId} tool={tool} />
          ))}
        </div>
      </PageContainer>
    </>
  );
}
