export type CalView = "day" | "week" | "month";

export interface CalAppt {
  id: string;
  group_id: string | null;
  employee_id: string;
  bullhorn_id: number;
  first_name: string;
  last_name: string;
  building_id: string;
  building: string;
  campus_id?: string | null;
  campus: string;
  evaluator_id: string;
  evaluator: string;
  evaluator_user_id: string | null;
  appt_date: string;
  appt_time: string;
  duration_min: number;
  status: string;
  status_note: string | null;
  notes: string | null;
  proposed_date: string | null;
  proposed_time: string | null;
  cert_type_id?: string | null;
  cert_type: string | null;
  cert_icon?: string | null;
  cert_color?: string | null;
  config_ids?: string[] | null;
  due_at_visit: string[] | null;
  requested_by_name: string | null;
  created_at?: string | null;
  message_count: number;
}

export interface CalendarItem {
  key: string;
  primary: CalAppt;
  members: CalAppt[];
  isGroup: boolean;
  startMin: number;
  durationMin: number;
}

export interface RecertPerson {
  employee_id: string;
  first_name: string;
  last_name: string;
  employee_status: string;
  active_lines: number;
  expires_on: string | null;
  building: string | null;
  campus: string | null;
  home_building_id?: string | null;
}

export interface RecertDaySummary {
  total: number;
  allScheduled: boolean;
  names: { name: string; scheduled: boolean }[];
}

export const OPEN_STATUSES = new Set(["requested", "accepted", "proposed"]);
export const ALLOWED_DURATIONS = [30, 45, 60, 90, 120, 150, 180, 240] as const;

export const CERTIFIER_PALETTE = [
  "#1d4ed8", "#047857", "#b45309", "#7c3aed", "#be123c",
  "#0f766e", "#4338ca", "#a16207", "#9d174d", "#0369a1",
];

export const STATUS_META: Record<string, { label: string; bg: string; border: string; text: string; open: boolean; inLegend: boolean }> = {
  requested: { label: "Requested", bg: "bg-amber-50", border: "border-amber-500", text: "text-amber-950", open: true, inLegend: true },
  accepted: { label: "Accepted", bg: "bg-emerald-50", border: "border-emerald-600", text: "text-emerald-950", open: true, inLegend: true },
  proposed: { label: "New time proposed", bg: "bg-orange-50", border: "border-orange-500", text: "text-orange-950", open: true, inLegend: true },
  completed: { label: "Completed", bg: "bg-sky-50", border: "border-sky-600", text: "text-sky-950", open: false, inLegend: true },
  canceled: { label: "Canceled", bg: "bg-slate-100", border: "border-slate-400", text: "text-slate-700", open: false, inLegend: true },
  no_show: { label: "No-show", bg: "bg-slate-100", border: "border-slate-400", text: "text-slate-700", open: false, inLegend: true },
  declined: { label: "Declined", bg: "bg-red-50", border: "border-red-600", text: "text-red-950", open: false, inLegend: false },
};

export function parseIsoDate(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, d!));
}

export function formatIsoDate(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function addDaysIso(iso: string, days: number): string {
  const d = parseIsoDate(iso);
  d.setUTCDate(d.getUTCDate() + days);
  return formatIsoDate(d);
}

/** Monday = 0 ... Sunday = 6 */
export function weekdayMon0(iso: string): number {
  return (parseIsoDate(iso).getUTCDay() + 6) % 7;
}

export function mondayOfWeek(iso: string): string {
  return addDaysIso(iso, -weekdayMon0(iso));
}

export function getDateRange(view: CalView, anchorDate: string): { start: string; end: string; days: string[] } {
  if (view === "day") return { start: anchorDate, end: anchorDate, days: [anchorDate] };
  if (view === "week") {
    const start = mondayOfWeek(anchorDate);
    const days = Array.from({ length: 7 }, (_, i) => addDaysIso(start, i));
    return { start, end: days[6]!, days };
  }
  const d = parseIsoDate(anchorDate);
  const firstOfMonth = formatIsoDate(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)));
  const lastOfMonth = formatIsoDate(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)));
  const start = mondayOfWeek(firstOfMonth);
  const endOffset = 6 - weekdayMon0(lastOfMonth);
  const end = addDaysIso(lastOfMonth, endOffset);
  const days: string[] = [];
  for (let cur = start; cur <= end; cur = addDaysIso(cur, 1)) days.push(cur);
  return { start, end, days };
}

