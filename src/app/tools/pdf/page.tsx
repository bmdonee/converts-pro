import type {Metadata} from 'next';
import {CATEGORY_COPY} from '@/content/en';
import {CategoryLandingTemplate} from '@/components/tools/CategoryLandingTemplate';

export const metadata: Metadata = {
  title: CATEGORY_COPY.pdf.seoTitle,
  description: CATEGORY_COPY.pdf.seoDescription,
  alternates: {canonical: '/tools/pdf'},
};

export default function PdfToolsCategoryPage() {
  return <CategoryLandingTemplate category="pdf" />;
}
