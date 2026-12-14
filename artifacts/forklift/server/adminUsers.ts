import { randomInt } from "node:crypto";
import { Router, json } from "express";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { logError, logInfo } from "./log.js";
import { bearerToken, clientForCaller, publicConfig } from "./supabase.js";

export const adminUsersRouter = Router();
adminUsersRouter.use(json({ limit: "2kb" }));

const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function tempPassword(): string {
  const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ", lower = "abcdefghijkmnopqrstuvwxyz", digit = "23456789", sym = "#$%&*?";
  const all = upper + lower + digit + sym;
  const pick = (s: string) => s[randomInt(s.length)]!;
  const chars = [pick(upper), pick(upper), pick(lower), pick(lower), pick(digit), pick(digit), pick(sym)];
  while (chars.length < 16) chars.push(pick(all));
  for (let i = chars.length - 1; i > 0; i--) { const j = randomInt(i + 1); [chars[i], chars[j]] = [chars[j]!, chars[i]!]; }
  return chars.join("");
}

function aalOf(token: string): string | null {
  try { return (JSON.parse(Buffer.from(token.split(".")[1]!, "base64url").toString()) as { aal?: string }).aal ?? null; } catch { return null; }
}

type AdminAuthOk = { userId: string; isSuperAdmin: boolean; admin: SupabaseClient };
type AdminAuthResult = AdminAuthOk | { error: { status: number; message: string } };

async function requireAdminAal2(req: { headers: { authorization?: string } }): Promise<AdminAuthResult> {
  const cfg = publicConfig();
  const serviceKey = process.env.SUPABASE_SECRET_KEY;
  if (!cfg || !serviceKey) {
    return { error: { status: 503, message: "Managing logins is not set up yet. Ask the app owner to add the service key." } };
  }
  const token = bearerToken(req.headers.authorization);
  if (!token) return { error: { status: 401, message: "Your sign-in has expired. Sign in again." } };

  const caller = clientForCaller(cfg, token);
  const { data: u, error: uErr } = await caller.auth.getUser(token);
  if (uErr || !u.user) return { error: { status: 401, message: "Your sign-in has expired. Sign in again." } };
  const { data: me, error: meErr } = await caller.from("app_users").select("role,active,is_super_admin").eq("id", u.user.id).maybeSingle();
  if (meErr) throw new Error(`caller read: ${meErr.message}`);
  if (!me || me.role !== "admin" || !me.active) return { error: { status: 403, message: "Only an Admin can manage logins." } };
  if (aalOf(token) !== "aal2") return { error: { status: 403, message: "Finish the two-step check first." } };

  const admin = createClient(cfg.url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  return { userId: u.user.id, isSuperAdmin: Boolean(me.is_super_admin), admin };
}

/**
 * POST /api/admin/users  { email }
 * Service-role use 1 of 3 (login creation & recovery). Only a signed-in Super Admin with aal2 MFA can call it.
 * If an orphaned auth.users login exists with no app_users row, it recovers that login with a fresh temporary
 * password so the caller can immediately finish saving app_users + user_access.
 */
adminUsersRouter.post("/", async (req, res) => {
  const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
  if (!EMAIL.test(email)) return void res.status(400).json({ error: "Enter a valid email address." });

  try {
    const auth = await requireAdminAal2(req);
    if ("error" in auth) return void res.status(auth.error.status).json({ error: auth.error.message });

    const password = tempPassword();
    const { data, error } = await auth.admin.auth.admin.createUser({ email, password, email_confirm: true });
    if (error) {
      if (/already|registered|exists/i.test(error.message)) {
        // Check whether this email is an orphaned auth.users login with no app_users row
        const { data: existingApp } = await auth.admin
          .from("app_users")
          .select("id")
          .ilike("email", email)
          .maybeSingle();
        if (existingApp) {
          return void res.status(409).json({ error: "A login with that email already exists." });
        }
        const { data: listed } = await auth.admin.auth.admin.listUsers({ perPage: 1000 });
        const usersList = (listed?.users ?? []) as Array<{ id: string; email?: string }>;
        const orphan = usersList.find((u) => u.email?.toLowerCase() === email);
        if (!orphan) {
          return void res.status(409).json({ error: "A login with that email already exists." });
        }
        const { error: updErr } = await auth.admin.auth.admin.updateUserById(orphan.id, { password, email_confirm: true });
        if (updErr) throw new Error(`recoverUser: ${updErr.message}`);
        logInfo("admin.users", `orphaned login recovered by admin ${auth.userId.slice(0, 8)} for user ${orphan.id.slice(0, 8)}`);
        res.setHeader("Cache-Control", "no-store");
        return void res.json({ ok: true, email, temporaryPassword: password, recovered: true });
      }
      throw new Error(`createUser: ${error.message}`);
    }

    logInfo("admin.users", `login created by admin ${auth.userId.slice(0, 8)} for new user ${data.user.id.slice(0, 8)}`);
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, email, temporaryPassword: password, recovered: false });
  } catch (err) {
    logError("admin.users", err);
    res.status(500).json({ error: "The login could not be created. Try again." });
  }
});

