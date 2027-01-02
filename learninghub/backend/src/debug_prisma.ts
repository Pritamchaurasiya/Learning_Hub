import prisma from './prismaClient'
import 'dotenv/config'
import logger from './utils/logger'

logger.debug('Prisma Debug Info', {
  engineType: process.env.PRISMA_CLIENT_ENGINE_TYPE,
  hasDatabaseUrl: !!process.env.DATABASE_URL,
})

async function check() {
  try {
    await prisma.$connect()
    logger.info('Prisma initialized and connected successfully')
    await prisma.$disconnect()
    process.exit(0)
  } catch (error) {
    logger.error(
      'Failed to initialize Prisma',
      error instanceof Error ? error : new Error(String(error))
    )
    process.exit(1)
  }
}

void check()
