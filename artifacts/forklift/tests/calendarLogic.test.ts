import test from "node:test";
import assert from "node:assert/strict";
import {
  collapseGroups,
  computeGridHours,
  computeRecertDue,
  detectConflicts,
  filterNeedsMyAnswer,
  getDateRange,
  getMiniMonthCells,
  layoutLanes,
  runEvalState,
  shiftAnchorDate,
  suggestGroupLength,
  type CalAppt,
} from "../src/calendar/calendarLogic.js";

function appt(over: Partial<CalAppt> = {}): CalAppt {
  return {
    id: over.id ?? "a1",
    group_id: over.group_id ?? null,
    employee_id: over.employee_id ?? "e1",
    bullhorn_id: over.bullhorn_id ?? 99000001,
    first_name: over.first_name ?? "Ada",
    last_name: over.last_name ?? "Quill",
    building_id: over.building_id ?? "b1",
    building: over.building ?? "B18",
    campus: over.campus ?? "Northwind",
    evaluator_id: over.evaluator_id ?? "v1",
    evaluator: over.evaluator ?? "Alfred",
    evaluator_user_id: over.evaluator_user_id ?? "u1",
    appt_date: over.appt_date ?? "2026-12-09",
    appt_time: over.appt_time ?? "09:00:00",
    duration_min: over.duration_min ?? 60,
    status: over.status ?? "requested",
    status_note: null,
    notes: null,
    proposed_date: null,
    proposed_time: null,
    cert_type: "New Certification",
    due_at_visit: [],
    requested_by_name: "Sam",
    message_count: 0,
    ...over,
  };
}

test("getDateRange starts weeks on Monday and covers full weeks in Month", () => {
  const day = getDateRange("day", "2026-12-09");
  assert.equal(day.start, "2026-12-09");
  assert.equal(day.days.length, 1);

  // 2026-12-09 is Wednesday -> Mon Dec 7 to Sun Dec 13
  const week = getDateRange("week", "2026-12-09");
  assert.equal(week.start, "2026-12-07");
  assert.equal(week.end, "2026-12-13");
  assert.equal(week.days.length, 7);

  // Dec 2026 starts Tuesday Dec 1 -> Mon Nov 30 to Sun Jan 3 (35 days)
  const month = getDateRange("month", "2026-12-09");
  assert.equal(month.start, "2026-11-30");
  assert.equal(month.end, "2027-01-03");
  assert.equal(month.days.length, 35);
});

test("shiftAnchorDate moves by day, week, or month and MiniMonth returns 42 cells", () => {
  assert.equal(shiftAnchorDate("day", "2026-12-09", 1), "2026-12-10");
  assert.equal(shiftAnchorDate("week", "2026-12-09", -1), "2026-12-02");
  assert.equal(shiftAnchorDate("month", "2026-01-31", 1), "2026-02-28");
  assert.equal(getMiniMonthCells(2026, 11).length, 42);
});

test("computeGridHours defaults 6-18 and stretches for 5:30 AM and 7 PM", () => {
  assert.deepEqual(computeGridHours([]), { startHour: 6, endHour: 18 });
  assert.deepEqual(computeGridHours([{ startMin: 5 * 60 + 30, durationMin: 60 }]), { startHour: 5, endHour: 18 });
  assert.deepEqual(computeGridHours([{ startMin: 19 * 60, durationMin: 60 }]), { startHour: 6, endHour: 20 });
});

test("layoutLanes puts 2 and 3 overlapping blocks in side-by-side lanes", () => {
  const two = layoutLanes([
    { key: "a", startMin: 540, durationMin: 60 },
    { key: "b", startMin: 570, durationMin: 60 },
  ]);
  assert.equal(two.get("a")?.lanes, 2);
  assert.notEqual(two.get("a")?.lane, two.get("b")?.lane);

  const three = layoutLanes([
    { key: "a", startMin: 540, durationMin: 60 },
    { key: "b", startMin: 540, durationMin: 60 },
    { key: "c", startMin: 555, durationMin: 30 },
  ]);
  assert.equal(three.get("a")?.lanes, 3);
  assert.equal(three.get("b")?.lanes, 3);
  assert.equal(three.get("c")?.lanes, 3);
});

