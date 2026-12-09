import { useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { IconBell, IconKey, IconLogout, IconMenu2, IconX } from "@tabler/icons-react";
import { useAuth } from "@/auth/AuthProvider";
import { ROLE_LABEL } from "@/auth/permissions";
import { useIdleSignOut } from "@/auth/useIdleSignOut";
import { GROUP_ORDER, ROUTES } from "@/routes";
import { useVisibleRoutes } from "./useVisibleRoutes";
import { ChangePasswordDialog } from "./ChangePasswordDialog";

export function Shell() {
  const { profile, role, signOut } = useAuth();
  const routes = useVisibleRoutes();
  const [open, setOpen] = useState(false);
  const [pw, setPw] = useState(false);
  const loc = useLocation();
  const { secondsLeft, stayIn } = useIdleSignOut(true, () => void signOut({ idle: true }));
  const current =
    ROUTES.find((r) => r.path === loc.pathname) ??
    (loc.pathname.startsWith("/employees/") ? ROUTES.find((r) => r.path === "/employees") : undefined);

  const nav = (
    <nav aria-label="Main" className="space-y-5 p-4">
      {GROUP_ORDER.map((g) => {
        const items = routes.filter((r) => r.group === g);
        if (!items.length) return null;
        return (
          <div key={g}>
            <p className="mb-1 px-3 text-xs font-bold uppercase tracking-wide text-navy-200">{g}</p>
            {items.map((r) => (
              <NavLink key={r.path} to={r.path} end onClick={() => setOpen(false)}
                className={({ isActive }) => `block min-h-11 rounded-lg px-3 py-2.5 text-sm font-medium ${isActive ? "bg-white text-navy-800" : "text-white hover:bg-navy-600"}`}>
                {r.title}
              </NavLink>
            ))}
          </div>
        );
      })}
    </nav>
  );

  return (
    <div className="flex h-full">
      <aside className="hidden w-64 shrink-0 overflow-y-auto bg-navy-700 lg:block">
        <p className="p-5 text-lg font-bold text-white">Forklift Certification</p>
        {nav}
      </aside>
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button aria-label="Close menu" className="absolute inset-0 bg-black/50" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 overflow-y-auto bg-navy-700">
            <div className="flex items-center justify-between p-4"><p className="font-bold text-white">Menu</p>
              <button aria-label="Close menu" className="text-white" onClick={() => setOpen(false)}><IconX /></button></div>
            {nav}
          </aside>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-3 border-b border-slate-200 bg-white px-4 py-2">
          <button aria-label="Open menu" className="btn btn-secondary lg:hidden" onClick={() => setOpen(true)}><IconMenu2 size={20} /></button>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs text-slate-600">{current?.group ?? "Home"}</p>
            <h1 className="truncate text-lg font-bold">{current?.title ?? "Not found"}</h1>
          </div>
          {/* Client picker slot (built in Prompt 2). */}
          <div id="client-picker-slot" />
          <button className="btn btn-secondary" aria-label="Inbox, nothing new yet" disabled><IconBell size={20} /></button>
          <div className="hidden text-right sm:block">
            <p className="text-sm font-semibold">{profile?.full_name}</p>
            <p className="text-xs text-slate-600">{role ? ROLE_LABEL[role] : ""}</p>
          </div>
          <button className="btn btn-secondary" onClick={() => setPw(true)} aria-label="Change password"><IconKey size={20} /></button>
          <button className="btn btn-secondary" onClick={() => void signOut()} aria-label="Sign out"><IconLogout size={20} /></button>
        </header>
        <main className="flex-1 overflow-y-auto p-4 sm:p-6"><Outlet /></main>
      </div>
      {pw && <ChangePasswordDialog onClose={() => setPw(false)} />}
      {secondsLeft !== null && (
        <div role="alertdialog" aria-modal="true" aria-label="Signing out soon" className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="card w-full max-w-sm space-y-3">
            <h2 className="text-lg font-bold">Still there?</h2>
            <p className="text-sm">You will be signed out in {secondsLeft} seconds because nothing has happened for a while.</p>
            <button className="btn btn-primary w-full" autoFocus onClick={stayIn}>Stay signed in</button>
          </div>
        </div>
      )}
    </div>
  );
}
