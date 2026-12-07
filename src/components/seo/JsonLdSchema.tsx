import React from 'react';
import {BRAND_CONFIG} from '@/config/brand';

export interface BreadcrumbItem {
  name: string;
  href: string;
}

export interface FaqEntry {
  question: string;
  answer: string;
}

interface JsonLdSchemaProps {
  pageTitle: string;
  pageDescription: string;
  pagePath: string;
  breadcrumbs?: readonly BreadcrumbItem[];
  faqs?: readonly FaqEntry[];
  includeSoftwareApplication?: boolean;
}

export function JsonLdSchema({
  pageTitle,
  pageDescription,
  pagePath,
  breadcrumbs,
  faqs,
  includeSoftwareApplication = true,
}: JsonLdSchemaProps) {
  const fullUrl = `${BRAND_CONFIG.siteUrl}${pagePath}`;
  const graphs: Record<string, unknown>[] = [];

  if (includeSoftwareApplication) {
    graphs.push({
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      name: pageTitle,
      description: pageDescription,
      url: fullUrl,
      applicationCategory: 'UtilitiesApplication',
      operatingSystem: 'All',
      offers: {
        '@type': 'Offer',
        price: '0',
        priceCurrency: 'USD',
      },
    });
  }

  if (breadcrumbs && breadcrumbs.length > 0) {
    graphs.push({
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: breadcrumbs.map((crumb, idx) => ({
        '@type': 'ListItem',
        position: idx + 1,
        name: crumb.name,
        item: `${BRAND_CONFIG.siteUrl}${crumb.href}`,
      })),
    });
  }

  if (faqs && faqs.length > 0) {
    graphs.push({
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: faqs.map((faq) => ({
        '@type': 'Question',
        name: faq.question,
        acceptedAnswer: {
          '@type': 'Answer',
          text: faq.answer,
        },
      })),
    });
  }

  if (graphs.length === 0) return null;

  return (
    <>
      {graphs.map((schema, i) => (
        <script
          key={i}
          type="application/ld+json"
          dangerouslySetInnerHTML={{__html: JSON.stringify(schema)}}
        />
      ))}
    </>
  );
}
