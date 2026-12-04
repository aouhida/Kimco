import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { IconAlertTriangle, IconCheck, IconCircle, IconLock, IconShieldLock } from "@tabler/icons-react";
import { checkPassword, type PasswordContext } from "@shared/passwordRules";
import { logEvent, reportError } from "@/lib/errors";
import { changePassword } from "@/lib/passwordApi";
import { supabase } from "@/lib/supabase";
import { useAuth } from "./AuthProvider";

export function AuthFrame({ title, children, notice }: { title: string; children: ReactNode; notice?: string | null }) {
  return (
    <main className="flex min-h-full items-center justify-center bg-gradient-to-b from-navy-900 to-navy-700 p-4">
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl sm:p-8">
        <div className="mb-6 flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-navy-700 text-white">
            <IconShieldLock size={26} aria-hidden />
          </span>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-navy-700">Forklift Certification</p>
            <h1 className="text-xl font-bold text-slate-900">{title}</h1>
          </div>
        </div>
        {notice && (
          <p role="status" className="mb-4 rounded-lg bg-amber-50 p-3 text-sm font-medium text-amber-900">
            {notice}
          </p>
        )}
        {children}
      </div>
    </main>
  );
}

function ErrorLine({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p role="alert" className="flex items-start gap-2 rounded-lg bg-red-50 p-3 text-sm font-medium text-red-900">
      <IconAlertTriangle size={18} className="mt-0.5 shrink-0" aria-hidden />
      {message}
    </p>
  );
}

export function SignInScreen() {
  const { signIn, notice } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [forgot, setForgot] = useState(false);

  if (forgot) return <ForgotPassword onBack={() => setForgot(false)} />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const problem = await signIn(email, password);
    if (problem) setError(problem);
    setBusy(false);
  };

  return (
    <AuthFrame title="Sign in" notice={notice}>
      <form onSubmit={submit} className="space-y-4">
        <div>
          <label className="label" htmlFor="email">Email</label>
          <input id="email" type="email" autoComplete="username" required className="field" value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="password">Password</label>
          <input id="password" type="password" autoComplete="current-password" required className="field" value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        <ErrorLine message={error} />
        <button className="btn btn-primary w-full" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
        <button type="button" className="w-full text-center text-sm font-semibold text-navy-700 underline" onClick={() => setForgot(true)}>
          Forgot your password?
        </button>
      </form>
    </AuthFrame>
  );
}

function ForgotPassword({ onBack }: { onBack: () => void }) {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const { error } = await supabase().auth.resetPasswordForEmail(email.trim(), { redirectTo: window.location.origin });
    if (error) reportError("auth.reset password", error);
    // R-027: the message never says whether the email has an account.
    setSent(true);
    setBusy(false);
  };

  return (
    <AuthFrame title="Reset your password">
      {sent ? (
        <div className="space-y-4">
          <p className="text-sm text-slate-800">If that email has a login, we sent a link to it. Open the link to choose a new password.</p>
          <button className="btn btn-secondary w-full" onClick={onBack}>Back to sign in</button>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <p className="text-sm text-slate-700">Type your email. We will send you a link.</p>
          <div>
            <label className="label" htmlFor="fp-email">Email</label>
            <input id="fp-email" type="email" required className="field" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <button className="btn btn-primary w-full" disabled={busy}>{busy ? "Sending…" : "Send link"}</button>
          <button type="button" className="btn btn-secondary w-full" onClick={onBack}>Back</button>
        </form>
      )}
    </AuthFrame>
  );
}

