"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Lock, Sparkles, UserCheck } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

const DEMO_ACCOUNTS = [
  { email: "ananya.rao@bharatmart.in", role: "Manager · BharatMart" },
  { email: "kavya.iyer@bharatmart.in", role: "Analyst · BharatMart" },
  { email: "vikram.nair@bharatmart.in", role: "Support Exec · BharatMart" },
  { email: "priya.sharma@bharatmart.in", role: "Viewer · BharatMart" },
  { email: "rohan.mehta@bharatmart.in", role: "Administrator · BharatMart" },
  { email: "siddharth.kulkarni@deccansupply.in", role: "Manager · Deccan Supply" },
];

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState(
    process.env.NODE_ENV !== "production" ? "ananya.rao@bharatmart.in" : ""
  );
  const [password, setPassword] = useState(
    process.env.NODE_ENV !== "production" ? "intentflow-demo" : ""
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Sign in failed");
        setLoading(false);
        return;
      }
      router.push("/dashboard");
      router.refresh();
    } catch {
      setError("Network error while signing in");
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-[var(--bg-main)] px-4 py-12">
      <Card className="w-full max-w-lg">
        <CardHeader className="space-y-2">
          <div className="flex items-center justify-between">
            <Link href="/" className="flex items-center gap-2">
              <div className="flex h-7 w-7 items-center justify-center rounded-md bg-[var(--accent-primary)] text-white">
                <Sparkles className="h-4 w-4" />
              </div>
              <span className="text-sm font-semibold">IntentFlow OS</span>
            </Link>
            <Badge variant="default" className="font-mono text-[10px]">
              Server RBAC Auth
            </Badge>
          </div>
          <CardTitle className="text-lg pt-1">Sign in to Workspace</CardTitle>
          <CardDescription>
            Authenticates against Supabase Auth in production, with signed HTTP-only session fallback in local development.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <form onSubmit={handleSignIn} className="space-y-4">
            {error && (
              <div className="rounded-md border border-red-500/40 bg-red-500/10 p-2.5 text-xs text-red-300">
                {error}
              </div>
            )}
            <div className="space-y-1.5">
              <label
                htmlFor="login-email"
                className="text-xs font-medium text-[var(--text-secondary)]"
              >
                Work Email
              </label>
              <Input
                id="login-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <label
                htmlFor="login-password"
                className="text-xs font-medium text-[var(--text-secondary)]"
              >
                Password
              </label>
              <Input
                id="login-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>
            <Button type="submit" className="w-full" disabled={loading}>
              <Lock className="h-3.5 w-3.5" />
              {loading ? "Signing in..." : "Sign In to Protected Workspace"}
              <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          </form>

          <div className="border-t border-[var(--border-subtle)] pt-4 space-y-2">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              <UserCheck className="h-3.5 w-3.5" />
              Seeded RBAC Demo Accounts (Click to select)
            </div>
            <div className="grid gap-1.5 sm:grid-cols-2">
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.email}
                  type="button"
                  onClick={() => setEmail(acc.email)}
                  className={`rounded-md border px-2.5 py-2 text-left text-[11px] transition-colors cursor-pointer ${
                    email === acc.email
                      ? "border-[var(--accent-primary)] bg-indigo-500/10 text-[var(--text-primary)]"
                      : "border-[var(--border-subtle)] bg-[var(--bg-main)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  <div className="font-medium truncate">{acc.role}</div>
                  <div className="font-mono text-[10px] truncate opacity-80">
                    {acc.email}
                  </div>
                </button>
              ))}
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
