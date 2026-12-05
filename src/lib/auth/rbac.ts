import { ActionRiskLevel, Role } from "@prisma/client";
import { cookies } from "next/headers";
import type { NextRequest } from "next/server";
import { prisma, isDatabaseConfigured } from "@/lib/prisma";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import {
  isDevAuthFallbackAllowed,
  ORG_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  verifySessionToken,
} from "@/lib/auth/session-cookie";
import { getMemoryStore } from "@/lib/services/memory-store";

export type Permission =
  | "dashboard:read"
  | "orders:read"
  | "payments:read"
  | "payments:analyze"
  | "payments:delete"
  | "inventory:read"
  | "suppliers:read"
  | "purchase_orders:read"
  | "purchase_orders:draft"
  | "purchase_orders:approve"
  | "customers:read"
  | "tickets:read"
  | "tickets:assign"
  | "reports:read"
  | "reports:create"
  | "notifications:read"
  | "notifications:update"
  | "notifications:send"
  | "admin:manage";

const ALL_READ_PERMISSIONS: Permission[] = [
  "dashboard:read",
  "orders:read",
  "payments:read",
  "inventory:read",
  "suppliers:read",
  "purchase_orders:read",
  "customers:read",
  "tickets:read",
  "reports:read",
  "notifications:read",
  "notifications:update",
];

export const ROLE_PERMISSIONS: Record<Role, Set<Permission>> = {
  [Role.VIEWER]: new Set(ALL_READ_PERMISSIONS),
  [Role.ANALYST]: new Set([
    ...ALL_READ_PERMISSIONS,
    "payments:analyze",
    "reports:create",
    "notifications:send",
  ]),
  [Role.SUPPORT_EXECUTIVE]: new Set([
    ...ALL_READ_PERMISSIONS,
    "tickets:assign",
    "notifications:send",
  ]),
  [Role.MANAGER]: new Set([
    ...ALL_READ_PERMISSIONS,
    "payments:analyze",
    "reports:create",
    "tickets:assign",
    "purchase_orders:draft",
    "purchase_orders:approve",
    "notifications:send",
  ]),
  [Role.ADMINISTRATOR]: new Set([
    ...ALL_READ_PERMISSIONS,
    "payments:analyze",
    "reports:create",
    "tickets:assign",
    "purchase_orders:draft",
    "purchase_orders:approve",
    "notifications:send",
    "admin:manage",
  ]),
  // Note: "payments:delete" is intentionally absent from ALL roles (immutable financial ledger policy).
};

export const ROLE_DISPLAY_LABEL: Record<Role, string> = {
  [Role.VIEWER]: "Viewer",
  [Role.ANALYST]: "Analyst",
  [Role.SUPPORT_EXECUTIVE]: "Support Executive",
  [Role.MANAGER]: "Manager",
  [Role.ADMINISTRATOR]: "Administrator",
};

export interface AuthContext {
  userId: string;
  email: string;
  fullName: string;
  organizationId: string;
  organizationName: string;
  role: Role;
  roleLabel: string;
  permissions?: Permission[];
  authMode: "supabase" | "local-session";
  dataSource: "database" | "local-seeded-fallback";
  memberships: Array<{
    organizationId: string;
    organizationName: string;
    role: Role;
    roleLabel: string;
    isDefault: boolean;
  }>;
}

export class AuthorizationError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export type SecurityRiskTier = "LOW" | "MEDIUM" | "HIGH" | "RESTRICTED";

export function mapActionRiskToTier(riskLevel: ActionRiskLevel): SecurityRiskTier {
  switch (riskLevel) {
    case ActionRiskLevel.READ:
      return "LOW";
    case ActionRiskLevel.WRITE:
      return "MEDIUM";
    case ActionRiskLevel.APPROVAL_REQUIRED:
      return "HIGH";
    case ActionRiskLevel.BLOCKED:
      return "RESTRICTED";
  }
}

export function assertCanDecideApproval(
  ctx: AuthContext,
  approval: {
    organizationId: string;
    requiredRole: Role;
    requestedById: string | null;
    estimatedCostPaise: number | null;
    enforceSeparationOfDuties?: boolean;
  }
) {
  if (approval.organizationId !== ctx.organizationId) {
    throw new AuthorizationError(
      "Cross-tenant approval access denied.",
      403
    );
  }

  const isAdmin = ctx.role === Role.ADMINISTRATOR;
  const isManager = ctx.role === Role.MANAGER;
  const roleAuthorized =
    isAdmin || (approval.requiredRole === Role.MANAGER && isManager);

  if (!roleAuthorized) {
    throw new AuthorizationError(
      `Forbidden: Role '${ctx.roleLabel}' cannot decide approvals requiring '${approval.requiredRole}'.`,
      403
    );
  }

  // Separation of duties: high-value POs (>= ₹5,00,000) or explicitly dual-controlled approvals
  // cannot be self-approved by the requester unless decided by a different authorized approver.
  const highValueThresholdPaise = 50_000_000; // ₹5,00,000
  const needsDualControl =
    Boolean(approval.enforceSeparationOfDuties) ||
    (approval.estimatedCostPaise ?? 0) >= highValueThresholdPaise;

  if (
    needsDualControl &&
    approval.requestedById &&
    approval.requestedById === ctx.userId &&
    !isAdmin
  ) {
    throw new AuthorizationError(
      "Separation of duties violation: requester cannot self-approve this high-value request.",
      403
    );
  }
}

