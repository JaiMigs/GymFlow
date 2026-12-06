"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Dumbbell,
  Eye,
  EyeOff,
  Lock,
  Shield,
  User,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { LoginResponseDTO } from "@/types/contracts";

type LoginMode = "member" | "admin";

interface LoginErrorResponse {
  error?: string;
  retryAfterSeconds?: number;
}

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = React.useState<LoginMode>("member");
  const [identifier, setIdentifier] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [showPassword, setShowPassword] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [cooldownSeconds, setCooldownSeconds] = React.useState(0);
  const [isSubmitting, setIsSubmitting] = React.useState(false);

  React.useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const timer = window.setInterval(() => {
      setCooldownSeconds((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownSeconds]);

  function handleModeChange(nextMode: string) {
    const typed = nextMode === "admin" ? "admin" : "member";
    setMode(typed);
    setIdentifier("");
    setError(null);
  }

  function handleIdentifierChange(e: React.ChangeEvent<HTMLInputElement>) {
    const val = e.target.value;
    setIdentifier(mode === "member" ? val.toUpperCase() : val);
    if (error) setError(null);
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (isSubmitting || cooldownSeconds > 0) return;

    const normalizedIdentifier =
      mode === "member" ? identifier.trim().toUpperCase() : identifier.trim();

    if (!normalizedIdentifier) {
      setError(
        mode === "member"
          ? "Please enter your Gym ID (e.g. GYM-0001)."
          : "Please enter your admin username."
      );
      return;
    }

    if (!password) {
      setError("Please enter your password.");
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          identifier: normalizedIdentifier,
          password,
        }),
      });

      if (response.ok) {
        const data = (await response.json()) as LoginResponseDTO;
        router.replace(data.redirectTo);
        router.refresh();
        return;
      }

      let body: LoginErrorResponse = {};
      try {
        body = (await response.json()) as LoginErrorResponse;
      } catch {
        body = {};
      }

      if (response.status === 429) {
        const headerRetry = Number.parseInt(
          response.headers.get("Retry-After") ?? "",
          10
        );
        const retrySecs =
          typeof body.retryAfterSeconds === "number" &&
          body.retryAfterSeconds > 0
            ? body.retryAfterSeconds
            : Number.isFinite(headerRetry) && headerRetry > 0
              ? headerRetry
              : 60;
        setCooldownSeconds(retrySecs);
        setError(
          body.error ??
            `Too many login attempts. Please wait ${retrySecs} seconds before trying again.`
        );
        return;
      }

      if (response.status === 403) {
        setError(
          body.error ?? "Account inactive — please contact the front desk."
        );
        return;
      }

      setError(body.error ?? "Invalid username or password.");
    } catch {
      setError("Network error. Please check your connection and try again.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <main className="min-h-screen flex flex-col items-center justify-center bg-slate-50 px-4 py-8">
      <div className="w-full max-w-md space-y-6">
        {/* Brand Emblem */}
        <div className="flex flex-col items-center text-center gap-2.5">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-900 text-emerald-400 shadow-sm">
            <Dumbbell className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
              GymFlow
            </h1>
            <p className="text-sm text-slate-600">
              Member &amp; Front-Desk Portal
            </p>
          </div>
        </div>

        <Card className="shadow-md border-slate-200">
          <CardHeader className="pb-4">
            <CardTitle>Sign In</CardTitle>
            <CardDescription>
              Select your portal role and enter your credentials.
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-5">
            <Tabs value={mode} onValueChange={handleModeChange}>
              <TabsList aria-label="Login account type">
                <TabsTrigger value="member">
                  <User className="h-4 w-4" />
                  <span>Member (Gym ID)</span>
                </TabsTrigger>
                <TabsTrigger value="admin">
                  <Shield className="h-4 w-4" />
                  <span>Admin</span>
                </TabsTrigger>
              </TabsList>
            </Tabs>

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-800"
              >
                <AlertCircle className="h-5 w-5 shrink-0 text-red-600 mt-0.5" />
                <div className="space-y-0.5">
                  <p className="font-medium leading-snug">{error}</p>
                  {cooldownSeconds > 0 && (
                    <p className="text-xs font-semibold tabular-nums text-red-700">
                      Try again in {cooldownSeconds}s
                    </p>
                  )}
                </div>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              <div className="space-y-1.5">
                <Label htmlFor="login-identifier">
                  {mode === "member" ? "Gym ID" : "Admin Username"}
                </Label>
                <Input
                  id="login-identifier"
                  name="identifier"
                  type="text"
                  autoComplete="username"
                  autoCapitalize={mode === "member" ? "characters" : "none"}
                  autoCorrect="off"
                  spellCheck={false}
                  placeholder={mode === "member" ? "GYM-0001" : "admin"}
                  value={identifier}
                  onChange={handleIdentifierChange}
                  disabled={isSubmitting}
                  className={
                    mode === "member"
                      ? "font-mono uppercase tracking-wider font-semibold"
                      : ""
                  }
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="login-password">Password</Label>
                <div className="relative">
                  <Input
                    id="login-password"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    placeholder="Enter your password"
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (error) setError(null);
                    }}
                    disabled={isSubmitting}
                    className="pr-12"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    className="absolute right-0.5 top-1/2 -translate-y-1/2 inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-slate-500 hover:text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 cursor-pointer"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>

              <Button
                type="submit"
                variant="primary"
                size="lg"
                disabled={isSubmitting || cooldownSeconds > 0}
                className="w-full mt-2"
              >
                <Lock className="h-4 w-4" />
                <span>
                  {isSubmitting
                    ? "Signing in..."
                    : cooldownSeconds > 0
                      ? `Locked (${cooldownSeconds}s)`
                      : mode === "member"
                        ? "Sign In to Member Portal"
                        : "Sign In as Admin"}
                </span>
              </Button>
            </form>

            <p className="text-center text-xs text-slate-500 pt-2 border-t border-slate-100 leading-relaxed">
              Need an account or password reset? Please visit or contact the
              gym front desk.
            </p>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