/**
 * POST /api/admin/users/:id/reset-password
 * Generates a fresh 16-char temporary password and sets must_change_password = true.
 */
adminUsersRouter.post("/:id/reset-password", async (req, res) => {
  const targetId = String(req.params.id ?? "").trim();
  if (!UUID.test(targetId)) return void res.status(400).json({ error: "Invalid user ID." });

  try {
    const auth = await requireAdminAal2(req);
    if ("error" in auth) return void res.status(auth.error.status).json({ error: auth.error.message });
    if (targetId === auth.userId) {
      return void res.status(400).json({ error: "Use your Account menu to change your own password." });
    }

    const { data: target, error: tErr } = await auth.admin
      .from("app_users")
      .select("id,email,is_super_admin")
      .eq("id", targetId)
      .maybeSingle();
    if (tErr || !target) return void res.status(404).json({ error: "User not found." });
    if (target.is_super_admin && !auth.isSuperAdmin) {
      return void res.status(403).json({ error: "Only a Super Admin can reset a Super Admin account." });
    }

    const password = tempPassword();
    const { error: updErr } = await auth.admin.auth.admin.updateUserById(targetId, { password, email_confirm: true });
    if (updErr) throw new Error(`resetPassword: ${updErr.message}`);

    await auth.admin.from("app_users").update({ must_change_password: true }).eq("id", targetId);
    logInfo("admin.users", `password reset by admin ${auth.userId.slice(0, 8)} for user ${targetId.slice(0, 8)}`);
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, email: target.email, temporaryPassword: password });
  } catch (err) {
    logError("admin.users.reset-password", err);
    res.status(500).json({ error: "Could not reset the password. Try again." });
  }
});

/**
 * POST /api/admin/users/:id/reset-mfa
 * Removes enrolled TOTP factors for a user so they can re-enroll two-step sign-in on next login.
 */
adminUsersRouter.post("/:id/reset-mfa", async (req, res) => {
  const targetId = String(req.params.id ?? "").trim();
  if (!UUID.test(targetId)) return void res.status(400).json({ error: "Invalid user ID." });

  try {
    const auth = await requireAdminAal2(req);
    if ("error" in auth) return void res.status(auth.error.status).json({ error: auth.error.message });
    if (targetId === auth.userId) {
      return void res.status(400).json({ error: "You cannot reset your own two-step sign-in." });
    }
    const { data: target, error: tErr } = await auth.admin
      .from("app_users")
      .select("id,is_super_admin")
      .eq("id", targetId)
      .maybeSingle();
    if (tErr || !target) return void res.status(404).json({ error: "User not found." });
    if (target.is_super_admin && !auth.isSuperAdmin) {
      return void res.status(403).json({ error: "Only a Super Admin can reset two-step sign-in for a Super Admin." });
    }

    const { data: list, error: lErr } = await auth.admin.auth.admin.mfa.listFactors({ userId: targetId });
    if (lErr) throw new Error(`listFactors: ${lErr.message}`);
    const factors = list?.factors ?? [];
    for (const f of factors) {
      const { error: dErr } = await auth.admin.auth.admin.mfa.deleteFactor({ id: f.id, userId: targetId });
      if (dErr) throw new Error(`deleteFactor: ${dErr.message}`);
    }
    logInfo("admin.users", `MFA reset (${factors.length} factors) by admin ${auth.userId.slice(0, 8)} for user ${targetId.slice(0, 8)}`);
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, removed: factors.length });
  } catch (err) {
    logError("admin.users.reset-mfa", err);
    res.status(500).json({ error: "Could not reset two-step sign-in. Try again." });
  }
});
