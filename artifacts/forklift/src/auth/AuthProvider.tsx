import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { AppSettingsRow, AppUsersRow } from "@/data/database.types";
import { logEvent, reportError } from "@/lib/errors";
import { supabase } from "@/lib/supabase";
import { makeCan, type Level, type Role } from "./permissions";

export interface PasswordStatus {
  must_change: boolean;
  expired: boolean;
  days_left: number | null;
  warn_days: number;
}

export type AuthState =
  | { phase: "loading" }
  | { phase: "signed-out" }
  | { phase: "mfa-enroll" }
  | { phase: "mfa-challenge"; factorId: string }
  | { phase: "must-change"; reason: "must_change" | "expired" | "recovery" }
  | { phase: "ready" };

interface AuthContextValue {
  state: AuthState;
  notice: string | null;
  profile: AppUsersRow | null;
  settings: AppSettingsRow | null;
  passwordStatus: PasswordStatus | null;
  role: Role | null;
  isSuperAdmin: boolean;
  can: (key: string) => Level;
  signIn: (email: string, password: string) => Promise<string | null>;
  signOut: (opts?: { idle?: boolean; notice?: string }) => Promise<void>;
  refresh: () => Promise<void>;
  afterSecondStep: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}

const BAD_LOGIN = "Email or password is not right.";

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [state, setState] = useState<AuthState>({ phase: "loading" });
  const [notice, setNotice] = useState<string | null>(null);
  const [profile, setProfile] = useState<AppUsersRow | null>(null);
  const [settings, setSettings] = useState<AppSettingsRow | null>(null);
  const [passwordStatus, setPasswordStatus] = useState<PasswordStatus | null>(null);
  const recovery = useRef(false);
  const running = useRef(false);

  const clearData = useCallback(() => {
    setProfile(null);
    setSettings(null);
    setPasswordStatus(null);
    queryClient.clear();
  }, [queryClient]);

  const forceSignOut = useCallback(
    async (message: string) => {
      await supabase().auth.signOut();
      clearData();
      setNotice(message);
      setState({ phase: "signed-out" });
    },
    [clearData],
  );

  /** Works out what the signed-in person must do next. No business data is read until the session is fully allowed in. */
  const bootstrap = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    try {
      const sb = supabase();
      const { data: sess } = await sb.auth.getSession();
      if (!sess.session) {
        clearData();
        setState({ phase: "signed-out" });
        return;
      }
      const uid = sess.session.user.id;

      const { data: user, error: userErr } = await sb.from("app_users").select("*").eq("id", uid).maybeSingle();
      if (userErr) {
        reportError("auth.load app user", userErr);
        await forceSignOut("We could not load your login. Try again in a moment.");
        return;
      }
      if (!user || !user.active) {
        await forceSignOut("Your login is not set up or is turned off. Ask an Admin for help.");
        return;
      }
      setProfile(user as AppUsersRow);

      if (user.role === "admin") {
        const aal = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
        if (aal.error) {
          reportError("auth.assurance level", aal.error);
          await forceSignOut("We could not check your two-step sign-in. Try again.");
          return;
        }
        if (aal.data.currentLevel !== "aal2") {
          const factors = await sb.auth.mfa.listFactors();
          if (factors.error) {
            reportError("auth.list factors", factors.error);
            await forceSignOut("We could not check your two-step sign-in. Try again.");
            return;
          }
          const totp = factors.data.totp[0];
          setState(totp ? { phase: "mfa-challenge", factorId: totp.id } : { phase: "mfa-enroll" });
          return;
        }
      }

      const ps = await sb.rpc("password_status");
      if (ps.error) {
        reportError("auth.password_status", ps.error);
        await forceSignOut("We could not check your password. Try again.");
        return;
      }
      const status = (Array.isArray(ps.data) ? ps.data[0] : ps.data) as PasswordStatus | undefined;
      if (status) setPasswordStatus(status);
      if (recovery.current) {
        setState({ phase: "must-change", reason: "recovery" });
        return;
      }
      if (status?.must_change || status?.expired) {
        setState({ phase: "must-change", reason: status.expired && !status.must_change ? "expired" : "must_change" });
        return;
      }

      const { data: appSettings, error: setErr } = await sb.from("app_settings").select("*").eq("id", 1).maybeSingle();
      if (setErr || !appSettings) {
        reportError("auth.load settings", setErr ?? "no settings row");
        await forceSignOut("We could not load the app settings. Try again.");
        return;
      }
      setSettings(appSettings as AppSettingsRow);
      setNotice(null);
      setState({ phase: "ready" });
    } finally {
      running.current = false;
    }
  }, [clearData, forceSignOut]);

  useEffect(() => {
    void bootstrap();
    const { data: sub } = supabase().auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY") {
        recovery.current = true;
        setTimeout(() => void bootstrap(), 0);
      } else if (event === "SIGNED_OUT") {
        clearData();
        setState((s) => (s.phase === "signed-out" ? s : { phase: "signed-out" }));
      }
    });
    return () => sub.subscription.unsubscribe();
  }, [bootstrap, clearData]);

  const signIn = useCallback(
    async (email: string, password: string) => {
      setNotice(null);
      const { error } = await supabase().auth.signInWithPassword({ email: email.trim(), password });
      if (error) {
        if (error.status && error.status >= 500) reportError("auth.sign in", error);
        return error.status && error.status >= 500 ? "Sign-in is not working right now. Try again soon." : BAD_LOGIN;
      }
      await logEvent("Signed in");
      setState({ phase: "loading" });
      await bootstrap();
      return null;
    },
    [bootstrap],
  );

  const signOut = useCallback(
    async (opts?: { idle?: boolean; notice?: string }) => {
      await logEvent(opts?.idle ? "Signed out after 30 minutes idle" : "Signed out");
      await supabase().auth.signOut();
      recovery.current = false;
      clearData();
      setNotice(opts?.notice ?? (opts?.idle ? "You were signed out after 30 minutes without activity." : null));
      setState({ phase: "signed-out" });
    },
    [clearData],
  );

  const afterSecondStep = useCallback(async () => {
    await logEvent("Two-step sign-in");
    setState({ phase: "loading" });
    await bootstrap();
  }, [bootstrap]);

  const refresh = useCallback(async () => {
    recovery.current = false;
    setState({ phase: "loading" });
    await bootstrap();
  }, [bootstrap]);

  const role = (profile?.role as Role | undefined) ?? null;
  const isSuperAdmin = Boolean(role === "admin" && profile?.is_super_admin);
  const can = useMemo(() => (role ? makeCan(role, settings?.role_perms ?? null) : () => 0 as Level), [role, settings]);

  const value: AuthContextValue = { state, notice, profile, settings, passwordStatus, role, isSuperAdmin, can, signIn, signOut, refresh, afterSecondStep };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
