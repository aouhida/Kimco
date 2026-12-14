import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/auth/AuthProvider";
import { plainMessage } from "@/lib/errors";
import { ROLE_LABEL, type Role } from "@/auth/permissions";
import { setupApi } from "@/data/setup";
import { usersApi, type AccessRow, type UserRow } from "@/data/users";

type UiRole = "super_admin" | Role;

const UI_ROLE_LABEL: Record<UiRole, string> = {
  super_admin: "Super Admin",
  admin: ROLE_LABEL.admin,
  staff: ROLE_LABEL.staff,
  evaluator: ROLE_LABEL.evaluator,
  client: ROLE_LABEL.client,
};

function uiRoleOf(u: Partial<UserRow>): UiRole {
  if (u.role === "admin" && u.is_super_admin) return "super_admin";
  return ((u.role as Role) ?? "staff");
}

/** Levels this screen edits. Other levels (branch, division, location) are kept exactly as they are. */
const EDITED = new Set(["customer", "campus"]);

function Err({ e }: { e: unknown }) {
  return e ? <p role="alert" className="mt-2 text-sm font-semibold text-red-800">{plainMessage(e)}</p> : null;
}

interface EditorProps {
  u: Partial<UserRow> & { email?: string };
  access: AccessRow[];
  isNew: boolean;
  callerIsSuperAdmin: boolean;
  onTempPassword: (info: { email: string; password: string; heading: string }) => void;
  onDone: () => void;
}

