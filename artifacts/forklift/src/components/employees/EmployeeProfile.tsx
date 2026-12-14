import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/auth/AuthProvider";
import { plainMessage } from "@/lib/errors";
import { todayInTz, type CalAppt } from "@/calendar/calendarLogic";
import { employeesApi, type RosterEmployee } from "@/data/employees";
import { recordsApi } from "@/data/records";
import { evalsApi } from "@/data/evals";
import { appointmentsApi } from "@/data/appointments";
import { setupApi } from "@/data/setup";
import { listsApi } from "@/data/lists";
import { badgesApi } from "@/data/badges";
import { buildDuplicateCodeSet, formatLocationCode } from "@/employees/employeeHelpers";
import { ScheduleEvalDialog } from "@/components/calendar/ScheduleEvalDialog";
import { ProfileHeader } from "./ProfileHeader";
import { ProfileActions } from "./ProfileActions";
import { EditDetailsForm } from "./EditDetailsForm";
import { RecordsSection } from "./RecordsSection";
import { CertificationsSection } from "./CertificationsSection";
import { HomeLocationSection } from "./HomeLocationSection";
import { StatusSection } from "./StatusSection";
import { AppointmentsSection } from "./AppointmentsSection";
import { EvalsSection } from "./EvalsSection";
import { ContactSection } from "./ContactSection";
import { LocationHistory } from "./LocationHistory";
import { PhotoCropDialog } from "./PhotoCropDialog";
import { RemovePhotoDialog } from "./RemovePhotoDialog";
import { CertificateModal } from "./CertificateModal";
import { printEmployeeBadges, printEmployeeRecord } from "./printEmployee";

interface Props {
  employeeId: string;
  /** Optional pre-loaded employee row from the roster so the header renders immediately (EMP-50). */
  initialEmployee?: RosterEmployee | null;
  onClose: () => void;
  closeLabel?: string;
}

/**
 * Standalone Employee Profile panel (Part B).
 * Loads each section via its own TanStack Query keyed by employeeId so the panel paints at once
 * and switching people never leaks stale data from an earlier selection (EMP-50, EMP-51).
 */
