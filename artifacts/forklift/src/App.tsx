import type { ReactElement } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { useAuth } from "@/auth/AuthProvider";
import { LoadingScreen, MfaChallengeScreen, MfaEnrollScreen, SetPasswordScreen, SignInScreen } from "@/auth/screens";
import { DashboardPage } from "@/pages/DashboardPage";
import { ReportsPage } from "@/pages/ReportsPage";
import { ActivityPage } from "@/pages/ActivityPage";
import { AccountsPage } from "@/pages/AccountsPage";
import { EmployeesPage } from "@/pages/EmployeesPage";
import { AddEmployeePage } from "@/pages/AddEmployeePage";
import { ImportPage } from "@/pages/ImportPage";
import { PhotosPage } from "@/pages/PhotosPage";
import { RecordsPage } from "@/pages/RecordsPage";
import { SchedulePage } from "@/pages/SchedulePage";
import { CalendarPage } from "@/pages/CalendarPage";
import { InboxPage } from "@/pages/InboxPage";
import { EvalsPage } from "@/pages/EvalsPage";
import { OverridesPage } from "@/pages/OverridesPage";
import { BadgesPage } from "@/pages/BadgesPage";
import { ListsPage } from "@/pages/ListsPage";
import { EquipmentListsPage } from "@/pages/EquipmentListsPage";
import { EquipmentCombosPage } from "@/pages/EquipmentCombosPage";
import { EquipmentByLocationPage } from "@/pages/EquipmentByLocationPage";
import { CertifiersPage } from "@/pages/CertifiersPage";
import { DocumentationTypesPage } from "@/pages/DocumentationTypesPage";
import { CertificationTypesPage } from "@/pages/CertificationTypesPage";
import { ReasonListsPage } from "@/pages/ReasonListsPage";
import { SettingsPage } from "@/pages/SettingsPage";
import { BullhornPage } from "@/pages/BullhornPage";
import { UsersPage } from "@/pages/UsersPage";
import { Placeholder } from "@/pages/Placeholder";
import { ROUTES } from "@/routes";
import { Shell } from "@/shell/Shell";
import { useVisibleRoutes } from "@/shell/useVisibleRoutes";

const PAGES: Record<string, ReactElement> = {
  "/": <DashboardPage />,
  "/reports": <ReportsPage />,
  "/activity": <ActivityPage />,
  "/setup/accounts": <AccountsPage />,
  "/setup/equipment-lists": <EquipmentListsPage />,
  "/setup/equipment-combos": <EquipmentCombosPage />,
  "/setup/equipment-by-location": <EquipmentByLocationPage />,
  "/setup/certifiers": <CertifiersPage />,
  "/setup/doc-types": <DocumentationTypesPage />,
  "/setup/cert-types": <CertificationTypesPage />,
  "/setup/reasons": <ReasonListsPage />,
  "/employees": <EmployeesPage />,
  "/employees/add": <AddEmployeePage />,
  "/import": <ImportPage />,
  "/photos": <PhotosPage />,
  "/records": <RecordsPage />,
  "/schedule": <SchedulePage />,
  "/calendar": <CalendarPage />,
  "/inbox": <InboxPage />,
  "/evals": <EvalsPage />,
  "/overrides": <OverridesPage />,
  "/badges": <BadgesPage />,
  "/setup/lists": <ListsPage />,
  "/setup/users": <UsersPage />,
  "/setup/settings": <SettingsPage />,
  "/setup/bullhorn": <BullhornPage />,
};

function Routed() {
  const visible = useVisibleRoutes();
  const canEmployees = visible.some((r) => r.path === "/employees");
  const canRecords = visible.some((r) => r.path === "/records");
  return (
    <Routes>
      <Route element={<Shell />}>
        {ROUTES.filter((r) => visible.includes(r)).map((r) => <Route key={r.path} path={r.path} element={PAGES[r.path] ?? <Placeholder />} />)}
        {canEmployees && <Route path="/employees/:id" element={<EmployeesPage />} />}
        {canRecords && <Route path="/records/:employeeId" element={<RecordsPage />} />}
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
