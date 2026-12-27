/** @type {import('next').NextConfig} */
const nextConfig = {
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
