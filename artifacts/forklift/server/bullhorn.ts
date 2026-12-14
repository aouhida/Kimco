import { Router, json } from "express";
import { logError, logInfo } from "./log.js";
import { bearerToken, clientForCaller, publicConfig } from "./supabase.js";
import { checkImportBatch, refreshOneEmployee, runBullhornSync } from "./bullhornSync.js";

export interface BullhornCandidateDto {
  eid: number;
  first_name: string;
  last_name: string;
  email: string | null;
  phone: string | null;
  mobile: string | null;
  bullhorn_status?: string | null;
  onboarding_status?: string | null;
  date_last_modified?: number | null;
}

export function extractOnboardingStatus(raw: Record<string, unknown>): string | null {
  const v = raw.onboardingStatus;
  if (typeof v === "string" && v.trim()) return v.trim();
  if (v && typeof v === "object") {
    const obj = v as Record<string, unknown>;
    const pick = obj.name ?? obj.label ?? obj.status;
    if (typeof pick === "string" && pick.trim()) return pick.trim();
  }
  return null;
}

const REQUIRED_KEYS = [
  "BULLHORN_CLIENT_ID",
  "BULLHORN_CLIENT_SECRET",
  "BULLHORN_USERNAME",
  "BULLHORN_PASSWORD",
] as const;

export function bullhornSecretStatus(env: NodeJS.ProcessEnv = process.env) {
  const missingKeys = REQUIRED_KEYS.filter((k) => !env[k]?.trim());
  return { configured: missingKeys.length === 0, missingKeys: [...missingKeys] };
}

export function isValidBullhornEid(raw: string): boolean {
  return /^\d{1,12}$/.test(raw) && Number(raw) > 0;
}

export function mapBullhornCandidate(raw: Record<string, unknown>, stripContacts: boolean): BullhornCandidateDto | null {
  const id = Number(raw.id);
  if (!Number.isFinite(id) || id <= 0) return null;
  const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
  return {
    eid: id,
    first_name: str(raw.firstName) ?? "",
    last_name: str(raw.lastName) ?? "",
    email: stripContacts ? null : str(raw.email),
    phone: stripContacts ? null : str(raw.phone),
    mobile: stripContacts ? null : str(raw.mobile),
    bullhorn_status: str(raw.status),
    onboarding_status: stripContacts ? null : extractOnboardingStatus(raw),
    date_last_modified: typeof raw.dateLastModified === "number" ? raw.dateLastModified : null,
  };
}

interface SessionState {
  oauthUrl: string;
  restLoginUrl: string;
  restUrl: string;
  bhRestToken: string;
  refreshToken: string | null;
  obtainedAt: number;
}

let session: SessionState | null = null;
let authInFlight: Promise<SessionState> | null = null;
let lastCheckedAt: string | null = null;
let lastError: string | null = null;

function envCreds() {
  const clientId = process.env.BULLHORN_CLIENT_ID?.trim();
  const clientSecret = process.env.BULLHORN_CLIENT_SECRET?.trim();
  const username = process.env.BULLHORN_USERNAME?.trim();
  const password = process.env.BULLHORN_PASSWORD?.trim();
  if (!clientId || !clientSecret || !username || !password) return null;
  return { clientId, clientSecret, username, password };
}

async function fetchJson(url: string, init?: RequestInit) {
  const r = await fetch(url, { ...init, signal: AbortSignal.timeout(15000) });
  const text = await r.text();
  let data: unknown = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  return { status: r.status, ok: r.ok, headers: r.headers, data };
}

