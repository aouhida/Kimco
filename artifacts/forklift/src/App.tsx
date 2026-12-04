import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { useAuth } from "@/auth/AuthProvider";
import { LoadingScreen, MfaChallengeScreen, MfaEnrollScreen, SetPasswordScreen, SignInScreen } from "@/auth/screens";
import { Placeholder } from "@/pages/Placeholder";
import { ROUTES } from "@/routes";
import { Shell } from "@/shell/Shell";
import { useVisibleRoutes } from "@/shell/useVisibleRoutes";

function Routed() {
  const visible = useVisibleRoutes();
  return (
    <Routes>
      <Route element={<Shell />}>
        {ROUTES.filter((r) => visible.includes(r)).map((r) => <Route key={r.path} path={r.path} element={<Placeholder />} />)}
        <Route path="*" element={<Navigate to={visible[0]?.path ?? "/"} replace />} />
      </Route>
    </Routes>
  );
}

export function App() {
  const { state } = useAuth();
  switch (state.phase) {
    case "loading": return <LoadingScreen />;
    case "signed-out": return <SignInScreen />;
    case "mfa-enroll": return <MfaEnrollScreen />;
    case "mfa-challenge": return <MfaChallengeScreen factorId={state.factorId} />;
    case "must-change": return <SetPasswordScreen reason={state.reason} />;
    case "ready": return <BrowserRouter><Routed /></BrowserRouter>;
  }
}
