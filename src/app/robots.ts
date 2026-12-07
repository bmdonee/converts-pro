import type {MetadataRoute} from 'next';
import {BRAND_CONFIG} from '@/config/brand';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: [
          '/app',
          '/app/',
          '/login',
          '/register',
          '/forgot-password',
          '/reset-password',
          '/share/',
          '/api/',
        ],
      },
    ],
    sitemap: `${BRAND_CONFIG.siteUrl}/sitemap.xml`,
  };
}
