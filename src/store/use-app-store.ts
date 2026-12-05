"use client";

import { create } from "zustand";

export type AppRole =
  | "Viewer"
  | "Analyst"
  | "Support Executive"
  | "Manager"
  | "Administrator";

export interface InspectorStep {
  id: string;
  label: string;
  actionId: string;
  status: "completed" | "running" | "pending" | "blocked" | "recovered";
  durationMs?: number;
  note?: string;
}

export type PreferredIntentLanguage = "auto" | "en" | "hi" | "mr";

export interface ClientSession {
  userId: string;
  email: string;
  fullName: string;
  organizationId: string;
  organizationName: string;
  role: string;
  roleLabel: AppRole;
  permissions?: string[];
  authMode: "supabase" | "local-session";
  dataSource: "database" | "local-seeded-fallback";
  memberships: Array<{
    organizationId: string;
    organizationName: string;
    role: string;
    roleLabel: AppRole;
    isDefault: boolean;
  }>;
}

interface AppState {
  theme: "dark" | "light";
  toggleTheme: () => void;
  setTheme: (theme: "dark" | "light") => void;

  sidebarCollapsed: boolean;
  setSidebarCollapsed: (collapsed: boolean) => void;
  toggleSidebar: () => void;

  mobileNavOpen: boolean;
  setMobileNavOpen: (open: boolean) => void;

  commandPaletteOpen: boolean;
  setCommandPaletteOpen: (open: boolean) => void;

  inspectorOpen: boolean;
  setInspectorOpen: (open: boolean) => void;
  toggleInspector: () => void;

  session: ClientSession | null;
  setSession: (session: ClientSession | null) => void;

  selectedInventoryIds: string[];
  toggleInventorySelection: (id: string) => void;
  setSelectedInventoryIds: (ids: string[]) => void;

  activeIntentPrompt: string;
  setActiveIntentPrompt: (prompt: string) => void;

  activeFilters: Record<string, string | number | boolean | null>;
  setActiveFilters: (filters: Record<string, string | number | boolean | null>) => void;

  lastIntentId: string | null;
  setLastIntentId: (id: string | null) => void;

  activeWorkflowId: string | null;
  setActiveWorkflowId: (id: string | null) => void;

  preferredLanguage: PreferredIntentLanguage;
  setPreferredLanguage: (lang: PreferredIntentLanguage) => void;

  inspectorRunTitle: string;
  inspectorSteps: InspectorStep[];
  setInspectorRun: (title: string, steps: InspectorStep[]) => void;
}

const DEFAULT_INSPECTOR_STEPS: InspectorStep[] = [
  {
    id: "step-1",
    label: "Parse Objective & Context",
    actionId: "intent.parse",
    status: "completed",
    durationMs: 140,
    note: "Structured intent: investigate_failed_payments (window=7d)",
  },
  {
    id: "step-2",
    label: "Optimize DAG & Check RBAC",
    actionId: "planner.optimize",
    status: "completed",
    durationMs: 38,
    note: "Pruned 2 redundant queries → 4-step shortest valid DAG",
  },
  {
    id: "step-3",
    label: "Fetch Failed Payments (7d)",
    actionId: "payments.queryFailed",
    status: "completed",
    durationMs: 92,
    note: "Retrieved INR payment records across Razorpay/Cashfree/PayU/UPI",
  },
  {
    id: "step-4",
    label: "Generate & Verify Report",
    actionId: "reports.createPaymentAudit",
    status: "completed",
    durationMs: 115,
    note: "Independent state verification confirmed report persistence",
  },
];

export const useAppStore = create<AppState>((set) => ({
  theme: "dark",
  toggleTheme: () =>
    set((state) => ({ theme: state.theme === "dark" ? "light" : "dark" })),
  setTheme: (theme) => set({ theme }),

  sidebarCollapsed: false,
  setSidebarCollapsed: (sidebarCollapsed) => set({ sidebarCollapsed }),
  toggleSidebar: () =>
    set((state) => ({ sidebarCollapsed: !state.sidebarCollapsed })),

  mobileNavOpen: false,
  setMobileNavOpen: (mobileNavOpen) => set({ mobileNavOpen }),

  commandPaletteOpen: false,
  setCommandPaletteOpen: (commandPaletteOpen) => set({ commandPaletteOpen }),

  inspectorOpen: false,
  setInspectorOpen: (inspectorOpen) => set({ inspectorOpen }),
  toggleInspector: () =>
    set((state) => ({ inspectorOpen: !state.inspectorOpen })),

  session: null,
  setSession: (session) => set({ session }),

  selectedInventoryIds: [],
  toggleInventorySelection: (id) =>
    set((state) => ({
      selectedInventoryIds: state.selectedInventoryIds.includes(id)
        ? state.selectedInventoryIds.filter((item) => item !== id)
        : [...state.selectedInventoryIds, id],
    })),
  setSelectedInventoryIds: (selectedInventoryIds) =>
    set({ selectedInventoryIds }),

  activeIntentPrompt:
    "Analyze failed payments from the last seven days and identify common causes.",
  setActiveIntentPrompt: (activeIntentPrompt) => set({ activeIntentPrompt }),

  activeFilters: {},
  setActiveFilters: (activeFilters) => set({ activeFilters }),

  lastIntentId: null,
  setLastIntentId: (lastIntentId) => set({ lastIntentId }),

  activeWorkflowId: null,
  setActiveWorkflowId: (activeWorkflowId) => set({ activeWorkflowId }),

  preferredLanguage: "auto",
  setPreferredLanguage: (preferredLanguage) => set({ preferredLanguage }),

  inspectorRunTitle: "WF-9042 · Payment Failure Investigation",
  inspectorSteps: DEFAULT_INSPECTOR_STEPS,
  setInspectorRun: (inspectorRunTitle, inspectorSteps) =>
    set({ inspectorRunTitle, inspectorSteps }),
}));
