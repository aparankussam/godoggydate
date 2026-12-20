import type { MetadataRoute } from 'next';
import { siteUrl } from '../lib/site';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: ['/api/', '/app', '/app/', '/admin', '/business/manage'],
    },
    sitemap: `${siteUrl}/sitemap.xml`,
    host: new URL(siteUrl).hostname,
  };
}
