import type {Metadata} from 'next';
import {notFound} from 'next/navigation';
import {getActiveToolBySlug, getActiveTools} from '@/config/tools';
import {ToolPageTemplate} from '@/components/tools/ToolPageTemplate';

export function generateStaticParams() {
  return getActiveTools()
    .filter((t) => t.routeBase === 'convert')
    .map((t) => ({slug: t.slug}));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{slug: string}>;
}): Promise<Metadata> {
  const {slug} = await params;
  const tool = getActiveToolBySlug('convert', slug);
  if (!tool) {
    return {title: 'Tool Not Found'};
  }
  return {
    title: tool.seoTitle,
    description: tool.seoDescription,
    alternates: {
      canonical: tool.routePath,
    },
    openGraph: {
      title: tool.seoTitle,
      description: tool.seoDescription,
      type: 'website',
    },
  };
}

export default async function ConvertToolPage({
  params,
}: {
  params: Promise<{slug: string}>;
}) {
  const {slug} = await params;
  const tool = getActiveToolBySlug('convert', slug);
  if (!tool) {
    notFound();
  }
  return <ToolPageTemplate tool={tool} />;
}
