import prisma from '../src/prismaClient'

async function main() {
  const users = await prisma.user.findMany()
  console.log('Total users:', users.length)
  users.forEach(u => {
    console.log(`- ${u.email} (${u.role})`)
  })
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect())