async function loginWithAccessToken(restLoginUrl: string, oauthUrl: string, accessToken: string, refreshToken: string | null): Promise<SessionState> {
  const base = restLoginUrl.replace(/\/+$/, "");
  const loginRes = await fetchJson(`${base}/login?version=*&access_token=${encodeURIComponent(accessToken)}`, { method: "POST" });
  const body = loginRes.data as { BhRestToken?: string; restUrl?: string; errorMessage?: string } | null;
  if (!loginRes.ok || !body?.BhRestToken || !body?.restUrl) {
    throw new Error(`Bullhorn REST login failed (${loginRes.status}): ${body?.errorMessage ?? "unexpected response"}`);
  }
  return {
    oauthUrl,
    restLoginUrl: base,
    restUrl: body.restUrl.endsWith("/") ? body.restUrl : `${body.restUrl}/`,
    bhRestToken: body.BhRestToken,
    refreshToken,
    obtainedAt: Date.now(),
  };
}

async function authenticateFresh(): Promise<SessionState> {
  const creds = envCreds();
  if (!creds) throw new Error("Bullhorn credentials are not configured.");

  // 1. Use configured BULLHORN_AUTH_URL / BULLHORN_REST_URL if set (stripping trailing /authorize or /login), else discover via loginInfo
  let oauthUrl = (process.env.BULLHORN_AUTH_URL?.trim() ?? "").replace(/\/+$/, "").replace(/\/authorize$/i, "");
  let restLoginUrl = (process.env.BULLHORN_REST_URL?.trim() ?? "").replace(/\/+$/, "").replace(/\/login$/i, "");
  if (!oauthUrl || !restLoginUrl) {
    const infoRes = await fetchJson(`https://rest.bullhornstaffing.com/rest-services/loginInfo?username=${encodeURIComponent(creds.username)}`);
    const info = infoRes.data as { oauthUrl?: string; restUrl?: string } | null;
    if (!infoRes.ok || !info?.oauthUrl || !info?.restUrl) {
      throw new Error(`Bullhorn loginInfo failed (${infoRes.status}). Check BULLHORN_USERNAME.`);
    }
    oauthUrl = oauthUrl || info.oauthUrl.replace(/\/+$/, "");
    restLoginUrl = restLoginUrl || info.restUrl.replace(/\/+$/, "");
  }

  // 2. Try refresh token first if we already have one
  if (session?.refreshToken) {
    try {
      const refUrl = `${oauthUrl}/token?grant_type=refresh_token&refresh_token=${encodeURIComponent(session.refreshToken)}&client_id=${encodeURIComponent(creds.clientId)}&client_secret=${encodeURIComponent(creds.clientSecret)}`;
      const refRes = await fetchJson(refUrl, { method: "POST" });
      const refBody = refRes.data as { access_token?: string; refresh_token?: string } | null;
      if (refRes.ok && refBody?.access_token) {
        const next = await loginWithAccessToken(restLoginUrl, oauthUrl, refBody.access_token, refBody.refresh_token ?? session.refreshToken);
        session = next;
        lastCheckedAt = new Date().toISOString();
        lastError = null;
        return next;
      }
    } catch {
      // Fall through to full authorization code flow
    }
  }

  // 3. Headless OAuth authorization code flow for dedicated API user
  const authParams = new URLSearchParams({
    client_id: creds.clientId,
    response_type: "code",
    username: creds.username,
    password: creds.password,
    action: "Login",
  });
  const authRes = await fetch(`${oauthUrl}/authorize`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: authParams.toString(),
    redirect: "manual",
    signal: AbortSignal.timeout(15000),
  });
  const location = authRes.headers.get("location") ?? "";
  let code = "";
  try {
    code = new URL(location).searchParams.get("code") ?? "";
  } catch {
    const m = /[?&]code=([^&]+)/.exec(location);
    if (m) code = decodeURIComponent(m[1]!);
  }
  if (!code) {
    const html = await authRes.text().catch(() => "");
    const hint = /not allowed from this ip/i.test(html)
      ? "Bullhorn blocked this server IP address (Login is not allowed from this IP address). Update the API user IP restriction in Bullhorn."
      : `Bullhorn OAuth authorize did not return a code (HTTP ${authRes.status}). Check Bullhorn API user credentials and client ID.`;
    throw new Error(hint);
  }

  // 4. Exchange authorization code for access + refresh token
  const tokParams = new URLSearchParams({
    grant_type: "authorization_code",
    code,
    client_id: creds.clientId,
    client_secret: creds.clientSecret,
  });
  const tokRes = await fetchJson(`${oauthUrl}/token?${tokParams.toString()}`, { method: "POST" });
  const tokBody = tokRes.data as { access_token?: string; refresh_token?: string; error_description?: string } | null;
  if (!tokRes.ok || !tokBody?.access_token) {
    throw new Error(`Bullhorn OAuth token exchange failed (${tokRes.status}): ${tokBody?.error_description ?? "check client secret"}`);
  }

  // 5. Start REST session
  const next = await loginWithAccessToken(restLoginUrl, oauthUrl, tokBody.access_token, tokBody.refresh_token ?? null);
  session = next;
  lastCheckedAt = new Date().toISOString();
  lastError = null;
  logInfo("bullhorn", "REST session established");
  return next;
}

