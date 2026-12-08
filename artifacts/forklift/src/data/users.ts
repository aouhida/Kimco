import { supabase } from "@/lib/supabase";
import { unwrap } from "@/lib/errors";
import { adminApi } from "./admin";

export interface UserRow { id: string; full_name: string; email: string; role: string; active: boolean; client_id: string | null; all_customers: boolean; must_change_password: boolean }
export interface AccessRow { user_id: string; level: string; target_id: string }

export const usersApi = {
  users: async () => unwrap<UserRow[]>("select app_users", await supabase().from("app_users")
    .select("id,full_name,email,role,active,client_id,all_customers,must_change_password").order("full_name")),
  access: async () => unwrap<AccessRow[]>("select user_access", await supabase().from("user_access").select("user_id,level,target_id")),
  save: adminApi.saveUserAccess,
  /** Creates the sign-in on the server. Returns a temporary password that is shown once. */
  createLogin: async (email: string): Promise<string> => {
    const { data } = await supabase().auth.getSession();
    const token = data.session?.access_token;
    if (!token) throw new Error("Your sign-in has expired. Sign in again.");
    const res = await fetch("/api/admin/users", {
      method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify({ email }),
    });
    const body = (await res.json().catch(() => ({}))) as { error?: string; temporaryPassword?: string };
    if (!res.ok || !body.temporaryPassword) throw new Error(body.error ?? "The login could not be created.");
    return body.temporaryPassword;
  },
};
