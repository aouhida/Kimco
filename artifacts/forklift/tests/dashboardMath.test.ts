import test from "node:test";
import assert from "node:assert/strict";
import {
  computeAccountBreakdown,
  computeEvalSchedule,
  computeEvaluatorResults,
  computeFollowUps,
  computeKpis,
  computeLast30Days,
  computeMyDay,
  computeReadyToSchedule,
  computeRecertComingUp,
  computeWaitingOnMe,
  filterActivePeople,
  formatDaysLeft,
  resolveScopeBuildingIds,
  type DashAppt,
  type DashEval,
  type DashPerson,
} from "../src/dashboard/dashboardMath.js";

function person(over: Partial<DashPerson> = {}): DashPerson {
  return {
    employee_id: "e1",
    bullhorn_id: 99000001,
    first_name: "Ada",
    last_name: "Quill",
    employee_status: "active",
    building: "B18",
    campus: "Northwind",
    home_building_id: "b1",
    has_photo: true,
    has_test: true,
    expires_on: "2027-01-01",
    days_left: 20,
    active_lines: 1,
    expired_lines: 0,
    cert_status: "Recert due",
    last_printed: "2026-12-01T10:00:00Z",
    bldg_list: "B18",
    ...over,
  };
}

function evalRow(over: Partial<DashEval> = {}): DashEval {
  return {
    eval_id: "ev1",
    eval_date: "2026-12-05",
    passed: true,
    source: "manual",
    created_at: "2026-12-05T15:00:00Z",
    employee_id: "e1",
    building_id: "b1",
    evaluator_id: "v1",
    evaluator: "Alfred",
    ...over,
  };
}

function appt(over: Partial<DashAppt> = {}): DashAppt {
  return {
    id: "a1",
    group_id: null,
    employee_id: "e1",
    bullhorn_id: 99000001,
    first_name: "Ada",
    last_name: "Quill",
    building_id: "b1",
    building: "B18",
    campus: "Northwind",
    evaluator_id: "v1",
    evaluator: "Alfred",
    evaluator_user_id: "u-eval",
    requested_by: "u-staff",
    appt_date: "2026-12-09",
    appt_time: "09:00:00",
    duration_min: 60,
    status: "requested",
    status_note: null,
    notes: null,
    proposed_date: null,
    proposed_time: null,
    cert_type: "Recertification",
    due_at_visit: [],
    requested_by_name: "Sam",
    message_count: 0,
    ...over,
  };
}

test("KPIs count active only and Current + Recert due + No active certs = Active", () => {
  const rows = [
    person({ employee_id: "e1", cert_status: "Current", has_photo: false }),
    person({ employee_id: "e2", cert_status: "Recert due", last_printed: null }),
    person({ employee_id: "e3", cert_status: "No active certs", active_lines: 0, has_test: false, expired_lines: 1 }),
    person({ employee_id: "e4", employee_status: "terminated", cert_status: "Current" }),
  ];
  const active = filterActivePeople(rows, null);
  const kpi = computeKpis(active);
  assert.equal(kpi.active, 3);
  assert.equal(kpi.current + kpi.due + kpi.nocert, kpi.active);
  assert.equal(kpi.photo, 1);
  assert.equal(kpi.test, 1);
  assert.equal(kpi.print, 1);
  assert.equal(kpi.expired, 1);
});

test("resolveScopeBuildingIds distinguishes identical codes in different groups (D2) and sums cleanly", () => {
  const accounts = [{ id: "acc1", name: "Maersk", code: "MAE", active: true, cert_term_years: null, alert_days: null, max_card_lines: null, card_title: null, card_legal_text: null }];
  const branches = [{ id: "br1", name: "82", division_id: null, active: true }];
  const groups = [
    { id: "g1", name: "Group A", client_id: "acc1", branch_id: "br1", timezone: "America/Los_Angeles", active: true },
    { id: "g2", name: "Group B", client_id: "acc1", branch_id: "br1", timezone: "America/Los_Angeles", active: true },
  ];
  const locs = [
    { id: "b1", code: "B18", campus_id: "g1", street: "", city: "", state: "", zip: "", active: true },
    { id: "b2", code: "B18", campus_id: "g2", street: "", city: "", state: "", zip: "", active: true },
  ];
  const g1Ids = resolveScopeBuildingIds({ accountIds: [], branchIds: [], groupIds: ["g1"], buildingIds: [] }, accounts, branches, groups, locs);
  assert.deepEqual([...g1Ids!], ["b1"]);

  const people = [person({ employee_id: "e1", home_building_id: "b1" }), person({ employee_id: "e2", home_building_id: "b2" })];
  assert.equal(filterActivePeople(people, g1Ids).length, 1);
  assert.equal(filterActivePeople(people, new Set(["b1", "b2"])).length, 2);
});

test("computeFollowUps assigns person to certifier on most recent eval (tie broken by created_at)", () => {
  const people = [person({ employee_id: "e1", has_photo: false, last_printed: null })];
  const evals = [
    evalRow({ eval_id: "1", eval_date: "2026-12-01", created_at: "2026-12-01T10:00:00Z", evaluator_id: "vA", evaluator: "Certifier A" }),
    evalRow({ eval_id: "2", eval_date: "2026-12-05", created_at: "2026-12-05T09:00:00Z", evaluator_id: "vB", evaluator: "Certifier B" }),
    evalRow({ eval_id: "3", eval_date: "2026-12-05", created_at: "2026-12-05T14:00:00Z", evaluator_id: "vC", evaluator: "Certifier C" }),
  ];
  const res = computeFollowUps({
    activePeople: people,
    evals,
    scanOwedEmployeeIds: new Set(["e1"]),
    windowDays: 30,
    todayIso: "2026-12-09",
    myEvaluatorIds: new Set(["vC"]),
    onlyMyCertifier: false,
  });
  assert.equal(res.rows.length, 1);
  assert.equal(res.rows[0]?.evaluatorId, "vC");
  assert.equal(res.rows[0]?.isMe, true);
  assert.equal(res.rows[0]?.missingPhoto, 1);
  assert.equal(res.rows[0]?.scanOwed, 1);
  assert.equal(res.rows[0]?.badgeNotPrinted, 1);
});

