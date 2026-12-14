import { PrismaClient } from "@prisma/client";
const shared = globalThis as typeof globalThis & { idealLocal?: PrismaClient };
export const prisma = shared.idealLocal ??= new PrismaClient();
