import 'dotenv/config'
import { defineConfig } from 'prisma/config'

// Fresh installations use the current schema. Leave the legacy history intact.
export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/production/migrations' },
  datasource: { url: process.env.DIRECT_URL },
})