export function shiftAnchorDate(view: CalView, anchorDate: string, delta: -1 | 1): string {
  if (view === "day") return addDaysIso(anchorDate, delta);
  if (view === "week") return addDaysIso(anchorDate, delta * 7);
  const d = parseIsoDate(anchorDate);
  const target = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + delta, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d.getUTCDate(), lastDay));
  return formatIsoDate(target);
}

export function getMiniMonthCells(year: number, month0: number): { date: string; inMonth: boolean }[] {
  const first = formatIsoDate(new Date(Date.UTC(year, month0, 1)));
  const start = mondayOfWeek(first);
  return Array.from({ length: 42 }, (_, i) => {
    const date = addDaysIso(start, i);
    const dt = parseIsoDate(date);
    return { date, inMonth: dt.getUTCMonth() === month0 && dt.getUTCFullYear() === year };
  });
}

export function timeToMinutes(t: string): number {
  const [h, m] = t.split(":").map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

export function fmtTime12(t: string): string {
  const [h, m] = t.split(":").map(Number);
  const hr = h ?? 0;
  return `${((hr + 11) % 12) + 1}:${String(m ?? 0).padStart(2, "0")} ${hr >= 12 ? "PM" : "AM"}`;
}

export function todayInTz(tz?: string | null, now = new Date()): string {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: tz || undefined, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  } catch {
    return new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  }
}

