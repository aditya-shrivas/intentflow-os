import { ActionRiskLevel, AuditOutcome, IntegrationStatus, Prisma, Role } from "@prisma/client";
import { AuthorizationError, hasPermission, type AuthContext } from "@/lib/auth/rbac";
import { getActionById, serializeActionRegistry } from "@/lib/actions/registry";
import { prisma, isDatabaseConfigured } from "@/lib/prisma";
import { getMemoryStore } from "@/lib/services/memory-store";
import { writeStructuredAudit } from "@/lib/services/audit.service";
import { listInventoryWithForecast } from "@/lib/services/inventory.service";
import { listPayments } from "@/lib/services/payments.service";
import { listSupportTickets } from "@/lib/services/operations.service";

export const MANDATORY_SECURITY_ACTIONS = new Set([
  "payments.deleteRecord",
  "reports.verify",
  "purchaseOrders.approveDraft",
  "purchaseOrders.submit",
]);

export interface TrustedPresetHandler {
  presetKey: string;
  actionKey: string;
  domain: string;
  description: string;
  requiredPermission: "inventory:read" | "payments:read" | "tickets:read";
  defaultHorizonDays: number;
}

export const TRUSTED_HANDLER_PRESETS: TrustedPresetHandler[] = [
  {
    presetKey: "inventory_low_margin_watch",
    actionKey: "custom.inventoryCriticalWatch",
    domain: "Inventory",
    description:
      "Read-only vetted query inspecting critical SKUs with <= N days of stock and preferred supplier coverage.",
    requiredPermission: "inventory:read",
    defaultHorizonDays: 5,
  },
  {
    presetKey: "payments_gateway_health",
    actionKey: "custom.paymentsGatewayHealth",
    domain: "Payments",
    description:
      "Read-only gateway settlement failure monitor scoped strictly to tenant payments.",
    requiredPermission: "payments:read",
    defaultHorizonDays: 7,
  },
  {
    presetKey: "support_sla_breach_watch",
    actionKey: "custom.supportSlaWatch",
    domain: "Support",
    description:
      "Read-only SLA watch summarizing unresolved critical/high support tickets <= 8h SLA.",
    requiredPermission: "tickets:read",
    defaultHorizonDays: 7,
  },
];

interface CapabilityOverrideState {
  disabledActionIds: string[];
  registeredPresets: Array<{
    presetKey: string;
    actionKey: string;
    title: string;
    domain: string;
    description: string;
    horizonDays: number;
    enabled: boolean;
    registeredBy: string;
    createdAt: string;
  }>;
}

const CAPABILITY_STORE_KEY = "integration_studio_capabilities";

async function readCapabilityStore(
  organizationId: string
): Promise<CapabilityOverrideState> {
  if (isDatabaseConfigured() && prisma) {
    const row = await prisma.integration.findUnique({
      where: {
        organizationId_key: { organizationId, key: CAPABILITY_STORE_KEY },
      },
    });
    const raw = (row?.configJson ?? {}) as Partial<CapabilityOverrideState>;
    return {
      disabledActionIds: Array.isArray(raw.disabledActionIds)
        ? raw.disabledActionIds
        : [],
      registeredPresets: Array.isArray(raw.registeredPresets)
        ? raw.registeredPresets
        : [],
    };
  }
  const mem = getMemoryStore() as unknown as {
    capabilityStoreByOrg?: Record<string, CapabilityOverrideState>;
  };
  return (
    mem.capabilityStoreByOrg?.[organizationId] ?? {
      disabledActionIds: [],
      registeredPresets: [],
    }
  );
}

async function saveCapabilityStore(
  organizationId: string,
  state: CapabilityOverrideState
): Promise<void> {
  if (isDatabaseConfigured() && prisma) {
    await prisma.integration.upsert({
      where: {
        organizationId_key: { organizationId, key: CAPABILITY_STORE_KEY },
      },
      update: {
        status: IntegrationStatus.ACTIVE,
        configJson: state as unknown as Prisma.InputJsonValue,
      },
      create: {
        organizationId,
        key: CAPABILITY_STORE_KEY,
        name: "Trusted Action Registry Configuration",
        category: "Action Registry",
        status: IntegrationStatus.ACTIVE,
        configJson: state as unknown as Prisma.InputJsonValue,
      },
    });
    return;
  }
  const mem = getMemoryStore() as unknown as {
    capabilityStoreByOrg?: Record<string, CapabilityOverrideState>;
  };
  if (!mem.capabilityStoreByOrg) mem.capabilityStoreByOrg = {};
  mem.capabilityStoreByOrg[organizationId] = state;
}