export function hasPermission(role: Role, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role]?.has(permission) ?? false;
}

export async function resolveAuthContext(
  request?: NextRequest,
  requestedOrgId?: string | null
): Promise<AuthContext | null> {
  let userEmail: string | null = null;
  let authMode: "supabase" | "local-session" = "local-session";

  // 1. Check Supabase Auth if configured
  if (isSupabaseConfigured()) {
    const supabase = await createSupabaseServerClient(request);
    if (supabase) {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (user?.email) {
        userEmail = user.email;
        authMode = "supabase";
      }
    }
  }

  // 2. Check signed HTTP-only local session cookie ONLY in dev/test fallback mode
  const cookieStore = request ? null : await cookies();
  if (!userEmail && (isDevAuthFallbackAllowed() || !isSupabaseConfigured())) {
    const rawCookie =
      request?.cookies.get(SESSION_COOKIE_NAME)?.value ??
      cookieStore?.get(SESSION_COOKIE_NAME)?.value;
    const verified = verifySessionToken(rawCookie);
    if (verified) {
      userEmail = verified.email;
      authMode = "local-session";
    }
  }

  if (!userEmail) return null;

  const targetOrgId =
    requestedOrgId ??
    request?.nextUrl.searchParams.get("orgId") ??
    request?.cookies.get(ORG_COOKIE_NAME)?.value ??
    cookieStore?.get(ORG_COOKIE_NAME)?.value ??
    null;

  // 3. Resolve user + verified organization memberships from PostgreSQL or fallback seeded store
  if (isDatabaseConfigured() && prisma) {
    const dbUser = await prisma.user.findUnique({
      where: { email: userEmail },
      include: {
        memberships: {
          include: { organization: true },
        },
      },
    });

    if (!dbUser || !dbUser.isActive || dbUser.memberships.length === 0) {
      return null;
    }

    const activeMembership = targetOrgId
      ? dbUser.memberships.find((m) => m.organizationId === targetOrgId)
      : dbUser.memberships.find((m) => m.isDefault) ?? dbUser.memberships[0];

    if (!activeMembership) {
      throw new AuthorizationError(
        `Tenant isolation violation: user does not belong to organization ${targetOrgId}`,
        403
      );
    }

    return {
      userId: dbUser.id,
      email: dbUser.email,
      fullName: dbUser.fullName,
      organizationId: activeMembership.organizationId,
      organizationName: activeMembership.organization.name,
      role: activeMembership.role,
      roleLabel: ROLE_DISPLAY_LABEL[activeMembership.role],
      permissions: Array.from(ROLE_PERMISSIONS[activeMembership.role] ?? []),
      authMode,
      dataSource: "database",
      memberships: dbUser.memberships.map((m) => ({
        organizationId: m.organizationId,
        organizationName: m.organization.name,
        role: m.role,
        roleLabel: ROLE_DISPLAY_LABEL[m.role],
        isDefault: m.isDefault,
      })),
    };
  }

  // Fallback seeded in-memory resolution is strictly disabled in production
  if (!isDevAuthFallbackAllowed()) {
    return null;
  }
  const store = getMemoryStore();
  const memUser = store.users.find((u) => u.email === userEmail);
  if (!memUser) return null;

  const activeMembership = targetOrgId
    ? memUser.memberships.find((m) => m.organizationId === targetOrgId)
    : memUser.memberships.find((m) => m.isDefault) ?? memUser.memberships[0];

  if (!activeMembership) {
    throw new AuthorizationError(
      `Tenant isolation violation: user does not belong to organization ${targetOrgId}`,
      403
    );
  }

  const org = store.organizations.find(
    (o) => o.id === activeMembership.organizationId
  );

  return {
    userId: memUser.id,
    email: memUser.email,
    fullName: memUser.fullName,
    organizationId: activeMembership.organizationId,
    organizationName: org?.name ?? activeMembership.organizationId,
    role: activeMembership.role,
    roleLabel: ROLE_DISPLAY_LABEL[activeMembership.role],
    permissions: Array.from(ROLE_PERMISSIONS[activeMembership.role] ?? []),
    authMode,
    dataSource: "local-seeded-fallback",
    memberships: memUser.memberships.map((m) => {
      const mOrg = store.organizations.find((o) => o.id === m.organizationId);
      return {
        organizationId: m.organizationId,
        organizationName: mOrg?.name ?? m.organizationId,
        role: m.role,
        roleLabel: ROLE_DISPLAY_LABEL[m.role],
        isDefault: m.isDefault,
      };
    }),
  };
}

export async function requireAuthContext(
  request: NextRequest,
  options?: {
    permission?: Permission;
    requestedOrgId?: string | null;
  }
): Promise<AuthContext> {
  const ctx = await resolveAuthContext(request, options?.requestedOrgId);
  if (!ctx) {
    throw new AuthorizationError(
      "Authentication required. Please sign in at /login.",
      401
    );
  }

  if (options?.permission && !hasPermission(ctx.role, options.permission)) {
    throw new AuthorizationError(
      `Forbidden: Role '${ctx.roleLabel}' lacks '${options.permission}' permission.`,
      403
    );
  }

  return ctx;
}
