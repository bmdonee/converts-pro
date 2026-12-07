import type {Metadata} from 'next';
import Link from 'next/link';
import {ArrowRight, Clock, Cpu, Lock, UploadCloud} from 'lucide-react';
import {BRAND_CONFIG} from '@/config/brand';
import {JsonLdSchema} from '@/components/seo/JsonLdSchema';
import {Breadcrumbs} from '@/components/shell/Breadcrumbs';
import {PageContainer} from '@/components/shell/PageContainer';

export const metadata: Metadata = {
  title: `How It Works: Uploads, Processing & 1-Hour Cleanup | ${BRAND_CONFIG.name}`,
  description:
    'Plain-language walkthrough of presigned direct-to-storage uploads, isolated open-source processing, and automatic 1-hour file deletion.',
  alternates: {canonical: '/how-it-works'},
};

export default function HowItWorksPage() {
  const breadcrumbs = [
    {name: 'Home', href: '/'},
    {name: 'How It Works', href: '/how-it-works'},
  ];

  const stages = [
    {
      icon: UploadCloud,
      title: '01. Direct-to-storage presigned upload',
      description:
        'When you select or paste a file, the API validates the tool allowlist and issues a short-lived presigned upload URL to private object storage. Your browser uploads directly without exposing storage credentials.',
    },
    {
      icon: Cpu,
      title: '02. Signature checks and isolated processing',
      description:
        'Before any conversion or OCR runs, the worker checks the actual magic-byte file signature, applies pixel and page caps (25 MP, 10 to 50 pages), strips private EXIF/GPS camera metadata by default, and runs open-source engines inside an isolated container.',
    },
    {
      icon: Lock,
      title: '03. Owner-authorized short-lived downloads',
      description:
        'Completed files remain private. Only the guest session or account that created the job can request a 5-minute presigned download link or chain the output into another compatible tool.',
    },
    {
      icon: Clock,
      title: '04. Hard 1-hour automatic cleanup (or instant delete)',
      description:
        'Every upload, output object, and stored OCR text snippet expires 1 hour after creation and is cleared by the cleanup scheduler. You can also click Delete Files Now at any time to purge files immediately.',
    },
  ];

  return (
    <>
      <JsonLdSchema
        pageTitle={`How ${BRAND_CONFIG.name} Works`}
        pageDescription="Plain-language explanation of presigned uploads, isolated processing, and 1-hour deletion."
        pagePath="/how-it-works"
        breadcrumbs={breadcrumbs}
        includeSoftwareApplication={false}
      />

      <PageContainer className="py-6 sm:py-8">
        <Breadcrumbs items={breadcrumbs} />

        <header className="mt-3 max-w-2xl border-b border-rule pb-6">
          <h1 className="text-[length:var(--text-display-s)] text-ink">
            How uploads, processing, and 1-hour retention work
          </h1>
          <p className="mt-3 text-base leading-relaxed text-ink-2">
            When files leave, how they are handled, and when they are deleted.
          </p>
        </header>

        <div className="mt-6 grid gap-3 md:grid-cols-2">
          {stages.map((stage) => {
            const Icon = stage.icon;
            return (
              <div key={stage.title} className="cut p-5">
                <div className="flex h-9 w-9 items-center justify-center rounded-[4px] border border-rule-2 bg-paper-2 text-accent-deep">
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </div>
                <h2 className="mt-4 text-lg font-semibold text-ink">{stage.title}</h2>
                <p className="mt-2 text-sm leading-relaxed text-ink-2">{stage.description}</p>
              </div>
            );
          })}
        </div>

        <div className="graphite mt-8 flex flex-wrap items-center justify-between gap-4 rounded-[8px] p-6">
          <div>
            <h2 className="text-base font-semibold text-graphite-ink">Ready to try a workflow?</h2>
            <p className="mt-1 text-sm text-graphite-muted">
              No account required. Start with any image, PDF, or OCR tool.
            </p>
          </div>
          <Link href="/tools" className="key key-primary">
            <span>Browse all tools</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </PageContainer>
    </>
  );
}
