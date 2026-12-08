import { randomInt } from "node:crypto";
import { Router, json } from "express";
import { createClient } from "@supabase/supabase-js";
import { logError, logInfo } from "./log.js";
import { bearerToken, clientForCaller, publicConfig } from "./supabase.js";

export const adminUsersRouter = Router();
adminUsersRouter.use(json({ limit: "2kb" }));

const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;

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

/**
 * POST /api/admin/users  { email }
 * Service-role use 1 of 3 (login creation). Only a signed-in Admin who passed the two-step check can call it.
 * It creates the sign-in only. Role and access are saved afterwards by the database function admin_save_user_access,
 * under the Admin's own permissions. The temporary password is returned once and never stored or logged.
 */
adminUsersRouter.post("/", async (req, res) => {
  const cfg = publicConfig();
  const serviceKey = process.env.SUPABASE_SECRET_KEY;
  if (!cfg || !serviceKey) return void res.status(503).json({ error: "Creating logins is not set up yet. Ask the app owner to add the service key." });
  const token = bearerToken(req.headers.authorization);
  if (!token) return void res.status(401).json({ error: "Your sign-in has expired. Sign in again." });
  const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
  if (!EMAIL.test(email)) return void res.status(400).json({ error: "Enter a valid email address." });

  try {
    const caller = clientForCaller(cfg, token);
    const { data: u, error: uErr } = await caller.auth.getUser(token);
    if (uErr || !u.user) return void res.status(401).json({ error: "Your sign-in has expired. Sign in again." });
    const { data: me, error: meErr } = await caller.from("app_users").select("role,active,must_change_password").eq("id", u.user.id).maybeSingle();
    if (meErr) throw new Error(`caller read: ${meErr.message}`);
    if (!me || me.role !== "admin" || !me.active) return void res.status(403).json({ error: "Only an Admin can create logins." });
    if (aalOf(token) !== "aal2") return void res.status(403).json({ error: "Finish the two-step check first." });

    const admin = createClient(cfg.url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const password = tempPassword();
    const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
    if (error) {
      if (/already|registered|exists/i.test(error.message)) return void res.status(409).json({ error: "A login with that email already exists." });
      throw new Error(`createUser: ${error.message}`);
    }
    logInfo("admin.users", `login created by admin ${u.user.id.slice(0, 8)} for new user ${data.user.id.slice(0, 8)}`);
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, email, temporaryPassword: password });
  } catch (err) {
    logError("admin.users", err);
    res.status(500).json({ error: "The login could not be created. Try again." });
  }
});
