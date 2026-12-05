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
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

export const SIDEBAR_NAV_GROUPS: NavGroup[] = [
  {
    label: "Overview",
    items: [
      { title: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
      { title: "Intent Command Center", href: "/intent", icon: Sparkles },
    ],
  },
  {
    label: "Business Operations",
    items: [
      { title: "Orders", href: "/orders", icon: ShoppingCart },
      { title: "Payments", href: "/payments", icon: CreditCard },
      { title: "Inventory", href: "/inventory", icon: Boxes },
      { title: "Suppliers", href: "/suppliers", icon: Truck },
      { title: "Purchase Orders", href: "/purchase-orders", icon: FileText },
      { title: "Customers", href: "/customers", icon: Users },
      { title: "Support Tickets", href: "/tickets", icon: Ticket },
    ],
  },
  {
    label: "Intelligence",
    items: [
      { title: "Workflow Studio", href: "/workflow-studio", icon: Workflow },
      { title: "Dynamic Workspace", href: "/workspace", icon: PanelsTopLeft },
      { title: "Reports", href: "/reports", icon: BarChart3 },
      { title: "Intent History", href: "/history", icon: History },
    ],
  },
  {
    label: "Governance",
    items: [
      { title: "Approval Center", href: "/approvals", icon: CheckSquare, badge: "3" },
      { title: "Audit Center", href: "/audit", icon: ShieldCheck },
      { title: "Security Center", href: "/security", icon: Lock },
    ],
  },
  {
    label: "Developer Tools",
    items: [
      { title: "Integration Studio", href: "/integrations", icon: Plug },
      { title: "Performance Lab", href: "/performance", icon: Gauge },
    ],
  },
  {
    label: "System",
    items: [
      { title: "Notifications", href: "/notifications", icon: Bell, badge: "4" },
      { title: "Settings", href: "/settings", icon: Settings },
      { title: "Help", href: "/help", icon: HelpCircle },
    ],
  },
];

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
