/**
 * robots.txt — allow crawling of public pages, keep account/admin/API and auth
 * flows out of the index, and point crawlers at the sitemap.
 */

import type { MetadataRoute } from 'next';
import { absUrl } from '@/web/lib/site';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: [
        '/api/',
        '/account',
        '/admin',
        '/login',
        '/register',
        '/forgot-password',
        '/reset-password',
        '/billing/',
      ],
    },
    sitemap: absUrl('/sitemap.xml'),
    host: absUrl('/'),
  };
}
