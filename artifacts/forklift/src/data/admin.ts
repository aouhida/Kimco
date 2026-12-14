import { rpc } from "./rpc";

export const adminApi = {
  saveUserAccess: (a: {
    email: string;
    fullName: string;
    role: string;
    active: boolean;
    all: boolean;
    access: { level: string; id: string }[];
    clientId?: string | null;
    isSuperAdmin?: boolean;
  }) =>
    rpc<string>("admin_save_user_access", {
      p_email: a.email,
      p_full_name: a.fullName,
      p_role: a.role,
      p_active: a.active,
      p_all: a.all,
      p_access: a.access,
      p_client_id: a.clientId ?? null,
      p_is_super_admin: a.isSuperAdmin ?? null,
    }),
  deleteSetup: (level: string, id: string) => rpc<void>("admin_delete_setup", { p_level: level, p_id: id }),
  setupUsage: () => rpc("setup_usage"),
};
