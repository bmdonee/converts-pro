import type {Metadata} from 'next';
import {CATEGORY_COPY} from '@/content/en';
import {CategoryLandingTemplate} from '@/components/tools/CategoryLandingTemplate';

export const metadata: Metadata = {
  title: CATEGORY_COPY.ocr.seoTitle,
  description: CATEGORY_COPY.ocr.seoDescription,
  alternates: {canonical: '/tools/ocr'},
};

export default function OcrToolsCategoryPage() {
  return <CategoryLandingTemplate category="ocr" />;
}