function Editor({ u, access, isNew, callerIsSuperAdmin, onTempPassword, onDone }: EditorProps) {
  const { profile } = useAuth();
  const qc = useQueryClient();
  const accounts = useQuery({ queryKey: ["setup-accounts"], queryFn: setupApi.accounts });
  const groups = useQuery({ queryKey: ["setup-groups"], queryFn: setupApi.groups });

  const [email, setEmail] = useState(u.email ?? "");
  const [name, setName] = useState(u.full_name ?? "");
  const [uiRole, setUiRole] = useState<UiRole>(isNew ? "staff" : uiRoleOf(u));
  const [active, setActive] = useState(u.active ?? true);
  const [all, setAll] = useState(u.all_customers ?? false);
  const [clientId, setClientId] = useState(u.client_id ?? "");
  const [cust, setCust] = useState(new Set(access.filter((a) => a.level === "customer").map((a) => a.target_id)));
  const [camp, setCamp] = useState(new Set(access.filter((a) => a.level === "campus").map((a) => a.target_id)));
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const kept = access.filter((a) => !EDITED.has(a.level));

  const dbRole: Role = uiRole === "super_admin" ? "admin" : uiRole;
  const targetIsSuperAdmin = uiRole === "super_admin";
  const isAnyAdmin = dbRole === "admin";
  const isClient = dbRole === "client";
  const self = !isNew && profile?.id === u.id;

  const selectableRoles: UiRole[] = callerIsSuperAdmin
    ? ["super_admin", "admin", "staff", "evaluator", "client"]
    : ["admin", "staff", "evaluator", "client"];

  const toggle = (s: Set<string>, set: (n: Set<string>) => void, id: string) => {
    const n = new Set(s);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    set(n);
  };

  const save = useMutation({
    mutationFn: async () => {
      const cleanEmail = email.trim().toLowerCase();
      let createdInfo: { temporaryPassword: string; recovered: boolean } | null = null;
      if (isNew) {
        createdInfo = await usersApi.createLogin(cleanEmail);
      }
      await usersApi.save({
        email: cleanEmail,
        fullName: name.trim(),
        role: dbRole,
        active,
        all: isAnyAdmin ? true : all && !isClient,
        clientId: isClient ? clientId : null,
        isSuperAdmin: callerIsSuperAdmin ? targetIsSuperAdmin : false,
        access: isAnyAdmin
          ? []
          : [
              ...kept.map((a) => ({ level: a.level, id: a.target_id })),
              ...[...cust].map((id) => ({ level: "customer", id })),
              ...[...camp].map((id) => ({ level: "campus", id })),
            ],
      });
      return { cleanEmail, createdInfo };
    },
    onSuccess: ({ cleanEmail, createdInfo }) => {
      void qc.invalidateQueries({ queryKey: ["users"] });
      void qc.invalidateQueries({ queryKey: ["user-access"] });
      if (createdInfo) {
        onTempPassword({
          email: cleanEmail,
          password: createdInfo.temporaryPassword,
          heading: createdInfo.recovered ? `Incomplete login recovered for ${cleanEmail}` : `Login created for ${cleanEmail}`,
        });
      }
      onDone();
    },
  });

  const resetPw = useMutation({
    mutationFn: () => usersApi.resetPassword(u.id!),
    onSuccess: (res) => {
      void qc.invalidateQueries({ queryKey: ["users"] });
      onTempPassword({
        email: res.email || (u.email ?? ""),
        password: res.temporaryPassword,
        heading: `Temporary password reset for ${res.email || u.email}`,
      });
    },
  });

  const resetMfa = useMutation({
    mutationFn: () => usersApi.resetMfa(u.id!),
    onSuccess: (count) => {
      setActionMsg(count > 0 ? `Two-step sign-in reset (${count} authenticator${count === 1 ? "" : "s"} removed). They will re-enroll on next sign-in.` : "No authenticator was enrolled for this login.");
    },
  });

  return (
    <form className="card space-y-4 border-navy-200" onSubmit={(e) => { e.preventDefault(); save.mutate(); }} aria-label={isNew ? "Add user" : `Edit ${u.email}`}>
      <h3 className="text-lg font-bold">{isNew ? "Add user" : `Edit ${u.email}`}</h3>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {isNew && (
          <div>
            <label className="label" htmlFor="u-email">Email</label>
            <input id="u-email" type="email" required className="field" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@company.com" />
          </div>
        )}
        <div>
          <label className="label" htmlFor="u-name">Full name</label>
          <input id="u-name" required className="field" value={name} onChange={(e) => setName(e.target.value)} placeholder="Jane Doe" />
        </div>
        <div>
          <label className="label" htmlFor="u-role">Role</label>
          <select id="u-role" className="field" value={uiRole} onChange={(e) => setUiRole(e.target.value as UiRole)} disabled={self}>
            {selectableRoles.map((r) => <option key={r} value={r}>{UI_ROLE_LABEL[r]}</option>)}
          </select>
        </div>
        <div className="flex items-end">
          <label className="flex min-h-11 items-center gap-2 font-semibold">
            <input type="checkbox" className="h-5 w-5" checked={active} disabled={self} onChange={(e) => setActive(e.target.checked)} />
            Login is on
          </label>
        </div>
      </div>

      {isAnyAdmin ? (
        <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
          {targetIsSuperAdmin ? (
            <><strong>Super Admin</strong> has full access to every account, can manage Super Admin accounts and read-only Bullhorn tools, and requires two-step sign-in (MFA).</>
          ) : (
            <><strong>Admin</strong> has full operational access across every account and requires two-step sign-in (MFA), but cannot create, edit, deactivate, or reset Super Admin accounts.</>
          )}
        </p>
      ) : isClient ? (
        <div className="space-y-3">
          <div className="max-w-md">
            <label className="label" htmlFor="u-client">Client account (required)</label>
            <select id="u-client" required className="field" value={clientId} onChange={(e) => setClientId(e.target.value)}>
              <option value="">Choose…</option>
              {accounts.data?.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
            <p className="mt-1 text-sm text-slate-700">A Client login sees its own account only. To limit it further, tick specific groups below.</p>
          </div>
          {clientId && (
            <fieldset>
              <legend className="label">Groups (optional)</legend>
              <div className="grid gap-1 sm:grid-cols-2">
                {groups.data?.filter((g) => g.client_id === clientId).map((g) => (
                  <label key={g.id} className="flex min-h-10 items-center gap-2 text-sm">
                    <input type="checkbox" className="h-4 w-4" checked={camp.has(g.id)} onChange={() => toggle(camp, setCamp, g.id)} />
                    {g.name}
                  </label>
                ))}
              </div>
            </fieldset>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <label className="flex min-h-10 items-center gap-2 font-semibold text-sm">
            <input type="checkbox" className="h-5 w-5" checked={all} onChange={(e) => setAll(e.target.checked)} />
            All accounts
          </label>
          {!all ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <fieldset>
                <legend className="label">Accounts</legend>
                {accounts.data?.map((a) => (
                  <label key={a.id} className="flex min-h-10 items-center gap-2 text-sm">
                    <input type="checkbox" className="h-4 w-4" checked={cust.has(a.id)} onChange={() => toggle(cust, setCust, a.id)} />
                    {a.name}
                  </label>
                ))}
              </fieldset>
              <fieldset>
                <legend className="label">Groups (only these, not the whole account)</legend>
                {groups.data?.map((g) => (
                  <label key={g.id} className="flex min-h-10 items-center gap-2 text-sm">
                    <input type="checkbox" className="h-4 w-4" checked={camp.has(g.id)} onChange={() => toggle(camp, setCamp, g.id)} />
                    {g.name}
                  </label>
                ))}
              </fieldset>
            </div>
          ) : (
            <p className="text-sm text-slate-700">This login sees every account.</p>
          )}
          {kept.length > 0 && <p className="text-sm text-slate-700">{kept.length} other access setting{kept.length > 1 ? "s" : ""} (division, branch or location) will stay as they are.</p>}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 border-t border-slate-200 pt-3">
        <button className="btn btn-primary" disabled={save.isPending}>
          {save.isPending ? (isNew ? "Creating…" : "Saving…") : (isNew ? "Create user" : "Save changes")}
        </button>
        <button type="button" className="btn btn-secondary" onClick={onDone}>Cancel</button>

        {!isNew && !self && u.id && (
          <div className="ml-auto flex flex-wrap gap-2">
            <button
              type="button"
              className="btn btn-secondary text-xs"
              disabled={resetPw.isPending}
              onClick={() => {
                if (window.confirm(`Generate a new temporary password for ${u.email}? They will be required to change it on next sign-in.`)) {
                  setActionMsg(null);
                  resetPw.mutate();
                }
              }}
            >
              {resetPw.isPending ? "Resetting…" : "Reset password"}
            </button>
            {u.role === "admin" && (
              <button
                type="button"
                className="btn btn-secondary text-xs"
                disabled={resetMfa.isPending}
                onClick={() => {
                  if (window.confirm(`Reset two-step sign-in (MFA) for ${u.email}? They will need to set up an authenticator again.`)) {
                    setActionMsg(null);
                    resetMfa.mutate();
                  }
                }}
              >
                {resetMfa.isPending ? "Resetting…" : "Reset two-step (MFA)"}
              </button>
            )}
          </div>
        )}
      </div>

      {actionMsg && <p role="status" className="text-sm font-semibold text-emerald-800">{actionMsg}</p>}
      <Err e={save.error ?? resetPw.error ?? resetMfa.error} />
    </form>
  );
}

export function UsersPage() {
  const { isSuperAdmin } = useAuth();
  const users = useQuery({ queryKey: ["users"], queryFn: usersApi.users });
  const access = useQuery({ queryKey: ["user-access"], queryFn: usersApi.access });
  const accounts = useQuery({ queryKey: ["setup-accounts"], queryFn: setupApi.accounts });
  const groups = useQuery({ queryKey: ["setup-groups"], queryFn: setupApi.groups });

  const [editing, setEditing] = useState<{ u: Partial<UserRow>; isNew: boolean } | null>(null);
  const [tempPw, setTempPw] = useState<{ email: string; password: string; heading: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<"active" | "off" | "all">("active");

  const acc = access.data ?? [];
  const accountById = useMemo(() => new Map((accounts.data ?? []).map((a) => [a.id, a.name])), [accounts.data]);
  const groupById = useMemo(() => new Map((groups.data ?? []).map((g) => [g.id, g.name])), [groups.data]);

  const accessSummary = (u: UserRow): string => {
    if (u.role === "admin" || u.all_customers) return "All accounts";
    const rows = acc.filter((a) => a.user_id === u.id);
    if (u.role === "client") {
      const acctName = u.client_id ? accountById.get(u.client_id) ?? "1 account" : "No account";
      const grpCount = rows.filter((r) => r.level === "campus").length;
      return grpCount > 0 ? `${acctName} (${grpCount} group${grpCount === 1 ? "" : "s"})` : acctName;
    }
    const custNames = rows.filter((r) => r.level === "customer").map((r) => accountById.get(r.target_id)).filter(Boolean) as string[];
    const grpNames = rows.filter((r) => r.level === "campus").map((r) => groupById.get(r.target_id)).filter(Boolean) as string[];
    const parts = [...custNames, ...grpNames];
    if (parts.length === 0) return "None assigned";
    if (parts.length <= 2) return parts.join(", ");
    return `${parts.slice(0, 2).join(", ")} +${parts.length - 2} more`;
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (users.data ?? []).filter((u) => {
      if (statusFilter === "active" && !u.active) return false;
      if (statusFilter === "off" && u.active) return false;
      if (roleFilter !== "all" && uiRoleOf(u) !== roleFilter) return false;
      if (q && !u.full_name.toLowerCase().includes(q) && !u.email.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [users.data, search, roleFilter, statusFilter]);

  const copyPw = async (pw: string) => {
    try {
      await navigator.clipboard.writeText(pw);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback: user can click select-all code
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="max-w-3xl text-sm text-slate-700">
          Each login has one role. Super Admins and Admins see every account and require two-step sign-in; only Super Admins can manage Super Admin accounts. Staff and Certifiers see the accounts you tick. A Client login sees one account only. Turn a login off instead of deleting it.
        </p>
        {!editing && (
          <button type="button" className="btn btn-primary" onClick={() => setEditing({ u: {}, isNew: true })}>
            + Add user
          </button>
        )}
      </div>

      <Err e={users.error ?? access.error} />

      {tempPw && (
        <div role="status" className="card border-amber-400 bg-amber-50 space-y-2">
          <p className="font-bold text-amber-950">{tempPw.heading}</p>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm">Temporary password:</span>
            <code className="select-all rounded bg-white px-2.5 py-1 font-mono text-base border border-amber-200">{tempPw.password}</code>
            <button type="button" className="btn btn-secondary h-8 min-h-8 px-2.5 text-xs" onClick={() => void copyPw(tempPw.password)}>
              {copied ? "Copied" : "Copy"}
            </button>
          </div>
          <p className="text-xs text-amber-950">Copy it now. It is shown once and never stored. The person must change it when they first sign in.</p>
          <button type="button" className="btn btn-secondary h-8 min-h-8 px-3 text-xs" onClick={() => setTempPw(null)}>I copied it</button>
        </div>
      )}

      {editing && (
        <Editor
          key={editing.isNew ? "new" : editing.u.id}
          u={editing.u}
          access={editing.isNew ? [] : acc.filter((a) => a.user_id === editing.u.id)}
          isNew={editing.isNew}
          callerIsSuperAdmin={isSuperAdmin}
          onTempPassword={(info) => { setCopied(false); setTempPw(info); }}
          onDone={() => setEditing(null)}
        />
      )}

      {/* Search & Filter */}
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-56 flex-1">
          <label className="label text-xs" htmlFor="u-search">Search name or email</label>
          <input id="u-search" className="field h-9 min-h-9 text-sm" placeholder="Filter logins…" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <div>
          <label className="label text-xs" htmlFor="u-role-f">Role</label>
          <select id="u-role-f" className="field h-9 min-h-9 text-sm" value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)}>
            <option value="all">All roles</option>
            {(["super_admin", "admin", "staff", "evaluator", "client"] as UiRole[]).map((r) => (
              <option key={r} value={r}>{UI_ROLE_LABEL[r]}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="label text-xs" htmlFor="u-status-f">Status</label>
          <select id="u-status-f" className="field h-9 min-h-9 text-sm" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as "active" | "off" | "all")}>
            <option value="active">On ({(users.data ?? []).filter((u) => u.active).length})</option>
            <option value="off">Off ({(users.data ?? []).filter((u) => !u.active).length})</option>
            <option value="all">All ({users.data?.length ?? 0})</option>
          </select>
        </div>
      </div>

      <div className="card overflow-x-auto p-0">
        <table className="w-full text-left text-sm">
          <caption className="sr-only">Logins</caption>
          <thead className="bg-slate-100">
            <tr>
              <th className="p-3">Name</th>
              <th className="p-3">Email</th>
              <th className="p-3">Role</th>
              <th className="p-3">Access</th>
              <th className="p-3">Status</th>
              <th className="p-3" />
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr><td colSpan={6} className="p-4 text-center text-slate-500">No logins match this filter.</td></tr>
            ) : filtered.map((u) => {
              const roleKey = uiRoleOf(u);
              const lockedForRegularAdmin = u.is_super_admin && !isSuperAdmin;
              return (
                <tr key={u.id} className="border-t border-slate-200">
                  <td className="p-3 font-semibold">{u.full_name}</td>
                  <td className="p-3">{u.email}</td>
                  <td className="p-3">
                    {roleKey === "super_admin" ? (
                      <span className="badge bg-navy-100 text-navy-900 font-semibold">Super Admin</span>
                    ) : (
                      UI_ROLE_LABEL[roleKey]
                    )}
                  </td>
                  <td className="p-3 text-slate-700">{accessSummary(u)}</td>
                  <td className="p-3">
                    <span className={`badge ${u.active ? "badge-ok" : "badge-bad"}`}>{u.active ? "On" : "Off"}</span>
                    {u.must_change_password && <span className="badge badge-warn ml-1">New password due</span>}
                  </td>
                  <td className="p-3 text-right">
                    {lockedForRegularAdmin ? (
                      <span className="text-xs font-medium text-slate-400" title="Only a Super Admin can modify a Super Admin account">
                        Protected
                      </span>
                    ) : (
                      <button type="button" className="btn btn-secondary h-8 min-h-8 px-3 text-xs" onClick={() => setEditing({ u, isNew: false })} aria-label={`Edit ${u.full_name}`}>
                        Edit
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