async function getSession(forceRefresh = false): Promise<SessionState> {
  if (!forceRefresh && session && Date.now() - session.obtainedAt < 8 * 60 * 1000) {
    return session;
  }
  if (!authInFlight) {
    authInFlight = authenticateFresh().finally(() => { authInFlight = null; });
  }
  return authInFlight;
}

/** Strictly read-only GET against Bullhorn REST API, with 1x re-auth on 401 and backoff on 429. */
export async function bullhornGet(pathAndQuery: string): Promise<{ status: number; data: unknown }> {
  let s = await getSession(false);
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await fetchJson(`${s.restUrl}${pathAndQuery}`, {
      method: "GET",
      headers: { BhRestToken: s.bhRestToken },
    });
    if (res.status === 401 && attempt === 0) {
      s = await getSession(true);
      continue;
    }
    if (res.status === 429 && attempt === 0) {
      const waitMs = Math.min(3000, (Number(res.headers.get("retry-after")) || 1) * 1000);
      await new Promise((r) => setTimeout(r, waitMs));
      continue;
    }
    lastCheckedAt = new Date().toISOString();
    if (res.ok || res.status === 404) lastError = null;
    return { status: res.status, data: res.data };
  }
  throw new Error("Bullhorn request failed after retry.");
}

async function requireCaller(req: { headers: { authorization?: string } }) {
  const cfg = publicConfig();
  if (!cfg) return { error: { status: 503, message: "Database connection is not configured." } };
  const token = bearerToken(req.headers.authorization);
  if (!token) return { error: { status: 401, message: "Your sign-in has expired. Sign in again." } };

  const caller = clientForCaller(cfg, token);
  const { data: u, error: uErr } = await caller.auth.getUser(token);
  if (uErr || !u.user) return { error: { status: 401, message: "Your sign-in has expired. Sign in again." } };
  const { data: me, error: meErr } = await caller.from("app_users").select("role,active,is_super_admin").eq("id", u.user.id).maybeSingle();
  if (meErr || !me || !me.active) return { error: { status: 403, message: "Your account is not active." } };
  return { userId: u.user.id, role: me.role as string, isSuperAdmin: Boolean(me.role === "admin" && me.is_super_admin) };
}

export const bullhornRouter = Router();
bullhornRouter.use(json({ limit: "4kb" }));

bullhornRouter.get("/status", async (req, res) => {
  const auth = await requireCaller(req);
  if ("error" in auth && auth.error) return void res.status(auth.error.status).json({ error: auth.error.message });
  const status = bullhornSecretStatus();
  res.setHeader("Cache-Control", "no-store");
  res.json({
    configured: status.configured,
    missingKeys: auth.isSuperAdmin ? status.missingKeys : [],
    sessionActive: !!session,
    lastCheckedAt,
    lastError: auth.isSuperAdmin ? lastError : null,
  });
});