test("Waiting on me separates certifier requests and requester/admin proposals", () => {
  const appts = [
    appt({ id: "a1", status: "requested", evaluator_id: "v1" }),
    appt({ id: "a2", status: "proposed", evaluator_id: "v2", requested_by: "u-staff-1" }),
  ];
  const asCertifier = computeWaitingOnMe({ openAppts: appts, allowedBuildingIds: null, myEvaluatorIds: new Set(["v1"]), userId: "u-eval", isAdmin: false, canSchedule: false });
  assert.equal(asCertifier.length, 1);
  assert.equal(asCertifier[0]?.hint, "accept or decline");

  const asRequester = computeWaitingOnMe({ openAppts: appts, allowedBuildingIds: null, myEvaluatorIds: new Set(), userId: "u-staff-1", isAdmin: false, canSchedule: true });
  assert.equal(asRequester.length, 1);
  assert.equal(asRequester[0]?.hint, "answer the new time");

  const asOtherStaff = computeWaitingOnMe({ openAppts: appts, allowedBuildingIds: null, myEvaluatorIds: new Set(), userId: "u-staff-2", isAdmin: false, canSchedule: true });
  assert.equal(asOtherStaff.length, 0);

  const asAdmin = computeWaitingOnMe({ openAppts: appts, allowedBuildingIds: null, myEvaluatorIds: new Set(), userId: "u-admin", isAdmin: true, canSchedule: true });
  assert.equal(asAdmin.length, 1);
});

test("Ready to schedule excludes open appointments while Recert coming up keeps them", () => {
  const people = [person({ employee_id: "e1", days_left: 15 }), person({ employee_id: "e2", days_left: -5 })];
  const openAppts = [appt({ employee_id: "e1", status: "accepted" })];
  assert.deepEqual(computeReadyToSchedule(people, openAppts, 60).map((p) => p.employee_id), ["e2"]);
  assert.deepEqual(computeRecertComingUp(people, 60).map((p) => p.employee_id), ["e2", "e1"]);
});

test("Evaluator results & Last 30 days exclude migration evals; Eval schedule groups canceled/no_show/declined", () => {
  const evals = [
    evalRow({ eval_id: "1", passed: true, source: "manual" }),
    evalRow({ eval_id: "2", passed: false, source: "manual" }),
    evalRow({ eval_id: "3", passed: true, source: "migration" }),
  ];
  const res = computeEvaluatorResults(evals, null, "2026-11-09");
  assert.equal(res.totalEvals, 2);
  assert.equal(res.rows[0]?.passRate, 50);

  const l30 = computeLast30Days(evals, [person({ last_printed: "2026-12-01T00:00:00Z" })], null, "2026-11-09");
  assert.deepEqual(l30, { total: 2, passed: 1, failed: 1, badgesPrinted: 1 });

  const sched = computeEvalSchedule([
    appt({ id: "1", status: "canceled" }),
    appt({ id: "2", status: "no_show" }),
    appt({ id: "3", status: "declined" }),
    appt({ id: "4", status: "accepted" }),
  ], null, new Set(["v1"]));
  assert.equal(sched.totals.canceledNoShow, 3);
  assert.equal(sched.totals.accepted, 1);
  assert.equal(sched.totals.total, 4);
});

test("My day excludes canceled/declined and formatDaysLeft uses DASH-56 tones", () => {
  const my = computeMyDay([
    appt({ id: "1", status: "accepted", appt_time: "10:00:00" }),
    appt({ id: "2", status: "canceled", appt_time: "08:00:00" }),
    appt({ id: "3", status: "declined", appt_time: "09:00:00" }),
  ], new Set(["v1"]), "2026-12-09");
  assert.equal(my.length, 1);
  assert.deepEqual(formatDaysLeft(45), { text: "45 days", tone: "gray" });
  assert.deepEqual(formatDaysLeft(10), { text: "10 days", tone: "amber" });
  assert.deepEqual(formatDaysLeft(-3), { text: "3 days overdue", tone: "red" });
});

test("computeAccountBreakdown adds up to active totals", () => {
  const accounts = [
    { id: "a1", name: "Alpha", code: "ALP", active: true, cert_term_years: null, alert_days: null, max_card_lines: null, card_title: null, card_legal_text: null },
    { id: "a2", name: "Beta", code: "BET", active: true, cert_term_years: null, alert_days: null, max_card_lines: null, card_title: null, card_legal_text: null },
  ];
  const groups = [
    { id: "g1", name: "G1", client_id: "a1", branch_id: null, timezone: "America/Los_Angeles", active: true },
    { id: "g2", name: "G2", client_id: "a2", branch_id: null, timezone: "America/Los_Angeles", active: true },
  ];
  const locs = [
    { id: "b1", code: "B1", campus_id: "g1", street: "", city: "", state: "", zip: "", active: true },
    { id: "b2", code: "B2", campus_id: "g2", street: "", city: "", state: "", zip: "", active: true },
  ];
  const rows = computeAccountBreakdown([
    person({ employee_id: "e1", home_building_id: "b1", cert_status: "Current" }),
    person({ employee_id: "e2", home_building_id: "b2", cert_status: "Recert due" }),
  ], accounts, groups, locs);
  assert.equal(rows.length, 2);
  assert.equal(rows.reduce((s, r) => s + r.active, 0), 2);
});
