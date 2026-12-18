import type { NextConfig } from 'next'
const config: NextConfig = {
  poweredByHeader: false,
  outputFileTracingRoot: process.cwd(),
  devIndicators: false,
  output: 'export',
  basePath: '/studio',
  trailingSlash: true,
  experimental: { cpus: 2 },
}
export default config
