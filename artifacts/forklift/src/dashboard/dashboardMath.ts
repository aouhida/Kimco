import { OPEN_STATUSES, addDaysIso, type CalAppt } from "@/calendar/calendarLogic";
import type { Account, Branch, Group, Location } from "@/data/setup";

export interface DashPerson {
  employee_id: string;
  bullhorn_id: number;
  first_name: string;
  last_name: string;
  employee_status: string;
  building: string | null;
  campus: string | null;
  home_building_id: string | null;
  has_photo: boolean;
  has_test: boolean;
  expires_on: string | null;
  days_left: number | null;
  active_lines: number;
  expired_lines: number;
  cert_status: string | null;
  last_printed: string | null;
  bldg_list: string | null;
}

export interface DashEval {
  eval_id: string;
  eval_date: string;
  passed: boolean;
  source: string;
  created_at: string;
  employee_id: string;
  building_id: string;
  evaluator_id: string;
  evaluator: string;
}

export interface DashAppt extends CalAppt {
  requested_by?: string | null;
}

export interface ScopeSelection {
  accountIds: string[];
  branchIds: string[];
  groupIds: string[];
  buildingIds: string[];
}

export const EMPTY_SCOPE: ScopeSelection = { accountIds: [], branchIds: [], groupIds: [], buildingIds: [] };

/**
 * Resolves multi-select Account/Branch/Group/Location filters into a Set of allowed building_ids.
 * Returns null when nothing is selected ("all locations").
 */
export function resolveScopeBuildingIds(
  sel: ScopeSelection,
  _accounts: Account[],
  _branches: Branch[],
  groups: Group[],
  locations: Location[]
): Set<string> | null {
  const hasAny = sel.accountIds.length > 0 || sel.branchIds.length > 0 || sel.groupIds.length > 0 || sel.buildingIds.length > 0;
  if (!hasAny) return null;

  const accSet = new Set(sel.accountIds);
  const brSet = new Set(sel.branchIds);
  const grpSet = new Set(sel.groupIds);
  const bldgSet = new Set(sel.buildingIds);
  const groupById = new Map(groups.map((g) => [g.id, g]));

  const out = new Set<string>();
  for (const l of locations) {
    if (bldgSet.size > 0 && !bldgSet.has(l.id)) continue;
    const g = groupById.get(l.campus_id);
    if (grpSet.size > 0 && !grpSet.has(l.campus_id)) continue;
    if (brSet.size > 0 && (!g?.branch_id || !brSet.has(g.branch_id))) continue;
    if (accSet.size > 0 && (!g?.client_id || !accSet.has(g.client_id))) continue;
    out.add(l.id);
  }
  return out;
}

/** Active employees only, filtered strictly by home_building_id (DASH-14, D2). */
export function filterActivePeople(people: DashPerson[], allowedBuildingIds: Set<string> | null): DashPerson[] {
  return people.filter(
    (p) => p.employee_status === "active" && (!allowedBuildingIds || (!!p.home_building_id && allowedBuildingIds.has(p.home_building_id)))
  );
}

/**
 * DASH-21: Uses v_person_status.cert_status directly (never recomputes status in browser).
 * Current + Recert due + No active certs always equals Active employees.
 */
export function computeKpis(activePeople: DashPerson[]) {
  let current = 0;
  let due = 0;
  let nocert = 0;
  let expired = 0;
  let missingTest = 0;
  let missingPhoto = 0;
  let neverPrinted = 0;

  for (const p of activePeople) {
    if (p.cert_status === "Current") current++;
    else if (p.cert_status === "Recert due") due++;
    else nocert++;

    if (p.expired_lines > 0) expired++;
    if (!p.has_test) missingTest++;
    if (!p.has_photo) missingPhoto++;
    if (p.active_lines > 0 && !p.last_printed) neverPrinted++;
  }

  return {
    active: activePeople.length,
    current,
    due,
    nocert,
    expired,
    test: missingTest,
    photo: missingPhoto,
    print: neverPrinted,
  };
}

export interface AccountBreakdownRow {
  accountId: string;
  accountName: string;
  active: number;
  current: number;
  due: number;
  nocert: number;
}

