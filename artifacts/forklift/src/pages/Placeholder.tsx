import { useLocation } from "react-router-dom";
import { ROUTES } from "@/routes";

export function Placeholder() {
  const r = ROUTES.find((x) => x.path === useLocation().pathname);
  return (
    <div className="card max-w-2xl">
      <h2 className="text-xl font-bold">{r?.title}</h2>
      <p className="mt-2 text-slate-700">{r?.blurb}</p>
      <p className="mt-4"><span className="badge badge-off">Not built yet</span></p>
    </div>
  );
}
