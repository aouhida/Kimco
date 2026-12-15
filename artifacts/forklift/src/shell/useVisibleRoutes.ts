import { useAuth } from "@/auth/AuthProvider";
import { ROUTES, type RouteDef } from "@/routes";

export function useVisibleRoutes(): RouteDef[] {
  const { can, role, isSuperAdmin } = useAuth();
  return ROUTES.filter((r) => {
    if (!role) return false;
    if (r.roles && !r.roles.includes(role)) return false;
    if (r.superAdminOnly && !isSuperAdmin) return false;
    if (r.path === "/calendar" && role === "evaluator") return true;
    if (r.path === "/setup/equipment-combos" && role === "admin") return true;
    if (r.perm && can(r.perm) < (r.minPerm ?? 1)) return false;
    return true;
  });
}