/** A11: Per-account breakdown under tiles when "All accounts" is chosen and >1 account exists. */
export function computeAccountBreakdown(
  activePeople: DashPerson[],
  accounts: Account[],
  groups: Group[],
  locations: Location[]
): AccountBreakdownRow[] {
  const locToGroup = new Map(locations.map((l) => [l.id, l.campus_id]));
  const grpToClient = new Map(groups.map((g) => [g.id, g.client_id]));
  const accMap = new Map(accounts.map((a) => [a.id, a.name]));
  const rows = new Map<string, AccountBreakdownRow>();

  for (const p of activePeople) {
    const gid = p.home_building_id ? locToGroup.get(p.home_building_id) : undefined;
    const cid = gid ? grpToClient.get(gid) : undefined;
    if (!cid) continue;
    let r = rows.get(cid);
    if (!r) {
      r = { accountId: cid, accountName: accMap.get(cid) ?? "Other", active: 0, current: 0, due: 0, nocert: 0 };
      rows.set(cid, r);
    }
    r.active++;
    if (p.cert_status === "Current") r.current++;
    else if (p.cert_status === "Recert due") r.due++;
    else r.nocert++;
  }

  return [...rows.values()].sort((a, b) => a.accountName.localeCompare(b.accountName));
}

export type FollowUpItemKey = "all" | "photo" | "test" | "scan" | "print";

export interface FollowUpPerson {
  person: DashPerson;
  evalDate: string;
  evaluatorId: string;
  evaluatorName: string;
  missingPhoto: boolean;
  missingTest: boolean;
  scanOwed: boolean;
  badgeNotPrinted: boolean;
  openTags: string[];
}

export interface FollowUpRow {
  evaluatorId: string;
  evaluatorName: string;
  isMe: boolean;
  evaluated: number;
  missingPhoto: number;
  missingTest: number;
  scanOwed: number;
  badgeNotPrinted: number;
  openCount: number;
  people: FollowUpPerson[];
}

/** DASH-30..38: Follow-ups grouped by certifier on each person's most recent eval. */
export function computeFollowUps(args: {
  activePeople: DashPerson[];
  evals: DashEval[];
  scanOwedEmployeeIds: Set<string>;
  windowDays: number | null; // null = any time
  todayIso: string;
  myEvaluatorIds: Set<string>;
  onlyMyCertifier: boolean;
}): { rows: FollowUpRow[]; totalOpenPeople: number } {
  const { activePeople, evals, scanOwedEmployeeIds, windowDays, todayIso, myEvaluatorIds, onlyMyCertifier } = args;
  const peopleById = new Map(activePeople.map((p) => [p.employee_id, p]));
  const cutoff = windowDays != null ? addDaysIso(todayIso, -windowDays) : null;

  // Most recent eval per employee: latest eval_date, tie-broken by latest created_at (DASH-33)
  const latestByEmp = new Map<string, DashEval>();
  for (const e of evals) {
    if (!peopleById.has(e.employee_id)) continue;
    const prev = latestByEmp.get(e.employee_id);
    if (!prev || e.eval_date > prev.eval_date || (e.eval_date === prev.eval_date && e.created_at > prev.created_at)) {
      latestByEmp.set(e.employee_id, e);
    }
  }

  const byEval = new Map<string, FollowUpRow>();
  let totalOpenPeople = 0;

  for (const [empId, ev] of latestByEmp) {
    if (cutoff && ev.eval_date < cutoff) continue;
    if (onlyMyCertifier && !myEvaluatorIds.has(ev.evaluator_id)) continue;
    const person = peopleById.get(empId)!;

    const missingPhoto = !person.has_photo;
    const missingTest = !person.has_test;
    const scanOwed = scanOwedEmployeeIds.has(empId);
    const badgeNotPrinted = person.active_lines > 0 && !person.last_printed;
    const openTags: string[] = [];
    if (missingPhoto) openTags.push("Missing photo");
    if (missingTest) openTags.push("Missing required test");
    if (scanOwed) openTags.push("Test scan owed");
    if (badgeNotPrinted) openTags.push("Badge not printed");

    let row = byEval.get(ev.evaluator_id);
    if (!row) {
      row = {
        evaluatorId: ev.evaluator_id,
        evaluatorName: ev.evaluator,
        isMe: myEvaluatorIds.has(ev.evaluator_id),
        evaluated: 0,
        missingPhoto: 0,
        missingTest: 0,
        scanOwed: 0,
        badgeNotPrinted: 0,
        openCount: 0,
        people: [],
      };
      byEval.set(ev.evaluator_id, row);
    }
    row.evaluated++;
    if (missingPhoto) row.missingPhoto++;
    if (missingTest) row.missingTest++;
    if (scanOwed) row.scanOwed++;
    if (badgeNotPrinted) row.badgeNotPrinted++;
    if (openTags.length > 0) {
      row.openCount++;
      totalOpenPeople++;
      row.people.push({
        person,
        evalDate: ev.eval_date,
        evaluatorId: ev.evaluator_id,
        evaluatorName: ev.evaluator,
        missingPhoto,
        missingTest,
        scanOwed,
        badgeNotPrinted,
        openTags,
      });
    }
  }

  const rows = [...byEval.values()].sort((a, b) => {
    if (a.isMe !== b.isMe) return a.isMe ? -1 : 1;
    return a.evaluatorName.localeCompare(b.evaluatorName);
  });
  for (const r of rows) {
    r.people.sort((a, b) => b.evalDate.localeCompare(a.evalDate) || a.person.last_name.localeCompare(b.person.last_name));
  }
  return { rows, totalOpenPeople };
}

