import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/auth/AuthProvider";
import { plainMessage } from "@/lib/errors";
import { ROLE_LABEL, type Role } from "@/auth/permissions";
import { setupApi } from "@/data/setup";
import { usersApi, type AccessRow, type UserRow } from "@/data/users";

const ROLES: Role[] = ["admin", "staff", "evaluator", "client"];
/** Levels this screen edits. Other levels (branch, division, location) are kept exactly as they are. */
const EDITED = new Set(["customer", "campus"]);

function Err({ e }: { e: unknown }) {
  return e ? <p role="alert" className="mt-2 text-sm font-semibold text-red-800">{plainMessage(e)}</p> : null;
}

function Editor({ u, access, isNew, onDone }: { u: Partial<UserRow> & { email: string }; access: AccessRow[]; isNew: boolean; onDone: () => void }) {
  const { profile } = useAuth();
  const qc = useQueryClient();
  const accounts = useQuery({ queryKey: ["setup-accounts"], queryFn: setupApi.accounts });
  const groups = useQuery({ queryKey: ["setup-groups"], queryFn: setupApi.groups });
  const [name, setName] = useState(u.full_name ?? "");
  const [role, setRole] = useState<Role>((u.role as Role) ?? "staff");
  const [active, setActive] = useState(u.active ?? true);
  const [all, setAll] = useState(u.all_customers ?? false);
  const [clientId, setClientId] = useState(u.client_id ?? "");
  const [cust, setCust] = useState(new Set(access.filter((a) => a.level === "customer").map((a) => a.target_id)));
  const [camp, setCamp] = useState(new Set(access.filter((a) => a.level === "campus").map((a) => a.target_id)));
  const kept = access.filter((a) => !EDITED.has(a.level));
  const isClient = role === "client";
  const self = profile?.id === u.id;

  const toggle = (s: Set<string>, set: (n: Set<string>) => void, id: string) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); set(n); };
  const save = useMutation({
    mutationFn: () => usersApi.save({
      email: u.email, fullName: name, role, active, all: all && !isClient, clientId: isClient ? clientId : null,
      access: [...kept.map((a) => ({ level: a.level, id: a.target_id })), ...[...cust].map((id) => ({ level: "customer", id })), ...[...camp].map((id) => ({ level: "campus", id }))],
    }),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ["users"] }); void qc.invalidateQueries({ queryKey: ["user-access"] }); onDone(); },
  });

  return (
    <form className="card space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }} aria-label={`Access for ${u.email}`}>
      <h3 className="text-lg font-bold">{isNew ? "Set up" : "Edit"} {u.email}</h3>
      <div className="grid gap-3 sm:grid-cols-3">
        <div><label className="label" htmlFor="u-name">Full name</label><input id="u-name" required className="field" value={name} onChange={(e) => setName(e.target.value)} /></div>
        <div><label className="label" htmlFor="u-role">Role</label>
          <select id="u-role" className="field" value={role} onChange={(e) => setRole(e.target.value as Role)} disabled={self}>
            {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</select></div>
        <div className="flex items-end"><label className="flex min-h-11 items-center gap-2 font-semibold"><input type="checkbox" className="h-5 w-5" checked={active} disabled={self} onChange={(e) => setActive(e.target.checked)} />Login is on</label></div>
      </div>

      {isClient ? (
        <div className="max-w-md">
          <label className="label" htmlFor="u-client">Client account (required)</label>
          <select id="u-client" required className="field" value={clientId} onChange={(e) => setClientId(e.target.value)}>
            <option value="">Choose…</option>{accounts.data?.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
          <p className="mt-1 text-sm text-slate-700">A Client login sees its own account only. To limit it further, tick specific groups below.</p>
        </div>
      ) : (
        <label className="flex min-h-11 items-center gap-2 font-semibold"><input type="checkbox" className="h-5 w-5" checked={all} onChange={(e) => setAll(e.target.checked)} />All accounts</label>
      )}

      {!all || isClient ? (
        <div className="grid gap-4 sm:grid-cols-2">
          {!isClient && (
            <fieldset><legend className="label">Accounts</legend>
              {accounts.data?.map((a) => <label key={a.id} className="flex min-h-11 items-center gap-2"><input type="checkbox" className="h-5 w-5" checked={cust.has(a.id)} onChange={() => toggle(cust, setCust, a.id)} />{a.name}</label>)}
            </fieldset>)}
          <fieldset><legend className="label">Groups {isClient ? "(optional)" : "(only these, not the whole account)"}</legend>
            {groups.data?.filter((g) => !isClient || g.client_id === clientId).map((g) => <label key={g.id} className="flex min-h-11 items-center gap-2"><input type="checkbox" className="h-5 w-5" checked={camp.has(g.id)} onChange={() => toggle(camp, setCamp, g.id)} />{g.name}</label>)}
          </fieldset>
        </div>
      ) : <p className="text-sm text-slate-700">This login sees every account.</p>}
      {kept.length > 0 && <p className="text-sm text-slate-700">{kept.length} other access setting{kept.length > 1 ? "s" : ""} (division, branch or location) will stay as they are.</p>}
      <div className="flex gap-2"><button className="btn btn-primary" disabled={save.isPending}>Save</button><button type="button" className="btn btn-secondary" onClick={onDone}>Cancel</button></div>
      <Err e={save.error} />
    </form>
  );
}

export function UsersPage() {
  const users = useQuery({ queryKey: ["users"], queryFn: usersApi.users });
  const access = useQuery({ queryKey: ["user-access"], queryFn: usersApi.access });
  const [editing, setEditing] = useState<{ u: Partial<UserRow> & { email: string }; isNew: boolean } | null>(null);
  const [email, setEmail] = useState("");
  const [created, setCreated] = useState<{ email: string; password: string } | null>(null);
  const create = useMutation({
    mutationFn: (e: string) => usersApi.createLogin(e),
    onSuccess: (password, e) => { setCreated({ email: e, password }); setEditing({ u: { email: e }, isNew: true }); setEmail(""); },
  });
  const acc = access.data ?? [];

  return (
    <div className="space-y-6">
      <p className="max-w-3xl text-slate-700">Each login has one role. Staff and Certifiers see the accounts you tick. A Client login sees one account only. Turn a login off instead of deleting it.</p>
      <Err e={users.error ?? access.error} />

      {created && (
        <div role="status" className="card border-amber-400 bg-amber-50">
          <p className="font-bold">Login created for {created.email}</p>
          <p>Temporary password: <code className="select-all rounded bg-white px-2 py-1 font-mono text-base">{created.password}</code></p>
          <p className="text-sm">Copy it now. It is shown once and is not stored. The person must change it when they first sign in. Then finish their role and access below.</p>
          <button type="button" className="btn btn-secondary mt-2" onClick={() => setCreated(null)}>I copied it</button>
        </div>
      )}
      {editing && <Editor key={editing.u.email} u={editing.u} access={acc.filter((a) => a.user_id === editing.u.id)} isNew={editing.isNew} onDone={() => setEditing(null)} />}

      <form className="card flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); create.mutate(email); }}>
        <div className="min-w-64 flex-1"><label className="label" htmlFor="new-email">Add a login (email)</label><input id="new-email" type="email" required className="field" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
        <button className="btn btn-primary" disabled={create.isPending}>Create login</button>
        <div className="w-full"><Err e={create.error} /></div>
      </form>

      <div className="card overflow-x-auto p-0">
        <table className="w-full text-left text-sm">
          <caption className="sr-only">Logins</caption>
          <thead className="bg-slate-100"><tr><th className="p-3">Name</th><th className="p-3">Email</th><th className="p-3">Role</th><th className="p-3">Status</th><th className="p-3" /></tr></thead>
          <tbody>
            {users.data?.map((u) => (
              <tr key={u.id} className="border-t border-slate-200">
                <td className="p-3 font-semibold">{u.full_name}</td><td className="p-3">{u.email}</td>
                <td className="p-3">{ROLE_LABEL[u.role as Role] ?? u.role}</td>
                <td className="p-3"><span className={`badge ${u.active ? "badge-ok" : "badge-bad"}`}>{u.active ? "On" : "Off"}</span>{u.must_change_password && <span className="badge badge-warn ml-1">New password due</span>}</td>
                <td className="p-3"><button type="button" className="btn btn-secondary" onClick={() => setEditing({ u, isNew: false })} aria-label={`Edit ${u.full_name}`}>Edit</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