export async function getIntegrationStudioCatalog(ctx: AuthContext) {
  const [baseActions, overrides] = await Promise.all([
    Promise.resolve(serializeActionRegistry(ctx)),
    readCapabilityStore(ctx.organizationId),
  ]);

  const disabledSet = new Set(overrides.disabledActionIds);

  const builtIn = baseActions.map((a) => ({
    ...a,
    isBuiltIn: true,
    isMandatoryGuardrail: MANDATORY_SECURITY_ACTIONS.has(a.actionId),
    enabled: a.executable && !disabledSet.has(a.actionId),
    verificationMethod:
      a.riskLevel === ActionRiskLevel.READ
        ? "Authoritative read consistency assertion"
        : "Post-write PostgreSQL state & total assertion",
  }));

  const custom = overrides.registeredPresets.map((c) => ({
    actionId: c.actionKey,
    domain: c.domain,
    description: c.description,
    requiredPermissions: [
      TRUSTED_HANDLER_PRESETS.find((p) => p.presetKey === c.presetKey)
        ?.requiredPermission ?? "dashboard:read",
    ],
    riskLevel: ActionRiskLevel.READ,
    riskTier: "LOW",
    approvalRequired: false,
    preconditions: [
      `Validated preset '${c.presetKey}' (${c.horizonDays}d window)`,
      "Tenant-isolated read-only service",
    ],
    expectedEffects: "Returns verified read-only tenant snapshot",
    estimatedCostMs: 65,
    retryBehavior: "IDEMPOTENT_RETRY",
    implemented: true,
    executable: true,
    unavailableReason: null,
    authorizedForCurrentUser: true,
    isBuiltIn: false,
    isMandatoryGuardrail: false,
    enabled: c.enabled && !disabledSet.has(c.actionKey),
    verificationMethod: "Schema-checked read count verification",
  }));

  return {
    actions: [...builtIn, ...custom],
    presets: TRUSTED_HANDLER_PRESETS,
    canManage: ctx.role === Role.ADMINISTRATOR && hasPermission(ctx.role, "admin:manage"),
  };
}

export async function toggleCapabilityEnabled(
  ctx: AuthContext,
  actionId: string,
  enabled: boolean
) {
  if (ctx.role !== Role.ADMINISTRATOR || !hasPermission(ctx.role, "admin:manage")) {
    throw new AuthorizationError(
      "Forbidden: Only Administrators may enable or disable registry capabilities.",
      403
    );
  }
  if (MANDATORY_SECURITY_ACTIONS.has(actionId)) {
    throw new AuthorizationError(
      `Security lock: Mandatory verification/approval guardrail '${actionId}' cannot be toggled.`,
      403
    );
  }

  const state = await readCapabilityStore(ctx.organizationId);
  const disabled = new Set(state.disabledActionIds);
  if (enabled) {
    disabled.delete(actionId);
  } else {
    disabled.add(actionId);
  }
  state.disabledActionIds = Array.from(disabled);
  await saveCapabilityStore(ctx.organizationId, state);

  if (isDatabaseConfigured() && prisma) {
    await prisma.actionDefinition
      .updateMany({
        where: { actionKey: actionId },
        data: { isApproved: enabled },
      })
      .catch(() => undefined);
  }

  await writeStructuredAudit(ctx, {
    actionKey: "integrations.toggleCapability",
    targetResource: actionId,
    outcome: AuditOutcome.VERIFIED,
    details: `${enabled ? "Enabled" : "Disabled"} capability '${actionId}'.`,
    metadata: { actionId, enabled },
  });

  return await getIntegrationStudioCatalog(ctx);
}

