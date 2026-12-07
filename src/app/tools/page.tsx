import type {Metadata} from 'next';
import {BRAND_CONFIG} from '@/config/brand';
import {JsonLdSchema} from '@/components/seo/JsonLdSchema';
import {Breadcrumbs} from '@/components/shell/Breadcrumbs';
import {PageContainer} from '@/components/shell/PageContainer';
import {ToolDirectoryView} from '@/components/tools/ToolDirectoryView';

export const metadata: Metadata = {
  title: `All Tools: Image, PDF & OCR Utilities | ${BRAND_CONFIG.name}`,
  description: 'Browse all working image conversion, compression, resize, PDF, and OCR text extraction tools.',
  alternates: {
    canonical: '/tools',
  },
};

export default function ToolsDirectoryPage() {
  const breadcrumbs = [
    {name: 'Home', href: '/'},
    {name: 'All Tools', href: '/tools'},
  ];

  return (
    <>
      <JsonLdSchema
        pageTitle={`All Tools | ${BRAND_CONFIG.name}`}
        pageDescription="Search and filter all working image, PDF, and OCR tools."
        pagePath="/tools"
        breadcrumbs={breadcrumbs}
      />

      <PageContainer className="py-6 sm:py-8">
        <Breadcrumbs items={breadcrumbs} />
        <header className="mt-3 border-b border-rule pb-6">
          <h1 className="text-[length:var(--text-display-s)] text-ink">
            All conversion and document tools
          </h1>
          <p className="mt-3 max-w-2xl text-base leading-relaxed text-ink-2">
            Every tool runs without an account, with transparent caps and 1-hour cleanup.
          </p>
        </header>

        <div className="mt-6">
          <ToolDirectoryView />
        </div>
      </PageContainer>
    </>
  );
}