export function nowMinutesInTz(tz?: string | null, now = new Date()): number {
  try {
    const parts = new Intl.DateTimeFormat("en-US", { timeZone: tz || undefined, hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(now);
    const h = Number(parts.find((p) => p.type === "hour")?.value ?? 0) % 24;
    const m = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
    return h * 60 + m;
  } catch {
    return now.getHours() * 60 + now.getMinutes();
  }
}

/** CAL-90: Run eval lock using group's local time zone. */
export function runEvalState(apptDate: string, apptTime: string, tz?: string | null, now = new Date()): "open" | "locked" | "hidden" {
  const today = todayInTz(tz, now);
  if (apptDate < today) return "open";
  if (apptDate > today) return "hidden";
  return nowMinutesInTz(tz, now) >= timeToMinutes(apptTime) ? "open" : "locked";
}

/** CAL-50 / CAL-53: Collapse rows sharing group_id on the same day into one block. */
export function collapseGroups(appts: CalAppt[]): CalendarItem[] {
  const out: CalendarItem[] = [];
  const byGroup = new Map<string, CalendarItem>();
  for (const a of appts) {
    if (a.group_id) {
      const k = `${a.appt_date}\0${a.group_id}`;
      const existing = byGroup.get(k);
      if (existing) {
        existing.members.push(a);
        continue;
      }
      const item: CalendarItem = {
        key: k,
        primary: a,
        members: [a],
        isGroup: true,
        startMin: timeToMinutes(a.appt_time),
        durationMin: a.duration_min,
      };
      byGroup.set(k, item);
      out.push(item);
    } else {
      out.push({
        key: a.id,
        primary: a,
        members: [a],
        isGroup: false,
        startMin: timeToMinutes(a.appt_time),
        durationMin: a.duration_min,
      });
    }
  }
  return out.map((it) => ({ ...it, isGroup: it.members.length > 1 || !!it.primary.group_id }));
}

/** CAL-30: 6 AM to 6 PM default; stretches earlier or later up to 0..24. */
export function computeGridHours(items: { startMin: number; durationMin: number }[]): { startHour: number; endHour: number } {
  let startHour = 6;
  let endHour = 18;
  for (const it of items) {
    const s = Math.floor(it.startMin / 60);
    const e = Math.ceil((it.startMin + Math.max(30, it.durationMin)) / 60);
    if (s < startHour) startHour = Math.max(0, s);
    if (e > endHour) endHour = Math.min(24, e);
  }
  return { startHour, endHour };
}

/** CAL-31 & CAL-32: Overlapping blocks sit side by side in equal-width lanes. Min visual height = 30 min. */
export function layoutLanes(items: { key: string; startMin: number; durationMin: number }[]): Map<string, { lane: number; lanes: number }> {
  const sorted = [...items]
    .map((it) => ({ key: it.key, start: it.startMin, end: it.startMin + Math.max(30, it.durationMin) }))
    .sort((a, b) => a.start - b.start || b.end - a.end);

  const result = new Map<string, { lane: number; lanes: number }>();
  let cluster: { key: string; start: number; end: number; lane: number }[] = [];
  let clusterEnd = -1;
  let laneEnds: number[] = [];

  const flush = () => {
    const total = Math.max(1, laneEnds.length);
    for (const c of cluster) result.set(c.key, { lane: c.lane, lanes: total });
    cluster = [];
    laneEnds = [];
    clusterEnd = -1;
  };

  for (const it of sorted) {
    if (cluster.length > 0 && it.start >= clusterEnd) flush();
    let lane = laneEnds.findIndex((end) => end <= it.start);
    if (lane === -1) {
      lane = laneEnds.length;
      laneEnds.push(it.end);
    } else {
      laneEnds[lane] = it.end;
    }
    cluster.push({ ...it, lane });
    if (it.end > clusterEnd) clusterEnd = it.end;
  }
  if (cluster.length > 0) flush();
  return result;
}

/**
 * CAL-60..63: Double-booking detection across open appointments.
 * Compares locations strictly by building_id (never code).
 */
export function detectConflicts(appts: CalAppt[]): Map<string, string[]> {
  const open = appts.filter((a) => OPEN_STATUSES.has(a.status));
  const reasons = new Map<string, Set<string>>();
  const add = (id: string, msg: string) => {
    if (!reasons.has(id)) reasons.set(id, new Set());
    reasons.get(id)!.add(msg);
  };

  for (let i = 0; i < open.length; i++) {
    const a = open[i]!;
    const aStart = timeToMinutes(a.appt_time);
    const aEnd = aStart + a.duration_min;
    for (let j = i + 1; j < open.length; j++) {
      const b = open[j]!;
      if (a.appt_date !== b.appt_date) continue;
      const bStart = timeToMinutes(b.appt_time);
      const bEnd = bStart + b.duration_min;
      if (!(aStart < bEnd && bStart < aEnd)) continue;

      if (a.employee_id === b.employee_id) {
        add(a.id, `${a.first_name} ${a.last_name} also booked at ${fmtTime12(b.appt_time)}.`);
        add(b.id, `${b.first_name} ${b.last_name} also booked at ${fmtTime12(a.appt_time)}.`);
      }

      if (a.evaluator_id === b.evaluator_id && a.building_id !== b.building_id) {
        add(a.id, `${a.evaluator} also has ${b.first_name} ${b.last_name} at ${b.building} at ${fmtTime12(b.appt_time)}. Make sure enough time is allotted.`);
        add(b.id, `${b.evaluator} also has ${a.first_name} ${a.last_name} at ${a.building} at ${fmtTime12(a.appt_time)}. Make sure enough time is allotted.`);
      }
    }
  }

  const out = new Map<string, string[]>();
  for (const [id, set] of reasons) out.set(id, [...set]);
  return out;
}

/** CAL-70..72: Recert-due counts per day within range. */
export function computeRecertDue(
  people: RecertPerson[],
  openApptsInRange: CalAppt[],
  start: string,
  end: string
): Map<string, RecertDaySummary> {
  const scheduledIds = new Set(openApptsInRange.filter((a) => OPEN_STATUSES.has(a.status)).map((a) => a.employee_id));
  const byDay = new Map<string, { name: string; scheduled: boolean }[]>();
  for (const p of people) {
    if (p.employee_status !== "active" || p.active_lines < 1 || !p.expires_on) continue;
    if (p.expires_on < start || p.expires_on > end) continue;
    if (!byDay.has(p.expires_on)) byDay.set(p.expires_on, []);
    byDay.get(p.expires_on)!.push({ name: `${p.first_name} ${p.last_name}`, scheduled: scheduledIds.has(p.employee_id) });
  }
  const out = new Map<string, RecertDaySummary>();
  for (const [day, list] of byDay) {
    out.set(day, { total: list.length, allScheduled: list.every((x) => x.scheduled), names: list });
  }
  return out;
}

/** CAL-81 & CAL-53: Needs my answer filter, collapsed by group. */
export function filterNeedsMyAnswer(appts: CalAppt[], myEvaluatorIds: Set<string>, canSchedule: boolean): CalendarItem[] {
  const mine = appts.filter(
    (a) => (a.status === "requested" && myEvaluatorIds.has(a.evaluator_id)) || (a.status === "proposed" && canSchedule)
  );
  return collapseGroups(mine);
}

/** CAL-107: 30 min per machine, 60 min minimum, snapped to allowed duration choices. */
export function suggestGroupLength(totalMachines: number): number {
  const raw = Math.max(60, totalMachines * 30);
  for (const d of ALLOWED_DURATIONS) if (d >= raw) return d;
  return ALLOWED_DURATIONS[ALLOWED_DURATIONS.length - 1];
}

export function certifierColor(evaluatorId: string, orderedIds: string[]): string {
  const idx = orderedIds.indexOf(evaluatorId);
  return CERTIFIER_PALETTE[(idx >= 0 ? idx : 0) % CERTIFIER_PALETTE.length]!;
}
