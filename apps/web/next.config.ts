import type { NextConfig } from 'next';

if (process.env.VERCEL === '1') {
  const apiUrl = process.env.NEXT_PUBLIC_API_URL;
  let url: URL;
  try {
    url = new URL(apiUrl ?? '');
  } catch {
    throw new Error('Set NEXT_PUBLIC_API_URL to the deployed HTTPS API base URL before building on Vercel.');
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash ||
      url.hostname === 'localhost' || url.hostname.endsWith('.localhost') || url.hostname === '127.0.0.1' || url.hostname === '[::1]') {
    throw new Error('NEXT_PUBLIC_API_URL must be an HTTPS API base URL without credentials, query, or fragment.');
  }
}

const nextConfig: NextConfig = {
  // Workspace packages are TypeScript sources.
  transpilePackages: ['@chaloride/shared', '@chaloride/core'],
  turbopack: {
    rules: {
      '*.css': { loaders: ['@tailwindcss/turbopack'], as: '*.css' },
    },
  },
};

export default nextConfig;
