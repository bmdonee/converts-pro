import type {Metadata} from 'next';
import Link from 'next/link';
import {ArrowRight, FileSpreadsheet, FileText, Image as ImageIcon, ScanText, ShieldCheck} from 'lucide-react';
import {BRAND_CONFIG} from '@/config/brand';
import {getActiveTools, getToolsByCategory} from '@/config/tools';
import {CATEGORY_COPY, UI_COPY} from '@/content/en';
import {HomeQuickHero} from '@/components/home/HomeQuickHero';
import {JsonLdSchema} from '@/components/seo/JsonLdSchema';
import {PageContainer} from '@/components/shell/PageContainer';
import {ToolCard} from '@/components/tools/ToolDirectoryView';
import {FAQList} from '@/components/tools/ToolSupportingSections';
import {UsageMeter} from '@/features/usage/UsageMeter';

export const metadata: Metadata = {
  title: `${BRAND_CONFIG.name}: Convert, Compress & Extract Everyday Image and PDF Files`,
  description: BRAND_CONFIG.description,
  alternates: {
    canonical: '/',
  },
};

export default function HomePage() {
  const activeTools = getActiveTools();
  const popularTools = activeTools.filter((t) => t.popular);
  const categories = [
    {
      ...CATEGORY_COPY.images,
      icon: ImageIcon,
      count: getToolsByCategory('images').length,
    },
    {
      ...CATEGORY_COPY.pdf,
      icon: FileText,
      count: getToolsByCategory('pdf').length,
    },
    {
      ...CATEGORY_COPY.documents,
      icon: FileSpreadsheet,
      count: getToolsByCategory('documents').length,
    },
    {
      ...CATEGORY_COPY.ocr,
      icon: ScanText,
      count: getToolsByCategory('ocr').length,
    },
  ];

  return (
    <>
      <JsonLdSchema
        pageTitle={BRAND_CONFIG.name}
        pageDescription={BRAND_CONFIG.description}
        pagePath="/"
        breadcrumbs={[{name: 'Home', href: '/'}]}
        faqs={UI_COPY.homeFaqs}
      />

      {/* Centered Stacked Hero: Headline first, then Centered Live Converter Workbench & Stats Strip */}
      <section className="hero-ground border-b border-rule">
        <PageContainer className="py-3 sm:py-3">
          {/* 1. Centered Hero Text & Primary Actions */}
          <div className="mx-auto max-w-xl text-center">
            <h1 className="text-center font-bold tracking-tight text-ink sm:text-4xl lg:text-[36px] sm:whitespace-nowrap">
              Every File. <span className="text-accent">One Simple Workspace.</span>
            </h1>
            <p className="mx-auto mt-3.5 max-w-2xl text-center text-sm leading-relaxed text-ink-2 sm:text-base">
              {UI_COPY.hero.subtitle}
            </p>

            <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
              <Link href="/tools" className="key key-primary">
                <span>Browse all {activeTools.length} tools</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link href="/how-it-works" className="key key-quiet">
                How 1-hour retention works
              </Link>
            </div>
          </div>

          {/* 2. Centered Live Converter Workbench */}
          <div className="mx-auto mt-9 w-full">
            <div className="mb-3">
              <UsageMeter />
            </div>
            <HomeQuickHero />

            {/* 3. Four-Card Horizontal Stats Strip Below Workbench (Matching Screenshot 2) */}
            <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="cut px-4 py-3.5 text-center">
                <dd className="mono text-2xl font-bold text-ink">{activeTools.length}+</dd>
                <dt className="label mt-0.5">Active File Utilities</dt>
              </div>
              <div className="cut px-4 py-3.5 text-center">
                <dd className="mono text-2xl font-bold text-ink">Local / Cloud</dd>
                <dt className="label mt-0.5">Hybrid Zero-Upload Mode</dt>
              </div>
              <div className="cut px-4 py-3.5 text-center">
                <dd className="mono text-2xl font-bold text-success">100%</dd>
                <dt className="label mt-0.5">1-Hour Auto-Delete Hygiene</dt>
              </div>
              <div className="cut px-4 py-3.5 text-center">
                <dd className="mono text-2xl font-bold text-ink">25 MB</dd>
                <dt className="label mt-0.5">Free Guest Cap (No Signup)</dt>
              </div>
            </dl>
          </div>
        </PageContainer>
      </section>

      {/* Popular tools */}
      <PageContainer className="section">
        <section aria-labelledby="popular-tools-heading">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 id="popular-tools-heading" className="text-[length:var(--text-section)] text-ink">
                Popular tools
              </h2>
              <p className="mt-2 max-w-xl text-sm text-ink-2">
                Direct conversion, compression, multi-file PDF assembly, and OCR extraction.
              </p>
            </div>
            <Link href="/tools" className="key key-sm key-ghost">
              <span>View all {activeTools.length} tools</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>

          <div className="mt-7 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {popularTools.map((tool) => (
              <ToolCard key={tool.toolId} tool={tool} />
            ))}
          </div>
        </section>

        {/* Category index */}
        <section aria-labelledby="categories-heading" className="mt-16">
          <h2 id="categories-heading" className="text-[length:var(--text-section)] text-ink">
            Explore by category
          </h2>
          <div className="mt-7 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {categories.map((cat) => {
              const Icon = cat.icon;
              return (
                <Link key={cat.id} href={cat.href} className="cut group flex flex-col justify-between p-5 transition-colors hover:border-rule-2">
                  <div>
                    <div className="flex items-center justify-between">
                      <div className="flex h-9 w-9 items-center justify-center rounded-[4px] border border-rule-2 bg-paper-2 text-accent-deep">
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </div>
                      <span className="mono text-xs text-muted">{cat.count} tools</span>
                    </div>
                    <h3 className="mt-4 text-lg font-semibold text-ink group-hover:text-accent-deep">
                      {cat.title}
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-ink-2">{cat.summary}</p>
                  </div>
                  <span className="mt-5 inline-flex items-center gap-1 text-xs font-semibold text-accent-deep">
                    <span>Open {cat.shortTitle}</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                </Link>
              );
            })}
          </div>
        </section>

        {/* How it works */}
        <section aria-labelledby="steps-heading" className="mt-16">
          <h2 id="steps-heading" className="text-[length:var(--text-section)] text-ink">
            How it works in 3 steps
          </h2>
          <div className="mt-7 grid gap-3 md:grid-cols-3">
            {UI_COPY.howItWorksSteps.map((item) => (
              <div key={item.step} className="cut p-5">
                <span className="mono text-xs font-semibold text-accent-deep">{item.step}.</span>
                <h3 className="mt-2 text-base font-semibold text-ink">{item.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-ink-2">{item.description}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Trust and privacy */}
        <section aria-labelledby="trust-heading" className="graphite mt-16 rounded-[8px] p-6 sm:p-8">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[4px] border border-graphite-2 bg-graphite-2 text-graphite-ink">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h2 id="trust-heading" className="text-[length:var(--text-title)] text-graphite-ink">
                {UI_COPY.trust.heading}
              </h2>
              <p className="mt-1 text-sm text-graphite-muted">
                Guest-first design with transparent file lifecycle controls.
              </p>
            </div>
          </div>

          <div className="mt-6 grid gap-5 sm:grid-cols-2">
            {UI_COPY.trust.items.map((item) => (
              <div key={item.title} className="border-t border-graphite-2 pt-4">
                <h3 className="text-sm font-semibold text-graphite-ink">{item.title}</h3>
                <p className="mt-1 text-sm leading-relaxed text-graphite-muted">{item.description}</p>
              </div>
            ))}
          </div>
        </section>

        <div className="mt-12">
          <FAQList title="Frequently asked questions" faqs={UI_COPY.homeFaqs} />
        </div>
      </PageContainer>
    </>
  );
}