bullhornRouter.post("/test", async (req, res) => {
  const auth = await requireCaller(req);
  if ("error" in auth && auth.error) return void res.status(auth.error.status).json({ error: auth.error.message });
  if (!auth.isSuperAdmin) return void res.status(403).json({ error: "Only a Super Admin can test the Bullhorn connection." });

  const status = bullhornSecretStatus();
  if (!status.configured) {
    return void res.status(503).json({
      ok: false,
      error: `Missing Bullhorn secrets: ${status.missingKeys.join(", ")}. Add them in Replit Secrets and restart.`,
    });
  }

  try {
    await getSession(true);
    const rawTestId = typeof req.body?.eid === "string" ? req.body.eid.trim() : typeof req.body?.eid === "number" ? String(req.body.eid) : "";
    if (rawTestId) {
      if (!isValidBullhornEid(rawTestId)) {
        return void res.status(400).json({ ok: false, error: "Enter a positive numeric Bullhorn EID." });
      }
      const r = await bullhornGet(`entity/Candidate/${rawTestId}?fields=id,firstName,lastName,email,phone,mobile,status,onboardingStatus,dateLastModified`);
      const body = r.data as { data?: Record<string, unknown> } | null;
      const cand = r.status === 200 && body?.data ? mapBullhornCandidate(body.data, false) : null;
      return void res.json({
        ok: true,
        message: cand ? `Connected to Bullhorn. Found #${cand.eid}: ${cand.first_name} ${cand.last_name}.` : `Connected to Bullhorn, but Candidate #${rawTestId} was not found.`,
        candidate: cand,
      });
    }
    res.json({ ok: true, message: "Connected to Bullhorn REST API (read-only session active)." });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Could not connect to Bullhorn.";
    lastError = msg;
    logError("bullhorn.test", msg);
    res.status(502).json({ ok: false, error: msg });
  }
});

bullhornRouter.get("/candidate/:id", async (req, res) => {
  const auth = await requireCaller(req);
  if ("error" in auth && auth.error) return void res.status(auth.error.status).json({ error: auth.error.message });

  if (!bullhornSecretStatus().configured) {
    return void res.json({ status: "not_connected" });
  }

  const eid = String(req.params.id ?? "").trim();
  if (!isValidBullhornEid(eid)) {
    return void res.status(400).json({ status: "error", message: "Enter a valid numeric Bullhorn EID." });
  }

  try {
    const r = await bullhornGet(`entity/Candidate/${eid}?fields=id,firstName,lastName,email,phone,mobile,status,onboardingStatus,dateLastModified`);
    if (r.status === 404) {
      return void res.json({ status: "not_found" });
    }
    const body = r.data as { data?: Record<string, unknown>; errorMessage?: string } | null;
    if (r.status !== 200 || !body?.data) {
      return void res.json({ status: "not_found" });
    }
    const candidate = mapBullhornCandidate(body.data, auth.role === "client");
    if (!candidate) return void res.json({ status: "not_found" });
    res.setHeader("Cache-Control", "no-store");
    res.json({ status: "found", candidate });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Bullhorn could not be reached.";
    lastError = msg;
    logError("bullhorn.candidate", msg);
    res.json({ status: "error", message: "Bullhorn could not be reached right now. You can still enter the name manually." });
  }
});