export function MfaEnrollScreen() {
  const { afterSecondStep, signOut } = useAuth();
  const [factor, setFactor] = useState<{ id: string; qr: string; secret: string } | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const sb = supabase();
      // Remove an unfinished setup left from an earlier try, so the name is free.
      const list = await sb.auth.mfa.listFactors();
      for (const f of list.data?.all ?? []) if (f.factor_type === "totp" && f.status === "unverified") await sb.auth.mfa.unenroll({ factorId: f.id });
      const { data, error: err } = await sb.auth.mfa.enroll({ factorType: "totp", friendlyName: "Authenticator app" });
      if (!alive) return;
      if (err || !data) {
        reportError("auth.mfa enroll", err ?? "no data");
        setError("We could not start the two-step setup. Try again.");
        return;
      }
      setFactor({ id: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
    })();
    return () => {
      alive = false;
    };
  }, []);

  const verify = async (e: FormEvent) => {
    e.preventDefault();
    if (!factor) return;
    setBusy(true);
    setError(null);
    const { error: err } = await supabase().auth.mfa.challengeAndVerify({ factorId: factor.id, code: code.trim() });
    if (err) {
      setError("That code is not right. Check the app and try the new code.");
      setBusy(false);
      return;
    }
    await afterSecondStep();
  };

  return (
    <AuthFrame title="Set up two-step sign-in">
      <div className="space-y-4">
        <p className="text-sm text-slate-800">Admins need an authenticator app. Scan this code with it, then type the 6 numbers it shows.</p>
        {factor ? (
          <>
            <img src={factor.qr} alt="QR code for your authenticator app" className="mx-auto h-44 w-44 rounded-lg border border-slate-200 p-2" />
            <p className="text-center text-xs text-slate-700">
              Cannot scan? Type this key in the app: <span className="break-all font-mono font-semibold">{factor.secret}</span>
            </p>
            <form onSubmit={verify} className="space-y-3">
              <div>
                <label className="label" htmlFor="mfa-code">6-digit code</label>
                <input id="mfa-code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required className="field text-center text-xl tracking-widest" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} />
              </div>
              <ErrorLine message={error} />
              <button className="btn btn-primary w-full" disabled={busy || code.length !== 6}>{busy ? "Checking…" : "Turn on and continue"}</button>
            </form>
          </>
        ) : (
          <>
            <ErrorLine message={error} />
            {!error && <p className="text-sm text-slate-600">Getting your code…</p>}
          </>
        )}
        <button className="w-full text-center text-sm font-semibold text-navy-700 underline" onClick={() => void signOut()}>Sign out</button>
      </div>
    </AuthFrame>
  );
}

export function MfaChallengeScreen({ factorId }: { factorId: string }) {
  const { afterSecondStep, signOut } = useAuth();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const verify = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error: err } = await supabase().auth.mfa.challengeAndVerify({ factorId, code: code.trim() });
    if (err) {
      setError("That code is not right. Type the new code from your app.");
      setBusy(false);
      setCode("");
      return;
    }
    await afterSecondStep();
  };

  return (
    <AuthFrame title="Two-step sign-in">
      <form onSubmit={verify} className="space-y-4">
        <p className="text-sm text-slate-800">Open your authenticator app and type the 6-digit code.</p>
        <div>
          <label className="label" htmlFor="mfa-code2">6-digit code</label>
          <input id="mfa-code2" inputMode="numeric" autoComplete="one-time-code" maxLength={6} required autoFocus className="field text-center text-xl tracking-widest" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} />
        </div>
        <ErrorLine message={error} />
        <button className="btn btn-primary w-full" disabled={busy || code.length !== 6}>{busy ? "Checking…" : "Continue"}</button>
        <button type="button" className="w-full text-center text-sm font-semibold text-navy-700 underline" onClick={() => void signOut()}>Sign out</button>
      </form>
    </AuthFrame>
  );
}

/** Account names to block in passwords. The database helper works even before the user is allowed in; the server checks again. */
export function usePasswordContext(): PasswordContext {
  const { profile } = useAuth();
  const [blocked, setBlocked] = useState<string[]>([]);
  useEffect(() => {
    let alive = true;
    void (async () => {
      const sb = supabase();
      const viaRpc = await sb.rpc("blocked_password_words");
      if (!viaRpc.error && Array.isArray(viaRpc.data)) {
        if (alive) setBlocked(viaRpc.data as string[]);
        return;
      }
      const viaTable = await sb.from("clients").select("name");
      if (!viaTable.error && alive) setBlocked((viaTable.data ?? []).map((r: { name: string }) => r.name));
    })();
    return () => {
      alive = false;
    };
  }, []);
  return { fullName: profile?.full_name ?? "", email: profile?.email ?? "", blockedWords: blocked };
}

