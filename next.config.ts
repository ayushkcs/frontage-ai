import type { NextConfig } from 'next';

const config: NextConfig = {
  serverExternalPackages: ['sharp'],
  // The compositor reads the client's product photography from disk at runtime,
  // so it must survive Vercel's file tracing into the function bundle.
  outputFileTracingIncludes: {
    '/api/**': ['./public/products/**'],
  },
};

export default config;
