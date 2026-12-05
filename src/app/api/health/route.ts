import { NextResponse } from "next/server";
import { prisma, isDatabaseConfigured } from "@/lib/prisma";
import { isSupabaseConfigured } from "@/lib/supabase/config";

export async function GET() {
  const dbConfigured = isDatabaseConfigured();
  const supabaseConfigured = isSupabaseConfigured();
  let dbConnected = false;
  let dbError: string | null = null;

  if (dbConfigured && prisma) {
    try {
      await prisma.$queryRaw`SELECT 1`;
      dbConnected = true;
    } catch (err) {
      dbError =
        process.env.NODE_ENV === "production"
          ? "Database connection unavailable"
          : err instanceof Error
          ? err.message
          : "Database query failed";
    }
  }

  return NextResponse.json({
    status: "ok",
    timestamp: new Date().toISOString(),
    database: {
      configured: dbConfigured,
      connected: dbConnected,
      mode: dbConnected ? "postgresql" : "local-seeded-fallback",
      error: dbError,
    },
    supabaseAuth: {
      configured: supabaseConfigured,
      mode: supabaseConfigured ? "supabase" : "local-signed-cookie",
    },
  });
}