export function PasswordChecklist({ password, ctx }: { password: string; ctx: PasswordContext }) {
  const rules = checkPassword(password, ctx);
  return (
    <ul className="space-y-1" aria-label="Password rules">
      {rules.map((r) => (
        <li key={r.id} className={`flex items-center gap-2 text-sm ${r.ok ? "font-medium text-green-800" : "text-slate-700"}`}>
          {r.ok ? <IconCheck size={16} aria-hidden /> : <IconCircle size={16} aria-hidden />}
          <span>{r.label}</span>
          <span className="sr-only">{r.ok ? "met" : "not met yet"}</span>
        </li>
      ))}
    </ul>
  );
}

export function NewPasswordForm({ onDone, requireCurrent = false, submitLabel = "Save password" }: { onDone: () => void | Promise<void>; requireCurrent?: boolean; submitLabel?: string }) {
  const ctx = usePasswordContext();
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const allOk = checkPassword(password, ctx).every((r) => r.ok);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password !== again) return setError("The two passwords are not the same.");
    setBusy(true);
    try {
      if (requireCurrent) {
        const ok = await supabase().rpc("verify_my_password", { p_password: current });
        if (ok.error) {
          reportError("auth.verify_my_password", ok.error);
          throw new Error(/Too many/i.test(ok.error.message) ? ok.error.message : "We could not check your current password. Try again.");
        }
        if (ok.data !== true) throw new Error("Your current password is not right.");
      }
      await changePassword(password);
      await onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "The password could not be changed.");
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      {requireCurrent && (
        <div>
          <label className="label" htmlFor="cur-pw">Current password</label>
          <input id="cur-pw" type="password" autoComplete="current-password" required className="field" value={current} onChange={(e) => setCurrent(e.target.value)} />
        </div>
      )}
      <div>
        <label className="label" htmlFor="new-pw">New password</label>
        <input id="new-pw" type="password" autoComplete="new-password" required className="field" value={password} onChange={(e) => setPassword(e.target.value)} />
      </div>
      <PasswordChecklist password={password} ctx={ctx} />
      <div>
        <label className="label" htmlFor="new-pw2">Type it again</label>
        <input id="new-pw2" type="password" autoComplete="new-password" required className="field" value={again} onChange={(e) => setAgain(e.target.value)} />
      </div>
      <ErrorLine message={error} />
      <button className="btn btn-primary w-full" disabled={busy || !allOk || !again}>{busy ? "Saving…" : submitLabel}</button>
    </form>
  );
}

export function SetPasswordScreen({ reason }: { reason: "must_change" | "expired" | "recovery" }) {
  const { refresh, signOut } = useAuth();
  const intro =
    reason === "expired" ? "Your password has expired. Choose a new one to continue."
    : reason === "recovery" ? "Choose a new password for your login."
    : "This is your first sign-in, or an Admin asked you to change it. Choose a new password to continue.";
  return (
    <AuthFrame title="Choose a new password">
      <div className="space-y-4">
        <p className="flex items-start gap-2 text-sm text-slate-800"><IconLock size={18} className="mt-0.5 shrink-0" aria-hidden />{intro}</p>
        <NewPasswordForm onDone={refresh} />
        <button className="w-full text-center text-sm font-semibold text-navy-700 underline" onClick={() => void signOut()}>Sign out</button>
      </div>
    </AuthFrame>
  );
}

export function LoadingScreen({ label = "Loading…" }: { label?: string }) {
  return (
    <main className="flex min-h-full items-center justify-center bg-slate-50">
      <p role="status" className="text-sm font-medium text-slate-700">{label}</p>
    </main>
  );
}

export function NotConnectedScreen() {
  return (
    <AuthFrame title="App is not connected yet">
      <div className="space-y-3 text-sm text-slate-800">
        <p>This app needs its database address before anyone can sign in.</p>
        <p>An owner needs to add these in Replit Secrets: <span className="font-mono font-semibold">SUPABASE_URL</span> and <span className="font-mono font-semibold">SUPABASE_PUBLISHABLE_KEY</span>. Then restart the app.</p>
      </div>
    </AuthFrame>
  );
}

export { logEvent };
