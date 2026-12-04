import { Router, json } from "express";
import { checkPassword, type PasswordContext } from "../shared/passwordRules.js";
import { logError } from "./log.js";
import { bearerToken, clientForCaller, publicConfig } from "./supabase.js";

export const accountRouter = Router();
accountRouter.use(json({ limit: "4kb" }));

const PLAIN = {
  signIn: "Your sign-in has expired. Sign in again.",
  weak: "That password does not meet the rules. Check the list and try again.",
  reused: "You used that password before. Pick a new one.",
  generic: "The password could not be changed. Try again, or ask an Admin for help.",
};

/**
 * POST /api/account/password
 * Checks every password rule on the server (defect D4), checks reuse as the caller,
 * then changes the password with the caller's own session. The service role key is not used.
 */
accountRouter.post("/password", async (req, res) => {
  const cfg = publicConfig();
  if (!cfg) return void res.status(503).json({ error: "The app is not connected yet." });
  const token = bearerToken(req.headers.authorization);
  const password = typeof req.body?.password === "string" ? (req.body.password as string) : "";
  if (!token) return void res.status(401).json({ error: PLAIN.signIn });
  if (!password || password.length > 200) return void res.status(400).json({ error: PLAIN.weak });

  try {
    const db = clientForCaller(cfg, token);
    const { data: userData, error: userErr } = await db.auth.getUser(token);
    if (userErr || !userData.user) return void res.status(401).json({ error: PLAIN.signIn });
    const uid = userData.user.id;

    const { data: profile, error: profErr } = await db.from("app_users").select("full_name,email,active").eq("id", uid).maybeSingle();
    if (profErr) throw new Error(`profile read: ${profErr.message}`);
    if (!profile || !profile.active) return void res.status(403).json({ error: "Your login is not active." });

    // Account names come from the database (R-327). The helper function works even while the user must change their password.
    let blocked: string[] = [];
    const viaRpc = await db.rpc("blocked_password_words");
    if (!viaRpc.error && Array.isArray(viaRpc.data)) {
      blocked = viaRpc.data as string[];
    } else {
      const viaTable = await db.from("clients").select("name");
      if (viaTable.error) logError("account.password", `could not read account names: ${viaTable.error.message}`);
      else blocked = (viaTable.data ?? []).map((r: { name: string }) => r.name);
    }

    const ctx: PasswordContext = { fullName: profile.full_name ?? "", email: profile.email ?? userData.user.email ?? "", blockedWords: blocked };
    if (checkPassword(password, ctx).some((r) => !r.ok)) return void res.status(422).json({ error: PLAIN.weak });

    const reuse = await db.rpc("password_reuse_ok", { p_new: password });
    if (reuse.error) {
      logError("account.password", `password_reuse_ok: ${reuse.error.message}`);
      return void res.status(429).json({ error: reuse.error.message.includes("Too many") ? reuse.error.message : PLAIN.generic });
    }
    if (reuse.data === false) return void res.status(409).json({ error: PLAIN.reused });

    const update = await fetch(`${cfg.url}/auth/v1/user`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", apikey: cfg.publishableKey, Authorization: `Bearer ${token}` },
      body: JSON.stringify({ password }),
    });
    if (!update.ok) {
      const detail = await update.text().catch(() => "");
      logError("account.password", `auth update ${update.status}: ${detail.slice(0, 300)}`);
      const msg = update.status === 422 && /weak|least|characters/i.test(detail) ? PLAIN.weak : update.status === 401 || update.status === 403 ? PLAIN.signIn : PLAIN.generic;
      return void res.status(update.status === 422 ? 422 : 502).json({ error: msg });
    }

    const done = await db.rpc("password_changed");
    if (done.error) logError("account.password", `password_changed: ${done.error.message}`);
    res.json({ ok: true });
  } catch (err) {
    logError("account.password", err);
    res.status(500).json({ error: PLAIN.generic });
  }
});
