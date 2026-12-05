"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Bell,
  Building2,
  ChevronRight,
  LogOut,
  Menu,
  Moon,
  PanelRight,
  Search,
  Shield,
  Sparkles,
  Sun,
  UserCircle2,
} from "lucide-react";
import { Sidebar } from "@/components/layout/sidebar";
import { CommandPalette } from "@/components/layout/command-palette";
import { ExecutionInspector } from "@/components/layout/execution-inspector";
import { ROUTE_TITLES } from "@/lib/navigation";
import { useAppStore } from "@/store/use-app-store";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

interface NotificationSummary {
  id: string;
  title: string;
  description: string;
  read: boolean;
  href: string;
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [quickIntent, setQuickIntent] = useState("");
  const [notifications, setNotifications] = useState<NotificationSummary[]>([]);

  const theme = useAppStore((s) => s.theme);
  const toggleTheme = useAppStore((s) => s.toggleTheme);
  const setMobileNavOpen = useAppStore((s) => s.setMobileNavOpen);
  const setCommandPaletteOpen = useAppStore((s) => s.setCommandPaletteOpen);
  const toggleInspector = useAppStore((s) => s.toggleInspector);
  const inspectorOpen = useAppStore((s) => s.inspectorOpen);
  const session = useAppStore((s) => s.session);
  const setSession = useAppStore((s) => s.setSession);
  const setActiveIntentPrompt = useAppStore((s) => s.setActiveIntentPrompt);

  useEffect(() => {
    let active = true;
    async function loadShellContext() {
      try {
        const res = await fetch("/api/auth/session", { cache: "no-store" });
        if (res.status === 401) {
          router.push(`/login?next=${encodeURIComponent(pathname)}`);
          return;
        }
        if (res.ok && active) {
          const data = await res.json();
          setSession(data);
        }

        const notifRes = await fetch("/api/notifications", { cache: "no-store" });
        if (notifRes.ok && active) {
          const notifData = await notifRes.json();
          setNotifications(notifData.notifications ?? []);
        }
      } catch {
        // Keep shell resilient if transient network error occurs
      }
    }
    loadShellContext();
    return () => {
      active = false;
    };
  }, [pathname, router, setSession]);

  const meta = ROUTE_TITLES[pathname] ?? {
    title: "Workspace",
    group: "IntentFlow OS",
  };

  const unreadCount = notifications.filter((n) => !n.read).length;

