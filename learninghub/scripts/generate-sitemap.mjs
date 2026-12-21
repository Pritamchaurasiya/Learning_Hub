import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const publicDir = path.resolve(__dirname, '../public')
const sitemapPath = path.join(publicDir, 'sitemap.xml')

const baseUrl = (process.env.VITE_APP_URL || 'https://learninghub-385.pages.dev').replace(
  /\/+$/,
  ''
)
const today = new Date().toISOString().split('T')[0]

// Static public routes verified live (HTTP 200) on Cloudflare Pages
const staticRoutes = [
  { path: '', changefreq: 'daily', priority: '1.0' },
  { path: 'studio/', changefreq: 'daily', priority: '0.9' },
  { path: 'tests/', changefreq: 'daily', priority: '0.9' },
  { path: 'practice', changefreq: 'daily', priority: '0.9' },
  { path: 'library', changefreq: 'daily', priority: '0.9' },
  { path: 'problems', changefreq: 'daily', priority: '0.9' },
  { path: 'tests-a', changefreq: 'daily', priority: '0.9' },
  { path: 'pricing', changefreq: 'weekly', priority: '0.8' },
  { path: 'updates', changefreq: 'daily', priority: '0.8' },
  { path: 'verify-certificate', changefreq: 'monthly', priority: '0.6' },
  { path: 'terms', changefreq: 'yearly', priority: '0.3' },
  { path: 'privacy', changefreq: 'yearly', priority: '0.3' },
]

// Verified live DSA problem slugs (HTTP 200 on /api/v1/problems/:slug)
const problemSlugs = [
  'two-sum',
  'valid-parentheses',
  'longest-substring-without-repeating-characters',
  'coin-change',
  'trapping-rain-water',
]

// Verified live course IDs (HTTP 200 on /api/v1/courses/:id)
const courseSlugs = [
  'practice-derivative',
  'practice-function',
  'practice-motion',
  'practice-pipeline',
  'practice-soil',
  'practice-waves',
  '74e44148-01df-424d-bf9a-75688dc805f9',
  '03e69c21-e95c-46f6-bb04-f70f026a5f6d',
  '105dd7e2-1ccf-4a31-860d-3b7f2f8e96b5',
]

function generateXml() {
  let xml = `<?xml version="1.0" encoding="UTF-8"?>\n`
  xml += `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"\n`
  xml += `        xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"\n`
  xml += `        xsi:schemaLocation="http://www.sitemaps.org/schemas/sitemap/0.9\n`
  xml += `        http://www.sitemaps.org/schemas/sitemap/0.9/sitemap.xsd">\n`

  for (const route of staticRoutes) {
    const loc = route.path ? `${baseUrl}/${route.path}` : `${baseUrl}/`
    xml += `  <url>\n`
    xml += `    <loc>${loc}</loc>\n`
    xml += `    <lastmod>${today}</lastmod>\n`
    xml += `    <changefreq>${route.changefreq}</changefreq>\n`
    xml += `    <priority>${route.priority}</priority>\n`
    xml += `  </url>\n`
  }

  for (const slug of courseSlugs) {
    xml += `  <url>\n`
    xml += `    <loc>${baseUrl}/course/${slug}</loc>\n`
    xml += `    <lastmod>${today}</lastmod>\n`
    xml += `    <changefreq>weekly</changefreq>\n`
    xml += `    <priority>0.8</priority>\n`
    xml += `  </url>\n`
  }

  for (const slug of problemSlugs) {
    xml += `  <url>\n`
    xml += `    <loc>${baseUrl}/problem/${slug}</loc>\n`
    xml += `    <lastmod>${today}</lastmod>\n`
    xml += `    <changefreq>weekly</changefreq>\n`
    xml += `    <priority>0.7</priority>\n`
    xml += `  </url>\n`
  }

  xml += `</urlset>\n`
  return xml
}

const xml = generateXml()
fs.writeFileSync(sitemapPath, xml, 'utf8')
console.log(`✓ Sitemap successfully generated at ${sitemapPath}`)