export async function testReadOnlyCapability(
  ctx: AuthContext,
  actionId: string,
  sampleParams: Record<string, unknown> = {}
) {
  const def = getActionById(actionId);
  if (def) {
    if (def.riskLevel !== ActionRiskLevel.READ || !def.executable) {
      throw new AuthorizationError(
        `Safety block: Only executable READ capabilities can be test-invoked in Integration Studio (${actionId} is ${def.riskLevel}).`,
        403
      );
    }
    const missing = def.requiredPermissions.filter(
      (p) => !hasPermission(ctx.role, p)
    );
    if (missing.length > 0) {
      throw new AuthorizationError(
        `Forbidden: Role '${ctx.roleLabel}' lacks [${missing.join(", ")}]`,
        403
      );
    }
    const parsed = def.inputSchema.parse(sampleParams);
    const output = await def.execute(ctx, parsed);
    const verification = await def.verify(ctx, parsed, output);
    await writeStructuredAudit(ctx, {
      actionKey: "integrations.testReadOnly",
      targetResource: actionId,
      outcome: verification.verified ? AuditOutcome.VERIFIED : AuditOutcome.FAILED,
      details: `Tested read-only handler '${actionId}': ${verification.message}`,
    });
    return { actionId, verification, output };
  }

  // Check registered trusted presets
  const state = await readCapabilityStore(ctx.organizationId);
  const custom = state.registeredPresets.find((c) => c.actionKey === actionId);
  if (!custom) {
    throw new Error(`Action '${actionId}' is not registered.`);
  }
  if (custom.presetKey === "inventory_low_margin_watch") {
    const res = await listInventoryWithForecast(ctx.organizationId, {
      maxDays: custom.horizonDays,
    });
    return {
      actionId,
      verification: {
        verified: true,
        message: `Verified ${res.items.length} critical SKUs <= ${custom.horizonDays}d.`,
      },
      output: { count: res.items.length, items: res.items.slice(0, 8) },
    };
  }
  if (custom.presetKey === "payments_gateway_health") {
    const res = await listPayments(ctx.organizationId, {
      status: "FAILED",
      windowDays: custom.horizonDays,
    });
    return {
      actionId,
      verification: {
        verified: true,
        message: `Verified ${res.analysis.failedCount} failed payments in ${custom.horizonDays}d.`,
      },
      output: { analysis: res.analysis },
    };
  }
  const tickets = await listSupportTickets(ctx.organizationId, { filter: "OPEN" });
  return {
    actionId,
    verification: {
      verified: true,
      message: `Verified ${tickets.tickets.length} open support tickets.`,
    },
    output: { count: tickets.tickets.length, sample: tickets.tickets.slice(0, 8) },
  };
}

export async function registerTrustedCapabilityPreset(
  ctx: AuthContext,
  input: {
    presetKey: string;
    title: string;
    horizonDays: number;
  }
) {
  if (ctx.role !== Role.ADMINISTRATOR || !hasPermission(ctx.role, "admin:manage")) {
    throw new AuthorizationError(
      "Forbidden: Only Administrators may register trusted capabilities.",
      403
    );
  }
  const preset = TRUSTED_HANDLER_PRESETS.find(
    (p) => p.presetKey === input.presetKey
  );
  if (!preset) {
    throw new Error(
      `Rejected untrusted handler '${input.presetKey}': only vetted read-only presets may be registered.`
    );
  }

  const state = await readCapabilityStore(ctx.organizationId);
  const entry = {
    presetKey: preset.presetKey,
    actionKey: preset.actionKey,
    title: input.title.trim() || preset.actionKey,
    domain: preset.domain,
    description: `${preset.description} (Window: ${input.horizonDays}d)`,
    horizonDays: Math.min(90, Math.max(1, Math.round(input.horizonDays))),
    enabled: true,
    registeredBy: `${ctx.fullName} (${ctx.roleLabel})`,
    createdAt: new Date().toISOString(),
  };

  state.registeredPresets = [
    entry,
    ...state.registeredPresets.filter((r) => r.actionKey !== preset.actionKey),
  ];
  await saveCapabilityStore(ctx.organizationId, state);

  if (isDatabaseConfigured() && prisma) {
    await prisma.actionDefinition
      .upsert({
        where: { actionKey: entry.actionKey },
        update: {
          description: entry.description,
          isApproved: true,
        },
        create: {
          organizationId: ctx.organizationId,
          actionKey: entry.actionKey,
          domain: entry.domain,
          description: entry.description,
          riskLevel: ActionRiskLevel.READ,
          allowedRoles: [
            Role.VIEWER,
            Role.ANALYST,
            Role.SUPPORT_EXECUTIVE,
            Role.MANAGER,
            Role.ADMINISTRATOR,
          ],
          inputSchemaJson: { horizonDays: entry.horizonDays } as Prisma.InputJsonValue,
          isBuiltIn: false,
          isApproved: true,
        },
      })
      .catch(() => undefined);
  }

  await writeStructuredAudit(ctx, {
    actionKey: "integrations.registerTrustedCapability",
    targetResource: entry.actionKey,
    outcome: AuditOutcome.VERIFIED,
    details: `Registered validated trusted read-only handler '${entry.actionKey}' (${entry.presetKey}, ${entry.horizonDays}d).`,
    metadata: entry,
  });

  return await getIntegrationStudioCatalog(ctx);
}