  const handleIntentSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickIntent.trim()) {
      router.push("/intent");
      return;
    }
    setActiveIntentPrompt(quickIntent.trim());
    setQuickIntent("");
    router.push("/intent");
  };

  const handleSwitchOrg = async (organizationId: string) => {
    const res = await fetch("/api/auth/session", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ organizationId }),
    });
    if (res.ok) {
      const updated = await res.json();
      setSession(updated);
      router.refresh();
      window.location.reload();
    }
  };

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    setSession(null);
    router.push("/login");
  };

  return (
    <div className="min-h-screen flex bg-[var(--bg-main)] text-[var(--text-primary)]">
      <Sidebar />

      <div className="flex flex-1 flex-col min-w-0 overflow-x-clip">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-main)]/95 px-4 backdrop-blur-sm">
          {/* Left: Mobile toggle + Breadcrumbs */}
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="flex lg:hidden h-8 w-8 items-center justify-center rounded-md border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              aria-label="Open menu"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="hidden sm:flex items-center gap-1.5 text-xs text-[var(--text-secondary)] truncate">
              <span>{meta.group}</span>
              <ChevronRight className="h-3.5 w-3.5 opacity-50" />
              <span className="font-medium text-[var(--text-primary)] truncate">
                {meta.title}
              </span>
            </div>
          </div>

          {/* Center: Global Intent Command Bar */}
          <form
            onSubmit={handleIntentSubmit}
            className="flex-1 max-w-lg hidden md:flex items-center gap-2 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 focus-within:border-[var(--accent-primary)]"
          >
            <Sparkles className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" />
            <input
              value={quickIntent}
              onChange={(e) => setQuickIntent(e.target.value)}
              aria-label="Global intent objective input"
              placeholder="Express an objective (e.g. investigate failed payments last 7 days)..."
              className="w-full bg-transparent text-xs text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setCommandPaletteOpen(true)}
              className="flex items-center gap-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-main)] px-1.5 py-0.5 text-[10px] font-mono text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              Ctrl+K
            </button>
          </form>

          {/* Right: Server-verified Controls */}
          <div className="flex items-center gap-1.5">
            <Button
              size="icon"
              variant="ghost"
              className="md:hidden"
              onClick={() => setCommandPaletteOpen(true)}
              aria-label="Search or command palette"
            >
              <Search className="h-4 w-4" />
            </Button>

            {/* Organization selector (verified memberships only) */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  size="sm"
                  variant="outline"
                  className="hidden sm:inline-flex h-8 gap-1.5 text-xs"
                >
                  <Building2 className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                  <span className="max-w-[150px] truncate">
                    {session?.organizationName ?? "Loading tenant..."}
                  </span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuLabel>Verified Tenant Memberships</DropdownMenuLabel>
                <DropdownMenuSeparator />
                {(session?.memberships ?? []).map((m) => (
                  <DropdownMenuItem
                    key={m.organizationId}
                    onClick={() => handleSwitchOrg(m.organizationId)}
                  >
                    <div className="flex flex-col">
                      <span className="font-medium">{m.organizationName}</span>
                      <span className="text-[10px] text-[var(--text-secondary)]">
                        Role: {m.roleLabel}
                      </span>
                    </div>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>

            {/* Notification center */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="icon" variant="ghost" className="relative" aria-label="Notifications">
                  <Bell className="h-4 w-4" />
                  {unreadCount > 0 && (
                    <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-[var(--accent-primary)]" />
                  )}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-80">
                <DropdownMenuLabel className="flex items-center justify-between">
                  <span>Notifications</span>
                  <Badge variant="default">{unreadCount} unread</Badge>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                {notifications.slice(0, 3).map((item) => (
                  <DropdownMenuItem
                    key={item.id}
                    onClick={() => router.push(item.href)}
                    className="flex-col items-start gap-0.5 py-2"
                  >
                    <span className="font-medium text-[var(--text-primary)]">
                      {item.title}
                    </span>
                    <span className="text-[11px] text-[var(--text-secondary)] line-clamp-2">
                      {item.description}
                    </span>
                  </DropdownMenuItem>
                ))}
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => router.push("/notifications")}>
                  View all notifications
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            {/* Theme switcher */}
            <Button
              size="icon"
              variant="ghost"
              onClick={toggleTheme}
              aria-label="Toggle theme"
            >
              {theme === "dark" ? (
                <Sun className="h-4 w-4" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </Button>

            {/* Execution Inspector toggle */}
            <Button
              size="icon"
              variant={inspectorOpen ? "secondary" : "ghost"}
              className="hidden xl:inline-flex"
              onClick={toggleInspector}
              aria-label="Toggle execution inspector"
              title="Toggle Execution Inspector"
            >
              <PanelRight className="h-4 w-4" />
            </Button>

            {/* Server-verified User Profile */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="sm" variant="ghost" className="h-8 gap-1.5 px-2">
                  <UserCircle2 className="h-4 w-4 text-[var(--accent-primary)]" />
                  <span className="hidden md:inline text-xs font-medium">
                    {session?.fullName ?? "Operator"}
                  </span>
                  {session?.roleLabel && (
                    <Badge variant="violet" className="hidden lg:inline-flex text-[10px]">
                      {session.roleLabel}
                    </Badge>
                  )}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-60">
                <DropdownMenuLabel>
                  <div>{session?.fullName ?? "Loading..."}</div>
                  <div className="font-normal text-[10px] text-[var(--text-secondary)]">
                    {session?.email}
                  </div>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem disabled>
                  <Shield className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                  <span>Server Role: {session?.roleLabel ?? "—"}</span>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link href="/login">Switch Account (/login)</Link>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={handleLogout} className="text-red-400">
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Sign Out</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        <main className="flex-1 p-4 md:p-6 max-w-[1600px] w-full mx-auto">
          {children}
        </main>
      </div>

      <ExecutionInspector />
      <CommandPalette />
    </div>
  );
}
