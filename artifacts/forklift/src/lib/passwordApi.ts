import { supabase } from "./supabase";

/** Changes the password through the server, which checks every rule (defect D4). Screens never call updateUser for a password. */
export async function changePassword(password: string): Promise<void> {
  const { data } = await supabase().auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("Your sign-in has expired. Sign in again.");
  const res = await fetch("/api/account/password", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ password }),
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? "The password could not be changed. Try again.");
  }
}
