// File names in public/fonts hold a content hash (src/app/fonts.css).
const FONT_CACHE = {
  source: "/fonts/:file*",
  headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
};

/** @type {import('next').NextConfig} */
const nextConfig = {
  async headers() {
    return [FONT_CACHE, {
      source: "/:path*",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        // Only our own sites may show this app in a frame.
        { key: "Content-Security-Policy", value: "frame-ancestors 'self' https://bookchaowalit.com https://*.bookchaowalit.com" },
      ],
    }];
  },
  experimental: {
    serverActions: {
      bodySizeLimit: '2mb',
    },
  },
  images: {
    remotePatterns: [{ hostname: 'images.unsplash.com' }, { hostname: 'lh3.googleusercontent.com' }],
  },
}

module.exports = nextConfig