/** DASH-41: My day ignores page filter; excludes canceled and declined. */
export function computeMyDay(appts: DashAppt[], myEvaluatorIds: Set<string>, todayIso: string): DashAppt[] {
  return appts
    .filter((a) => a.appt_date === todayIso && myEvaluatorIds.has(a.evaluator_id) && a.status !== "canceled" && a.status !== "declined")
    .sort((a, b) => a.appt_time.localeCompare(b.appt_time));
}

export interface WaitingItem {
  appt: DashAppt;
  hint: "accept or decline" | "answer the new time";
}

/** DASH-44: Two cases with two different hints; filtered by building_id. */
export function computeWaitingOnMe(args: {
  openAppts: DashAppt[];
  allowedBuildingIds: Set<string> | null;
  myEvaluatorIds: Set<string>;
  userId: string | null;
  isAdmin: boolean;
  canSchedule: boolean;
}): WaitingItem[] {
  const { openAppts, allowedBuildingIds, myEvaluatorIds, userId, isAdmin, canSchedule } = args;
  const out: WaitingItem[] = [];
  for (const a of openAppts) {
    if (allowedBuildingIds && !allowedBuildingIds.has(a.building_id)) continue;
    if (a.status === "requested" && myEvaluatorIds.has(a.evaluator_id)) {
      out.push({ appt: a, hint: "accept or decline" });
    } else if (a.status === "proposed" && canSchedule && (isAdmin || (!!userId && a.requested_by === userId))) {
      out.push({ appt: a, hint: "answer the new time" });
    }
  }
  return out.sort((a, b) => a.appt.appt_date.localeCompare(b.appt.appt_date) || a.appt.appt_time.localeCompare(b.appt.appt_time));
}

/** DASH-47: Active certified people expiring within window who have NO open appointment. */
export function computeReadyToSchedule(activePeople: DashPerson[], openAppts: DashAppt[], windowDays: number): DashPerson[] {
  const booked = new Set(openAppts.filter((a) => OPEN_STATUSES.has(a.status)).map((a) => a.employee_id));
  return activePeople
    .filter((p) => p.active_lines > 0 && p.days_left !== null && p.days_left <= windowDays && !booked.has(p.employee_id))
    .sort((a, b) => (a.days_left ?? 9999) - (b.days_left ?? 9999) || a.last_name.localeCompare(b.last_name));
}

export interface EvalResultRow {
  evaluatorId: string;
  evaluatorName: string;
  total: number;
  passed: number;
  failed: number;
  passRate: number;
}

/** DASH-50..51: Last 30 days evaluator results, excluding migration evals, filtered by building_id. */
export function computeEvaluatorResults(evals: DashEval[], allowedBuildingIds: Set<string> | null, fromIso: string): { rows: EvalResultRow[]; totalEvals: number } {
  const map = new Map<string, EvalResultRow>();
  let totalEvals = 0;
  for (const e of evals) {
    if (e.source === "migration") continue;
    if (e.eval_date < fromIso) continue;
    if (allowedBuildingIds && !allowedBuildingIds.has(e.building_id)) continue;
    totalEvals++;
    let r = map.get(e.evaluator_id);
    if (!r) {
      r = { evaluatorId: e.evaluator_id, evaluatorName: e.evaluator, total: 0, passed: 0, failed: 0, passRate: 0 };
      map.set(e.evaluator_id, r);
    }
    r.total++;
    if (e.passed) r.passed++;
    else r.failed++;
  }
  const rows = [...map.values()]
    .map((r) => ({ ...r, passRate: r.total > 0 ? Math.round((r.passed / r.total) * 100) : 0 }))
    .sort((a, b) => b.total - a.total || a.evaluatorName.localeCompare(b.evaluatorName));
  return { rows, totalEvals };
}

