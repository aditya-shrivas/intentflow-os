import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

export function isDatabaseConfigured(): boolean {
  const url = process.env.DATABASE_URL;
  if (!url) return false;
  if (
    url.includes("your-project-ref") ||
    url.includes("your-db-password") ||
    url.includes("localhost:5432/intentflow")
  ) {
    return false;
  }
  return url.startsWith("postgresql://") || url.startsWith("postgres://");
}

export const prisma: PrismaClient | null = isDatabaseConfigured()
  ? globalForPrisma.prisma ??
    new PrismaClient({
      log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
    })
  : null;

if (process.env.NODE_ENV !== "production" && prisma) {
  globalForPrisma.prisma = prisma;
}
