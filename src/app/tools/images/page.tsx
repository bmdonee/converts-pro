import type {Metadata} from 'next';
import {CATEGORY_COPY} from '@/content/en';
import {CategoryLandingTemplate} from '@/components/tools/CategoryLandingTemplate';

export const metadata: Metadata = {
  title: CATEGORY_COPY.images.seoTitle,
  description: CATEGORY_COPY.images.seoDescription,
  alternates: {canonical: '/tools/images'},
};

export default function ImageToolsCategoryPage() {
  return <CategoryLandingTemplate category="images" />;
}
