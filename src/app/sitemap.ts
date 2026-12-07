import type {MetadataRoute} from 'next';
import {BRAND_CONFIG} from '@/config/brand';
import {getActiveTools} from '@/config/tools';

export default function sitemap(): MetadataRoute.Sitemap {
  const baseUrl = BRAND_CONFIG.siteUrl;
  const now = new Date();

  const staticRoutes = [
    '',
    '/tools',
    '/tools/images',
    '/tools/pdf',
    '/tools/documents',
    '/tools/ocr',
    '/pricing',
    '/how-it-works',
    '/privacy',
    '/terms',
    '/support',
    '/status',
  ];

  const staticEntries: MetadataRoute.Sitemap = staticRoutes.map((path) => ({
    url: `${baseUrl}${path}`,
    lastModified: now,
    changeFrequency: path === '' ? 'weekly' : 'monthly',
    priority: path === '' ? 1.0 : 0.8,
  }));

  const toolEntries: MetadataRoute.Sitemap = getActiveTools().map((tool) => ({
    url: `${baseUrl}${tool.routePath}`,
    lastModified: now,
    changeFrequency: 'weekly',
    priority: 0.9,
  }));

  return [...staticEntries, ...toolEntries];
}
