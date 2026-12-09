import { useState } from "react";
import { todayInTz, type CalView } from "./calendarLogic";

export interface CalendarFilters {
  accountId: string;
  branchId: string;
  groupId: string;
  buildingId: string;
  evaluatorId: string;
  status: string; // "open" | "all" | specific status
  onlyMe: boolean;
}

export interface CalendarSessionState {
  view: CalView;
  date: string;
  filters: CalendarFilters;
  selectedId: string | null;
}

const defaultView = (): CalView => (typeof window !== "undefined" && window.innerWidth <= 720 ? "day" : "week");

let saved: CalendarSessionState = {
  view: defaultView(),
  date: todayInTz(),
  filters: { accountId: "", branchId: "", groupId: "", buildingId: "", evaluatorId: "", status: "open", onlyMe: false },
  selectedId: null,
};

export function useCalendarSession() {
  const [state, setState] = useState<CalendarSessionState>(saved);
  const update = (patch: Partial<CalendarSessionState> | ((prev: CalendarSessionState) => CalendarSessionState)) => {
    setState((prev) => {
      const next = typeof patch === "function" ? patch(prev) : { ...prev, ...patch };
      saved = next;
      return next;
    });
  };
  return [state, update] as const;
}

export function setCalendarSession(patch: Partial<CalendarSessionState>) {
  saved = { ...saved, ...patch, filters: patch.filters ? { ...saved.filters, ...patch.filters } : saved.filters };
}