export interface ScheduleSummaryRow {
  evaluatorId: string;
  evaluatorName: string;
  isMe: boolean;
  requested: number;
  accepted: number;
  proposed: number;
  completed: number;
  canceledNoShow: number;
  total: number;
}

/** DASH-61..63: Eval schedule counts per certifier; canceled + no_show + declined in one column. */
export function computeEvalSchedule(appts: DashAppt[], allowedBuildingIds: Set<string> | null, myEvaluatorIds: Set<string>): {
  rows: ScheduleSummaryRow[];
  totals: Omit<ScheduleSummaryRow, "evaluatorId" | "evaluatorName" | "isMe">;
} {
  const map = new Map<string, ScheduleSummaryRow>();
  const totals = { requested: 0, accepted: 0, proposed: 0, completed: 0, canceledNoShow: 0, total: 0 };

  for (const a of appts) {
    if (allowedBuildingIds && !allowedBuildingIds.has(a.building_id)) continue;
    let r = map.get(a.evaluator_id);
    if (!r) {
      r = {
        evaluatorId: a.evaluator_id,
        evaluatorName: a.evaluator,
        isMe: myEvaluatorIds.has(a.evaluator_id),
        requested: 0,
        accepted: 0,
        proposed: 0,
        completed: 0,
        canceledNoShow: 0,
        total: 0,
      };
      map.set(a.evaluator_id, r);
    }
    r.total++;
    totals.total++;
    if (a.status === "requested") { r.requested++; totals.requested++; }
    else if (a.status === "accepted") { r.accepted++; totals.accepted++; }
    else if (a.status === "proposed") { r.proposed++; totals.proposed++; }
    else if (a.status === "completed") { r.completed++; totals.completed++; }
    else if (a.status === "canceled" || a.status === "no_show" || a.status === "declined") { r.canceledNoShow++; totals.canceledNoShow++; }
  }

  const rows = [...map.values()].sort((a, b) => {
    if (a.isMe !== b.isMe) return a.isMe ? -1 : 1;
    return a.evaluatorName.localeCompare(b.evaluatorName);
  });
  return { rows, totals };
}

/** DASH-71: Active certified people expiring within window (including overdue & already booked), up to 200. */
export function computeRecertComingUp(activePeople: DashPerson[], windowDays: number): DashPerson[] {
  return activePeople
    .filter((p) => p.active_lines > 0 && p.days_left !== null && p.days_left <= windowDays)
    .sort((a, b) => (a.days_left ?? 9999) - (b.days_left ?? 9999) || a.last_name.localeCompare(b.last_name))
    .slice(0, 200);
}

/** DASH-75: Last 30 days evals (excluding migration) and people with badge printed in last 30 days. */
export function computeLast30Days(evals: DashEval[], activePeople: DashPerson[], allowedBuildingIds: Set<string> | null, fromIso: string) {
  let total = 0;
  let passed = 0;
  let failed = 0;
  for (const e of evals) {
    if (e.source === "migration") continue;
    if (e.eval_date < fromIso) continue;
    if (allowedBuildingIds && !allowedBuildingIds.has(e.building_id)) continue;
    total++;
    if (e.passed) passed++;
    else failed++;
  }
  const badgesPrinted = activePeople.filter((p) => !!p.last_printed && p.last_printed.slice(0, 10) >= fromIso).length;
  return { total, passed, failed, badgesPrinted };
}

/** DASH-56: Days-left tag text and tone. */
export function formatDaysLeft(daysLeft: number): { text: string; tone: "gray" | "amber" | "red" } {
  if (daysLeft < 0) return { text: `${Math.abs(daysLeft)} days overdue`, tone: "red" };
  if (daysLeft === 0) return { text: "Due today", tone: "red" };
  if (daysLeft <= 30) return { text: `${daysLeft} days`, tone: "amber" };
  return { text: `${daysLeft} days`, tone: "gray" };
}
