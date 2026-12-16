import type { NextConfig } from 'next';

const config: NextConfig = {
  serverExternalPackages: ['@electric-sql/pglite', 'pg'],
  outputFileTracingIncludes: { '/e/[id]/opengraph-image': ['./fonts/*.ttf', './public/art/*.jpg'] },
  turbopack: { root: import.meta.dirname },
  async headers() {
    return [
      { source: '/(.*)', headers: [
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'X-Frame-Options', value: 'DENY' },
        // Manage and RSVP links are secrets in the URL: never send them to other sites.
        { key: 'Referrer-Policy', value: 'same-origin' },
      ] },
    ];
  },
};
export default config;
