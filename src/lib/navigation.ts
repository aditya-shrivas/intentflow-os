import type { LucideIcon } from "lucide-react";
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Bell,
  Boxes,
  CheckSquare,
  CreditCard,
  FileText,
  FlaskConical,
  Gauge,
  HelpCircle,
  History,
  LayoutDashboard,
  Lock,
  PanelsTopLeft,
  Plug,
  Settings,
  ShieldCheck,
  ShoppingCart,
  Sparkles,
  Ticket,
  Truck,
  Users,
  Workflow,
} from "lucide-react";

export interface NavItem {
  title: string;
  href: string;
  icon: LucideIcon;
  badge?: string;
  requiredPermission?: string;
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

export const SIDEBAR_NAV_GROUPS: NavGroup[] = [
  {
    label: "Overview",
    items: [
      { title: "Dashboard", href: "/dashboard", icon: LayoutDashboard, requiredPermission: "dashboard:read" },
      { title: "Intent Command Center", href: "/intent", icon: Sparkles, requiredPermission: "dashboard:read" },
    ],
  },
  {
    label: "Business Operations",
    items: [
      { title: "Orders", href: "/orders", icon: ShoppingCart, requiredPermission: "orders:read" },
      { title: "Payments", href: "/payments", icon: CreditCard, requiredPermission: "payments:read" },
      { title: "Inventory", href: "/inventory", icon: Boxes, requiredPermission: "inventory:read" },
      { title: "Suppliers", href: "/suppliers", icon: Truck, requiredPermission: "suppliers:read" },
      { title: "Purchase Orders", href: "/purchase-orders", icon: FileText, requiredPermission: "purchase_orders:read" },
      { title: "Customers", href: "/customers", icon: Users, requiredPermission: "customers:read" },
      { title: "Support Tickets", href: "/tickets", icon: Ticket, requiredPermission: "tickets:read" },
    ],
  },
  {
    label: "Intelligence",
    items: [
      { title: "Workflow Studio", href: "/workflow-studio", icon: Workflow, requiredPermission: "dashboard:read" },
      { title: "What-If Simulator", href: "/simulator", icon: FlaskConical, requiredPermission: "dashboard:read" },
      { title: "Dynamic Workspace", href: "/workspace", icon: PanelsTopLeft, requiredPermission: "dashboard:read" },
      { title: "Reports", href: "/reports", icon: BarChart3, requiredPermission: "reports:read" },
      { title: "Intent History", href: "/history", icon: History, requiredPermission: "dashboard:read" },
    ],
  },
  {
    label: "Governance",
    items: [
      { title: "Approval Center", href: "/approvals", icon: CheckSquare, badge: "3", requiredPermission: "purchase_orders:approve" },
      { title: "Audit Center", href: "/audit", icon: ShieldCheck, requiredPermission: "dashboard:read" },
      { title: "Security Center", href: "/security", icon: Lock, requiredPermission: "dashboard:read" },
    ],
  },
  {
    label: "Developer Tools",
    items: [
      { title: "Integration Studio", href: "/integrations", icon: Plug, requiredPermission: "admin:manage" },
      { title: "Performance Lab", href: "/performance", icon: Gauge, requiredPermission: "dashboard:read" },
    ],
  },
  {
    label: "System",
    items: [
      { title: "Notifications", href: "/notifications", icon: Bell, badge: "4", requiredPermission: "notifications:read" },
      { title: "Settings", href: "/settings", icon: Settings, requiredPermission: "dashboard:read" },
      { title: "Help", href: "/help", icon: HelpCircle, requiredPermission: "dashboard:read" },
    ],
  },
];

export function getAuthorizedNavRoutes(permissions?: string[]) {
  const permSet = permissions && permissions.length > 0 ? new Set(permissions) : null;
  return SIDEBAR_NAV_GROUPS.flatMap((group) =>
    group.items
      .filter((item) =>
        !item.requiredPermission || !permSet ? true : permSet.has(item.requiredPermission)
      )
      .map((item) => ({ ...item, group: group.label }))
  );
}

export const ROUTE_TITLES: Record<string, { title: string; group: string }> = {
  "/dashboard": { title: "Enterprise Dashboard", group: "Overview" },
  "/intent": { title: "Intent Command Center", group: "Overview" },
  "/orders": { title: "Orders Management", group: "Business Operations" },
  "/payments": { title: "Payment Investigation", group: "Business Operations" },
  "/inventory": { title: "Inventory & Forecasting", group: "Business Operations" },
  "/suppliers": { title: "Supplier Comparison", group: "Business Operations" },
  "/purchase-orders": { title: "Purchase Orders", group: "Business Operations" },
  "/customers": { title: "Customers", group: "Business Operations" },
  "/tickets": { title: "Support Tickets", group: "Business Operations" },
  "/workflow-studio": { title: "Visual Workflow Studio", group: "Intelligence" },
  "/simulator": { title: "What-If Simulation Center", group: "Intelligence" },
  "/workspace": { title: "Dynamic Workspace", group: "Intelligence" },
  "/reports": { title: "Reports", group: "Intelligence" },
  "/history": { title: "Intent History", group: "Intelligence" },
  "/approvals": { title: "Approval Center", group: "Governance" },
  "/audit": { title: "Persistent Audit Center", group: "Governance" },
  "/security": { title: "Security Center", group: "Governance" },
  "/integrations": { title: "Integration Studio", group: "Developer Tools" },
  "/performance": { title: "Performance Lab", group: "Developer Tools" },
  "/notifications": { title: "Notifications", group: "System" },
  "/settings": { title: "Settings", group: "System" },
  "/help": { title: "Help & Documentation", group: "System" },
};

export const EXTRA_ICONS = {
  Activity,
  AlertTriangle,
};
