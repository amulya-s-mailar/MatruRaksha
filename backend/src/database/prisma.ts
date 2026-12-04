import { PrismaClient } from '@prisma/client';

/** Single Prisma client for the process. Query logging is disabled so medical data never reaches logs. */
export const prisma = new PrismaClient({ log: ['warn', 'error'] });
export type Db = typeof prisma;
