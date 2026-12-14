import { supabase } from "@/lib/supabase";
import { unwrap } from "@/lib/errors";
import { adminApi } from "./admin";

export interface UserRow { id: string; full_name: string; email: string; role: string; active: boolean; client_id: string | null; all_customers: boolean; must_change_password: boolean; is_super_admin: boolean }
export interface AccessRow { user_id: string; level: string; target_id: string }

async function authToken(): Promise<string> {
  const { data } = await supabase().auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("Your sign-in has expired. Sign in again.");
  return token;
}

export const usersApi = {
  users: async () => unwrap<UserRow[]>("select app_users", await supabase().from("app_users")
    .select("id,full_name,email,role,active,client_id,all_customers,must_change_password,is_super_admin").order("full_name")),
  access: async () => unwrap<AccessRow[]>("select user_access", await supabase().from("user_access").select("user_id,level,target_id")),
  save: adminApi.saveUserAccess,

  /** Creates (or recovers an orphaned) sign-in on the server. Returns a temporary password shown once. */
  createLogin: async (email: string): Promise<{ temporaryPassword: string; recovered: boolean }> => {
    const token = await authToken();
    const res = await fetch("/api/admin/users", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ email }),
    });
    const body = (await res.json().catch(() => ({}))) as { error?: string; temporaryPassword?: string; recovered?: boolean };
    if (!res.ok || !body.temporaryPassword) throw new Error(body.error ?? "The login could not be created.");
    return { temporaryPassword: body.temporaryPassword, recovered: Boolean(body.recovered) };
  },

  /** Generates a new temporary password and sets must_change_password = true. */
  resetPassword: async (userId: string): Promise<{ email: string; temporaryPassword: string }> => {
    const token = await authToken();
    const res = await fetch(`/api/admin/users/${encodeURIComponent(userId)}/reset-password`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    });
    const body = (await res.json().catch(() => ({}))) as { error?: string; email?: string; temporaryPassword?: string };
    if (!res.ok || !body.temporaryPassword) throw new Error(body.error ?? "Could not reset the password.");
    return { email: body.email ?? "", temporaryPassword: body.temporaryPassword };
  },

  /** Removes enrolled TOTP factors so the user can re-enroll MFA on next login. */
  resetMfa: async (userId: string): Promise<number> => {
    const token = await authToken();
    const res = await fetch(`/api/admin/users/${encodeURIComponent(userId)}/reset-mfa`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    });
    const body = (await res.json().catch(() => ({}))) as { error?: string; removed?: number };
    if (!res.ok) throw new Error(body.error ?? "Could not reset two-step sign-in.");
    return body.removed ?? 0;
  },
};