bullhornRouter.get("/search", async (req, res) => {
  const auth = await requireCaller(req);
  if ("error" in auth && auth.error) return void res.status(auth.error.status).json({ error: auth.error.message });

  if (!bullhornSecretStatus().configured) {
    return void res.json({ status: "not_connected" });
  }

  const raw = typeof req.query.name === "string" ? req.query.name.trim() : "";
  const safe = raw.replace(/[^a-zA-Z0-9\s'-]/g, "").trim();
  if (safe.length < 2) {
    return void res.json({ status: "ok", candidates: [] });
  }

  try {
    const terms = safe.split(/\s+/).filter(Boolean).slice(0, 3);
    const lucene = terms.map((t) => `(firstName:${t}* OR lastName:${t}*)`).join(" AND ");
    const q = `search/Candidate?query=${encodeURIComponent(lucene)}&fields=id,firstName,lastName,email,phone,mobile,status,onboardingStatus&count=20`;
    const r = await bullhornGet(q);
    const body = r.data as { data?: Record<string, unknown>[] } | null;
    const stripContacts = auth.role === "client";
    const candidates = (Array.isArray(body?.data) ? body.data : [])
      .map((row) => mapBullhornCandidate(row, stripContacts))
      .filter((c): c is BullhornCandidateDto => c !== null);
    res.setHeader("Cache-Control", "no-store");
    res.json({ status: "ok", candidates });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Bullhorn search failed.";
    lastError = msg;
    logError("bullhorn.search", msg);
    res.json({ status: "error", message: "Bullhorn search could not be reached right now." });
  }
});

bullhornRouter.post("/populate-new/:employeeId", async (req, res) => {
  const auth = await requireCaller(req);
  if ("error" in auth && auth.error) return void res.status(auth.error.status).json({ error: auth.error.message });
  if (auth.role === "client") return void res.status(403).json({ error: "Not permitted." });
  if (!bullhornSecretStatus().configured) return void res.json({ found: false, skipped: true });
  const employeeId = String(req.params.employeeId ?? "").trim();
  if (!/^[0-9a-f-]{36}$/i.test(employeeId)) return void res.status(400).json({ error: "Invalid employee ID." });
  try {
    const out = await refreshOneEmployee(employeeId, "Added from Bullhorn");
    res.setHeader("Cache-Control", "no-store");
    res.json(out);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Could not populate Bullhorn details.";
    logError("bullhorn.populate-new", msg);
    res.json({ found: false, error: msg });
  }
});

bullhornRouter.post("/refresh/:employeeId", async (req, res) => {
  const auth = await requireCaller(req);
  if ("error" in auth && auth.error) return void res.status(auth.error.status).json({ error: auth.error.message });
  if (!auth.isSuperAdmin) return void res.status(403).json({ error: "Only a Super Admin can refresh from Bullhorn." });
  const employeeId = String(req.params.employeeId ?? "").trim();
  if (!/^[0-9a-f-]{36}$/i.test(employeeId)) return void res.status(400).json({ error: "Invalid employee ID." });
  try {
    const out = await refreshOneEmployee(employeeId);
    res.setHeader("Cache-Control", "no-store");
    res.json(out);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Could not refresh from Bullhorn.";
    logError("bullhorn.refresh", msg);
    res.status(502).json({ error: msg });
  }
});

bullhornRouter.post("/sync", async (req, res) => {
  const auth = await requireCaller(req);
  if ("error" in auth && auth.error) return void res.status(auth.error.status).json({ error: auth.error.message });
  if (!auth.isSuperAdmin) return void res.status(403).json({ error: "Only a Super Admin can run a Bullhorn sync." });
  try {
    const out = await runBullhornSync({ triggerType: "manual", triggeredBy: auth.userId });
    res.setHeader("Cache-Control", "no-store");
    res.json(out);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Bullhorn sync failed.";
    logError("bullhorn.sync", msg);
    res.status(502).json({ error: msg });
  }
});

bullhornRouter.post("/check-import", async (req, res) => {
  const auth = await requireCaller(req);
  if ("error" in auth && auth.error) return void res.status(auth.error.status).json({ error: auth.error.message });
  if (!auth.isSuperAdmin) return void res.status(403).json({ error: "Only a Super Admin can verify imports against Bullhorn." });
  const rows = Array.isArray(req.body?.rows) ? req.body.rows : [];
  try {
    const out = await checkImportBatch(rows);
    res.setHeader("Cache-Control", "no-store");
    res.json(out);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Bullhorn import check failed.";
    logError("bullhorn.check-import", msg);
    res.json({ connected: false, issues: [] });
  }
});