export function EmployeeProfile({ employeeId, initialEmployee, onClose, closeLabel }: Props) {
  const { role, isSuperAdmin, can, profile } = useAuth();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const panelRef = useRef<HTMLElement | null>(null);

  const [editingDetails, setEditingDetails] = useState(false);
  const [openAddRecordSignal, setOpenAddRecordSignal] = useState(0);
  const [schedOpen, setSchedOpen] = useState(false);
  const [editAppt, setEditAppt] = useState<CalAppt | null>(null);
  const [certModalOpen, setCertModalOpen] = useState(false);
  const [photoDialog, setPhotoDialog] = useState<{ open: boolean; mode: "camera" | "file"; file: File | null }>({
    open: false,
    mode: "file",
    file: null,
  });
  const [removePhotoOpen, setRemovePhotoOpen] = useState(false);
  const [printingRecord, setPrintingRecord] = useState(false);
  const [printingBadge, setPrintingBadge] = useState(false);
  const [actionNotice, setActionNotice] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  // Reset local UI state & move focus to panel when switching employeeId
  useEffect(() => {
    setEditingDetails(false);
    setOpenAddRecordSignal(0);
    setActionNotice(null);
    setSchedOpen(false);
    setEditAppt(null);
    setCertModalOpen(false);
    setRemovePhotoOpen(false);
    panelRef.current?.focus();
  }, [employeeId]);

  // Permissions (A10)
  const isClient = role === "client";
  const isAdmin = role === "admin";
  const canPhotos = can("photos") >= 1;
  const canUploadPhoto = can("photo_upload") >= 1;
  const canTestsView = can("tests") >= 1;
  const canTestsEdit = can("tests") === 2;
  const canTestScans = can("test_scans") >= 1;
  const canEmpEdit = can("employees") === 2;
  const canSchedule = !isClient && can("schedule") >= 1;
  const canRecordEval = can("evals") >= 1;
  const canEvalsView = can("report_activity") >= 1;
  const canEvalCorrect = can("eval_correct") >= 1;
  const canViewCert = can("certificate") >= 1;
  const canPrintBadge = can("badges") === 2;

  // Shared lookup queries
  const groupsQ = useQuery({ queryKey: ["setup-groups"], queryFn: setupApi.groups });
  const locationsQ = useQuery({ queryKey: ["setup-locations"], queryFn: setupApi.locations });
  const agenciesQ = useQuery({ queryKey: ["agencies"], queryFn: listsApi.agencies.list });
  const docTypesQ = useQuery({ queryKey: ["doc-types-all"], queryFn: listsApi.docTypes, enabled: canTestsView });
  const gateRulesQ = useQuery({ queryKey: ["gate-rules"], queryFn: listsApi.gateRules, enabled: canTestsView });
  const certTypesQ = useQuery({ queryKey: ["cert-types-full"], queryFn: appointmentsApi.certTypes });
  const evaluatorsQ = useQuery({ queryKey: ["evaluators"], queryFn: appointmentsApi.evaluators, enabled: !isClient });
  const settingsQ = useQuery({ queryKey: ["app-settings"], queryFn: listsApi.settings });

  const isCertifier =
    role === "evaluator" ||
    (evaluatorsQ.data ?? []).some((e) => profile?.id && e.user_id === profile.id);
  const canSeeAppointments = !isClient && (can("calendar") >= 1 || can("schedule") >= 1 || isCertifier);

  // Person record (uses initialEmployee immediately if passed, and stays in sync on refreshes)
  const empQ = useQuery({
    queryKey: ["employee-one", employeeId],
    queryFn: () => employeesApi.one(employeeId),
    initialData: initialEmployee ?? undefined,
  });
  const employee = empQ.data ?? initialEmployee ?? null;

  // Section queries — each keyed by employeeId so React Query prevents any cross-person race (EMP-51)
  const photoUrlQ = useQuery({
    queryKey: ["emp-photo-url", employeeId, employee?.photo_path],
    queryFn: () => employeesApi.signedPhotoUrl(employee!.photo_path!),
    enabled: canPhotos && Boolean(employee?.photo_path),
    staleTime: 8 * 60 * 1000,
    retry: false,
  });

  const recordsQ = useQuery({
    queryKey: ["emp-records", employeeId],
    queryFn: () => recordsApi.forEmployee(employeeId),
    enabled: canTestsView,
  });

  const certsQ = useQuery({
    queryKey: ["certs", employeeId],
    queryFn: () => evalsApi.certsFor(employeeId),
  });

  const apptsQ = useQuery({
    queryKey: ["emp-appts", employeeId],
    queryFn: () => appointmentsApi.forEmployee(employeeId),
    enabled: canSeeAppointments,
  });

  const evalsQ = useQuery({
    queryKey: ["emp-evals", employeeId],
    queryFn: () => evalsApi.evalLogFor(employeeId),
    enabled: canEvalsView,
  });

  const transfersQ = useQuery({
    queryKey: ["emp-transfers", employeeId],
    queryFn: () => employeesApi.transfersFor(employeeId),
    enabled: canEmpEdit,
  });

  // Lookup maps & D2 duplicate code set
  const locations = locationsQ.data ?? [];
  const groups = groupsQ.data ?? [];
  const locById = useMemo(() => new Map(locations.map((l) => [l.id, l])), [locations]);
  const groupById = useMemo(() => new Map(groups.map((g) => [g.id, g])), [groups]);
  const dupCodes = useMemo(() => buildDuplicateCodeSet(locations), [locations]);

  const homeLoc = employee ? locById.get(employee.home_building_id) : undefined;
  const homeGroup = homeLoc ? groupById.get(homeLoc.campus_id) : undefined;
  const todayIso = todayInTz(homeGroup?.timezone);
  const agencyName = (agenciesQ.data ?? []).find((a) => a.id === employee?.agency_id)?.name ?? "—";
  const locationLabel = employee
    ? formatLocationCode(employee.home_building_id, locById, groupById, dupCodes)
    : "—";

  // Refresh both this profile and the roster cache (EMP-40)
  const refreshPerson = async (opts?: { certs?: boolean; records?: boolean; evals?: boolean; appts?: boolean; transfers?: boolean; photo?: boolean }) => {
    const fresh = await employeesApi.one(employeeId);
    if (fresh) {
      qc.setQueryData(["employee-one", employeeId], fresh);
      qc.setQueryData<RosterEmployee[]>(["employees-roster"], (prev) =>
        prev ? prev.map((row) => (row.id === employeeId ? fresh : row)) : prev
      );
    } else {
      void qc.invalidateQueries({ queryKey: ["employees-roster"] });
    }
    void qc.invalidateQueries({ queryKey: ["people"] });
    if (opts?.records) {
      void qc.invalidateQueries({ queryKey: ["emp-records", employeeId] });
      void qc.invalidateQueries({ queryKey: ["employees-test-status"] });
    }
    if (opts?.certs) void qc.invalidateQueries({ queryKey: ["certs", employeeId] });
    if (opts?.evals) void qc.invalidateQueries({ queryKey: ["emp-evals", employeeId] });
    if (opts?.appts) {
      void qc.invalidateQueries({ queryKey: ["emp-appts", employeeId] });
      void qc.invalidateQueries({ queryKey: ["cal-appts"] });
    }
    if (opts?.transfers) void qc.invalidateQueries({ queryKey: ["emp-transfers", employeeId] });
    if (opts?.photo) void qc.invalidateQueries({ queryKey: ["emp-photo-url", employeeId] });
  };

  // Print record ready once all visible sections have loaded
  const printRecordReady =
    Boolean(employee) &&
    !certsQ.isLoading &&
    (!canTestsView || !recordsQ.isLoading) &&
    (!canEvalsView || !evalsQ.isLoading);

  const handlePrintRecord = async () => {
    if (!employee) return;
    setActionNotice(null);
    setPrintingRecord(true);
    try {
      const logoPath = settingsQ.data?.logo_path ?? null;
      const logoUrl = logoPath ? await badgesApi.signed("app-assets", logoPath) : null;
      await printEmployeeRecord({
        employee,
        agencyName,
        homeLocationLabel: locationLabel,
        homeGroupName: homeGroup?.name ?? "",
        photoUrl: canPhotos ? (photoUrlQ.data ?? null) : null,
        logoUrl,
        printedBy: profile?.full_name ?? profile?.email ?? "User",
        canPhotos,
        canTests: canTestsView,
        canEvals: canEvalsView,
        records: recordsQ.data ?? [],
        certs: certsQ.data ?? [],
        evals: evalsQ.data ?? [],
        docTypes: docTypesQ.data ?? [],
        certTypes: certTypesQ.data ?? [],
        locById,
        groupById,
        dupCodes,
      });
    } catch (e) {
      setActionNotice({ kind: "err", text: plainMessage(e) });
    } finally {
      setPrintingRecord(false);
    }
  };

  const handlePrintBadge = async () => {
    if (!employee) return;
    setActionNotice(null);
    setPrintingBadge(true);
    try {
      const res = await printEmployeeBadges({
        employee,
        agencyName,
        logoPath: settingsQ.data?.logo_path ?? null,
      });
      setActionNotice({ kind: "ok", text: res.message });
    } catch (e) {
      setActionNotice({ kind: "err", text: plainMessage(e) });
    } finally {
      setPrintingBadge(false);
    }
  };

  if (empQ.isLoading && !employee) {
    return (
      <section ref={panelRef} tabIndex={-1} className="card space-y-3 focus:outline-none">
        <div className="flex items-center justify-between">
          <p role="status" className="text-sm text-slate-600">Loading employee…</p>
          <button type="button" className="btn btn-secondary min-h-9 h-9 px-3 text-sm" onClick={onClose}>
            {closeLabel ?? "Close"}
          </button>
        </div>
      </section>
    );
  }

  if (!employee) {
    return (
      <section ref={panelRef} tabIndex={-1} className="card space-y-3 focus:outline-none">
        <div className="flex items-center justify-between">
          <p role="alert" className="text-sm font-semibold text-red-800">
            {empQ.error ? plainMessage(empQ.error) : "Employee not found or outside your access."}
          </p>
          <button type="button" className="btn btn-secondary min-h-9 h-9 px-3 text-sm" onClick={onClose}>
            {closeLabel ?? "Close"}
          </button>
        </div>
      </section>
    );
  }

  const schedPersonRow = {
    employee_id: employee.id,
    bullhorn_id: employee.bullhorn_id,
    first_name: employee.first_name,
    last_name: employee.last_name,
    employee_status: employee.status,
    building: homeLoc?.code ?? null,
    campus: homeGroup?.name ?? null,
    cert_status: null,
    expires_on: null,
    days_left: null,
    bldg_list: null,
    home_building_id: employee.home_building_id,
  };

  return (
    <section
      ref={panelRef}
      tabIndex={-1}
      aria-labelledby="emp-profile-heading"
      className="card space-y-4 overflow-y-auto focus:outline-none focus-visible:ring-2 focus-visible:ring-navy-700"
      style={{ maxHeight: "calc(100vh - 150px)" }}
    >
      <ProfileHeader
        employee={employee}
        agencyName={agencyName}
        locationLabel={locationLabel}
        showPhoto={canPhotos}
        canUploadPhoto={canUploadPhoto}
        photoUrl={photoUrlQ.data ?? null}
        photoLoading={photoUrlQ.isLoading}
        photoError={photoUrlQ.isError}
        onAddPhoto={() => setPhotoDialog({ open: true, mode: "file", file: null })}
        onClose={onClose}
        closeLabel={closeLabel}
      />

      <ProfileActions
        employee={employee}
        canSchedule={canSchedule}
        canRecordEval={canRecordEval}
        canAddRecord={canTestsEdit}
        canViewCertificate={canViewCert}
        canEditDetails={canEmpEdit}
        canUploadPhoto={canUploadPhoto}
        canRemovePhoto={isAdmin}
        canPrintBadge={canPrintBadge}
        printRecordReady={printRecordReady}
        printingRecord={printingRecord}
        printingBadge={printingBadge}
        editingDetails={editingDetails}
        onScheduleEval={() => setSchedOpen(true)}
        onRecordEval={() => navigate(`/evals?employee=${employee.id}`)}
        onAddRecord={() => setOpenAddRecordSignal((n) => n + 1)}
        onViewCertificate={() => setCertModalOpen(true)}
        onPrintRecord={() => void handlePrintRecord()}
        onToggleEditDetails={() => setEditingDetails((v) => !v)}
        onTakePhoto={() => setPhotoDialog({ open: true, mode: "camera", file: null })}
        onChoosePhotoFile={(file) => setPhotoDialog({ open: true, mode: "file", file })}
        onRemovePhoto={() => setRemovePhotoOpen(true)}
        onPrintBadge={() => void handlePrintBadge()}
      />

      {actionNotice && (
        <p
          role={actionNotice.kind === "err" ? "alert" : "status"}
          className={`rounded-md px-3 py-2 text-xs font-semibold ${
            actionNotice.kind === "err" ? "bg-red-50 text-red-800" : "bg-emerald-50 text-emerald-900"
          }`}
        >
          {actionNotice.text}
        </p>
      )}

      {/* A6 #1: Edit details */}
      {canEmpEdit && editingDetails && (
        <EditDetailsForm
          employee={employee}
          agencies={agenciesQ.data ?? []}
          onClose={() => setEditingDetails(false)}
          onSaved={() => void refreshPerson()}
        />
      )}

      {/* A6 #2: Training and certification records */}
      {canTestsView && (
        <RecordsSection
          employee={employee}
          records={recordsQ.data}
          isLoading={recordsQ.isLoading}
          error={recordsQ.error}
          docTypes={docTypesQ.data ?? []}
          gateRules={gateRulesQ.data ?? []}
          certTypes={certTypesQ.data ?? []}
          locations={locations}
          locById={locById}
          groupById={groupById}
          dupCodes={dupCodes}
          canEdit={canTestsEdit}
          canOpenFiles={canTestScans}
          todayIso={todayIso}
          openAddSignal={openAddRecordSignal}
          onChanged={() => void refreshPerson({ records: true })}
        />
      )}

      {/* A6 #3: Certifications (always shown) */}
      <CertificationsSection
        certs={certsQ.data}
        isLoading={certsQ.isLoading}
        error={certsQ.error}
        locById={locById}
        groupById={groupById}
        dupCodes={dupCodes}
      />

      {/* A6 #4: Home location */}
      {canEmpEdit && (
        <HomeLocationSection
          employee={employee}
          locations={locations}
          groups={groups}
          locById={locById}
          groupById={groupById}
          dupCodes={dupCodes}
          onMoved={() => void refreshPerson({ transfers: true })}
        />
      )}

      {/* A6 #5: Terminate or rehire */}
      {canEmpEdit && (
        <StatusSection
          employee={employee}
          todayIso={todayIso}
          onStatusChanged={() => void refreshPerson({ certs: true })}
        />
      )}

      {/* A6 #6: Eval appointments */}
      {canSeeAppointments && (
        <AppointmentsSection
          appointments={apptsQ.data}
          isLoading={apptsQ.isLoading}
          error={apptsQ.error}
          locById={locById}
          groupById={groupById}
          dupCodes={dupCodes}
          onEditAppt={canSchedule ? (a) => setEditAppt(a) : undefined}
          onRefresh={() => void refreshPerson({ appts: true })}
        />
      )}

      {/* A6 #7: Evals */}
      {canEvalsView && (
        <EvalsSection
          employeeId={employee.id}
          isActiveEmployee={employee.status === "active"}
          evals={evalsQ.data}
          isLoading={evalsQ.isLoading}
          error={evalsQ.error}
          canCorrect={canEvalCorrect}
          locById={locById}
          groupById={groupById}
          dupCodes={dupCodes}
          onCorrected={() => void refreshPerson({ certs: true, evals: true })}
        />
      )}

      {/* A11: Bullhorn Contact & Refresh (Super Admin only) */}
      {isSuperAdmin && (
        <ContactSection
          employee={employee}
          onRefreshed={() => void refreshPerson()}
        />
      )}

      {/* A6 #8: See activity for this person (Admin only) */}
      {isAdmin && (
        <section className="border-b border-slate-200 pb-3">
          <Link
            to={`/activity?q=${employee.bullhorn_id}`}
            className="text-xs font-semibold text-navy-700 underline hover:text-navy-900"
          >
            See activity for this person
          </Link>
        </section>
      )}

      {/* A6 #9: Location history */}
      {canEmpEdit && (
        <LocationHistory
          transfers={transfersQ.data}
          isLoading={transfersQ.isLoading}
          error={transfersQ.error}
          locById={locById}
          groupById={groupById}
          dupCodes={dupCodes}
        />
      )}

      {/* Shared dialogs */}
      <ScheduleEvalDialog
        open={schedOpen || Boolean(editAppt)}
        initialPerson={editAppt ? null : schedPersonRow}
        editAppt={editAppt}
        initialDate={todayIso}
        onClose={() => {
          setSchedOpen(false);
          setEditAppt(null);
        }}
        onSaved={() => void refreshPerson({ appts: true })}
      />

      <CertificateModal
        open={certModalOpen}
        employee={employee}
        agencyName={agencyName}
        photoUrl={photoUrlQ.data ?? null}
        onClose={() => setCertModalOpen(false)}
      />

      <PhotoCropDialog
        open={photoDialog.open}
        mode={photoDialog.mode}
        eid={employee.bullhorn_id}
        personName={`${employee.first_name} ${employee.last_name}`}
        initialFile={photoDialog.file}
        onClose={() => setPhotoDialog({ open: false, mode: "file", file: null })}
        onSaved={() => void refreshPerson({ photo: true })}
      />

      {isAdmin && employee.photo_path && (
        <RemovePhotoDialog
          open={removePhotoOpen}
          employeeId={employee.id}
          eid={employee.bullhorn_id}
          personName={`${employee.first_name} ${employee.last_name}`}
          photoPath={employee.photo_path}
          onClose={() => setRemovePhotoOpen(false)}
          onRemoved={() => void refreshPerson({ photo: true })}
        />
      )}
    </section>
  );
}
