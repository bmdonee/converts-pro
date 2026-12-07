import type {Metadata} from 'next';
import {CATEGORY_COPY} from '@/content/en';
import {CategoryLandingTemplate} from '@/components/tools/CategoryLandingTemplate';

export const metadata: Metadata = {
  title: CATEGORY_COPY.documents.seoTitle,
  description: CATEGORY_COPY.documents.seoDescription,
  alternates: {canonical: '/tools/documents'},
};

export default function DocumentToolsCategoryPage() {
  return <CategoryLandingTemplate category="documents" />;
}