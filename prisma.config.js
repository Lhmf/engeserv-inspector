/** @type {import('prisma').PrismaClientOptions} */
module.exports = {
  databaseUrl: new URL(process.env.POSTGRES_URL),
  // For serverless environments
  log: ['query', 'error', 'warn'],
};