test("collapseGroups collapses 3 rows with same group_id into one block", () => {
  const items = collapseGroups([
    appt({ id: "1", group_id: "g1", employee_id: "e1", first_name: "Ada" }),
    appt({ id: "2", group_id: "g1", employee_id: "e2", first_name: "Ben" }),
    appt({ id: "3", group_id: "g1", employee_id: "e3", first_name: "Cal" }),
  ]);
  assert.equal(items.length, 1);
  assert.equal(items[0]?.isGroup, true);
  assert.equal(items[0]?.members.length, 3);
});

test("detectConflicts compares building_id (D2), allows same location, flags different location & same employee", () => {
  // Same Certifier, same building_id -> NO warning
  const ok = detectConflicts([
    appt({ id: "1", employee_id: "e1", building_id: "b1", building: "B18" }),
    appt({ id: "2", employee_id: "e2", building_id: "b1", building: "B18" }),
  ]);
  assert.equal(ok.size, 0);

  // Same Certifier, SAME code "B18" but DIFFERENT building_id (D2) -> WARNING on both
  const diffId = detectConflicts([
    appt({ id: "1", employee_id: "e1", building_id: "b1", building: "B18" }),
    appt({ id: "2", employee_id: "e2", building_id: "b2", building: "B18" }),
  ]);
  assert.equal(diffId.size, 2);

  // Same employee booked twice at overlapping times -> WARNING on both
  const sameEmp = detectConflicts([
    appt({ id: "1", employee_id: "e1", evaluator_id: "v1", building_id: "b1" }),
    appt({ id: "2", employee_id: "e1", evaluator_id: "v2", building_id: "b1" }),
  ]);
  assert.equal(sameEmp.size, 2);
});

test("computeRecertDue marks allScheduled when every expiring person has an open eval", () => {
  const people = [
    { employee_id: "e1", first_name: "Ada", last_name: "Quill", employee_status: "active", active_lines: 1, expires_on: "2026-12-10", building: "B18", campus: "Northwind" },
  ];
  const none = computeRecertDue(people, [], "2026-12-07", "2026-12-13");
  assert.equal(none.get("2026-12-10")?.total, 1);
  assert.equal(none.get("2026-12-10")?.allScheduled, false);

  const scheduled = computeRecertDue(people, [appt({ employee_id: "e1", status: "accepted" })], "2026-12-07", "2026-12-13");
  assert.equal(scheduled.get("2026-12-10")?.allScheduled, true);
});

test("filterNeedsMyAnswer handles Certifier requests, scheduler proposals, and group collapsing", () => {
  const rows = [
    appt({ id: "1", group_id: "g1", status: "requested", evaluator_id: "v1" }),
    appt({ id: "2", group_id: "g1", status: "requested", evaluator_id: "v1" }),
    appt({ id: "3", status: "proposed", evaluator_id: "v2" }),
    appt({ id: "4", status: "requested", evaluator_id: "v2" }),
  ];
  const certifierView = filterNeedsMyAnswer(rows, new Set(["v1"]), false);
  assert.equal(certifierView.length, 1);
  assert.equal(certifierView[0]?.members.length, 2);

  const schedulerView = filterNeedsMyAnswer(rows, new Set(), true);
  assert.equal(schedulerView.length, 1);
  assert.equal(schedulerView[0]?.primary.id, "3");
});

test("runEvalState uses group timezone and suggestGroupLength respects 60 min floor", () => {
  // 2026-12-09 16:30 UTC is 08:30 AM in America/Los_Angeles (PST, UTC-8) and 11:30 AM in America/New_York (EST, UTC-5)
  const now = new Date("2026-12-09T16:30:00Z");
  assert.equal(runEvalState("2026-12-09", "09:00:00", "America/Los_Angeles", now), "locked");
  assert.equal(runEvalState("2026-12-09", "09:00:00", "America/New_York", now), "open");
  assert.equal(runEvalState("2026-12-08", "17:00:00", "America/Los_Angeles", now), "open");
  assert.equal(runEvalState("2026-12-10", "08:00:00", "America/Los_Angeles", now), "hidden");

  assert.equal(suggestGroupLength(0), 60);
  assert.equal(suggestGroupLength(1), 60);
  assert.equal(suggestGroupLength(3), 90);
  assert.equal(suggestGroupLength(10), 240);
});
