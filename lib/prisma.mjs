import { PrismaClient } from '@prisma/client';

const globalForPrisma = globalThis;

function prismaClient() {
  if (!globalForPrisma.prisma) {
    globalForPrisma.prisma = new PrismaClient();
  }

  return globalForPrisma.prisma;
}

export const prisma = new Proxy({}, {
  get(_target, property) {
    const client = prismaClient();
    const value = client[property];

    return typeof value === 'function' ? value.bind(client) : value;
  },
});

export function getPrismaClient() {
  return prismaClient();
}

export async function disconnectPrisma() {
  if (globalForPrisma.prisma) {
    await globalForPrisma.prisma.$disconnect();
  }
}
