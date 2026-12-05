import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { prisma, isDatabaseConfigured } from "@/lib/prisma";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  isDevAuthFallbackAllowed,
  ORG_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  signSessionToken,
} from "@/lib/auth/session-cookie";
import { getMemoryStore } from "@/lib/services/memory-store";
import { handleApiError } from "@/lib/services/api-helpers";

const LoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(4),
});

export async function POST(request: NextRequest) {
  try {
    const body = LoginSchema.parse(await request.json());
    const email = body.email.trim().toLowerCase();

    // 1. If Supabase Auth is configured, authenticate against Supabase first
    if (isSupabaseConfigured()) {
      const supabase = await createSupabaseServerClient();
      if (supabase) {
        const { data, error } = await supabase.auth.signInWithPassword({
          email,
          password: body.password,
        });
        if (error || !data.user) {
          return NextResponse.json(
            { error: error?.message || "Invalid email or password" },
            { status: 401 }
          );
        }
        return NextResponse.json({ ok: true, mode: "supabase" });
      }
    }

    // 2. Local signed session fallback is allowed ONLY in development/test (never in production)
    if (!isDevAuthFallbackAllowed()) {
      return NextResponse.json(
        { error: "Supabase Authentication is required in production." },
        { status: 503 }
      );
    }
    let userRecord: {
      id: string;
      email: string;
      defaultOrgId: string;
    } | null = null;

    if (isDatabaseConfigured() && prisma) {
      const dbUser = await prisma.user.findUnique({
        where: { email },
        include: { memberships: true },
      });
      if (dbUser && dbUser.isActive && dbUser.memberships.length > 0) {
        const defaultM =
          dbUser.memberships.find((m) => m.isDefault) ?? dbUser.memberships[0];
        userRecord = {
          id: dbUser.id,
          email: dbUser.email,
          defaultOrgId: defaultM.organizationId,
        };
      }
    } else {
      const store = getMemoryStore();
      const memUser = store.users.find((u) => u.email.toLowerCase() === email);
      if (memUser && memUser.memberships.length > 0) {
        const defaultM =
          memUser.memberships.find((m) => m.isDefault) ?? memUser.memberships[0];
        userRecord = {
          id: memUser.id,
          email: memUser.email,
          defaultOrgId: defaultM.organizationId,
        };
      }
    }

    if (!userRecord) {
      return NextResponse.json(
        { error: "No active organization account found for this email." },
        { status: 401 }
      );
    }

    const token = signSessionToken(userRecord.id, userRecord.email);
    const response = NextResponse.json({
      ok: true,
      mode: "local-session",
      organizationId: userRecord.defaultOrgId,
    });

    response.cookies.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });
    response.cookies.set(ORG_COOKIE_NAME, userRecord.defaultOrgId, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });

    return response;
  } catch (err) {
    return handleApiError(err);
  }
}
