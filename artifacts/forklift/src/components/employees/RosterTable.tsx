import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { groupChipClass } from "@/employees/employeeHelpers";

export interface EnrichedEmployee {
  id: string;
  bullhorn_id: number;
  first_name: string;
  last_name: string;
  agency_id: string;
  agency_name: string;
  home_building_id: string;
  location_label: string;
  group_id: string;
  group_name: string;
  photo_path: string | null;
  has_photo: boolean;
  test_status: "On file" | "Missing";
  status: string;
  status_date: string;
}

export type SortKey = "eid" | "name" | "location" | "group" | "photo" | "test" | "status";

export interface ColumnFilters {
  eid: string;
  name: string;
  location: string;
  group: string;
  photo: string;
  test: string;
  status: string;
}

interface Props {
  rows: EnrichedEmployee[];
  selectedId: string | null;
  showPhotoCol: boolean;
  showTestCol: boolean;
  colFilters: ColumnFilters;
  onColFilters: (patch: Partial<ColumnFilters>) => void;
  sortKey: SortKey;
  sortDir: "asc" | "desc";
  onSort: (key: SortKey) => void;
  onSelect: (id: string) => void;
  returnFocusToId: string | null;
  onFocusRestored: () => void;
}

const ROW_HEIGHT = 44;
const OVERSCAN = 12;

export function RosterTable({
  rows,
  selectedId,
  showPhotoCol,
  showTestCol,
  colFilters,
  onColFilters,
  sortKey,
  sortDir,
  onSort,
  onSelect,
  returnFocusToId,
  onFocusRestored,
}: Props) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(560);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const measure = () => setViewportHeight(el.clientHeight || 560);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Scroll to and restore focus on the row when the profile panel closes
  useEffect(() => {
    if (!returnFocusToId) return;
    const idx = rows.findIndex((r) => r.id === returnFocusToId);
    if (idx >= 0 && scrollRef.current) {
      const targetTop = idx * ROW_HEIGHT;
      const el = scrollRef.current;
      if (targetTop < el.scrollTop || targetTop + ROW_HEIGHT > el.scrollTop + el.clientHeight) {
        el.scrollTop = Math.max(0, targetTop - ROW_HEIGHT * 2);
        setScrollTop(el.scrollTop);
      }
      requestAnimationFrame(() => {
        const rowEl = el.querySelector<HTMLElement>(`[data-emp-row="${returnFocusToId}"]`);
        rowEl?.focus();
        onFocusRestored();
      });
    } else {
      onFocusRestored();
    }
  }, [returnFocusToId, rows, onFocusRestored]);

  const onScroll = useCallback((e: React.UIEvent<HTMLDivElement>) => {
    setScrollTop(e.currentTarget.scrollTop);
  }, []);

  const totalHeight = rows.length * ROW_HEIGHT;
  const startIndex = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN);
  const visibleCount = Math.ceil(viewportHeight / ROW_HEIGHT) + OVERSCAN * 2;
  const endIndex = Math.min(rows.length, startIndex + visibleCount);
  const visibleRows = useMemo(() => rows.slice(startIndex, endIndex), [rows, startIndex, endIndex]);
  const topSpacer = startIndex * ROW_HEIGHT;
  const bottomSpacer = Math.max(0, totalHeight - endIndex * ROW_HEIGHT);

  const colCount = 5 + (showPhotoCol ? 1 : 0) + (showTestCol ? 1 : 0);

  const sortIndicator = (key: SortKey) => {
    if (sortKey !== key) return <span className="ml-1 text-slate-400" aria-hidden="true">↕</span>;
    return <span className="ml-1 text-navy-800" aria-hidden="true">{sortDir === "asc" ? "▲" : "▼"}</span>;
  };

  const handleRowKeyDown = (e: React.KeyboardEvent<HTMLTableRowElement>, idx: number, id: string) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onSelect(id);
    } else if (e.key === "ArrowDown" && idx + 1 < rows.length) {
      e.preventDefault();
      const nextId = rows[idx + 1]!.id;
      const el = scrollRef.current?.querySelector<HTMLElement>(`[data-emp-row="${nextId}"]`);
      el?.focus();
    } else if (e.key === "ArrowUp" && idx > 0) {
      e.preventDefault();
      const prevId = rows[idx - 1]!.id;
      const el = scrollRef.current?.querySelector<HTMLElement>(`[data-emp-row="${prevId}"]`);
      el?.focus();
    }
  };

  const filterInputClass =
    "mt-1 h-7 w-full rounded border border-slate-300 bg-white px-1.5 text-xs font-normal text-slate-900 focus:border-navy-700 focus:outline-none focus:ring-1 focus:ring-navy-200";

  return (
    <div className="card overflow-hidden p-0">
      <div
        ref={scrollRef}
        onScroll={onScroll}
        className="overflow-auto"
        style={{ maxHeight: "calc(100vh - 255px)", minHeight: "360px" }}
      >
        <table className="w-full border-collapse text-left text-sm">
          <caption className="sr-only">Employees roster</caption>
          <thead className="sticky top-0 z-10 border-b border-slate-300 bg-slate-100 text-xs font-semibold text-slate-800">
            <tr>
              <th className="w-28 px-2.5 py-2 align-top">
                <button type="button" className="inline-flex items-center hover:text-navy-800" onClick={() => onSort("eid")}>
                  EID{sortIndicator("eid")}
                </button>
                <input
                  type="text"
                  aria-label="Filter EID column"
                  placeholder="Filter…"
                  className={filterInputClass}
                  value={colFilters.eid}
                  onChange={(e) => onColFilters({ eid: e.target.value })}
                />
              </th>

              <th className="min-w-40 px-2.5 py-2 align-top">
                <button type="button" className="inline-flex items-center hover:text-navy-800" onClick={() => onSort("name")}>
                  Name{sortIndicator("name")}
                </button>
                <input
                  type="text"
                  aria-label="Filter Name column"
                  placeholder="Filter…"
                  className={filterInputClass}
                  value={colFilters.name}
                  onChange={(e) => onColFilters({ name: e.target.value })}
                />
              </th>

              <th className="min-w-28 px-2.5 py-2 align-top">
                <button type="button" className="inline-flex items-center hover:text-navy-800" onClick={() => onSort("location")}>
                  Location{sortIndicator("location")}
                </button>
                <input
                  type="text"
                  aria-label="Filter Location column"
                  placeholder="Filter…"
                  className={filterInputClass}
                  value={colFilters.location}
                  onChange={(e) => onColFilters({ location: e.target.value })}
                />
              </th>

              <th className="min-w-32 px-2.5 py-2 align-top">
                <button type="button" className="inline-flex items-center hover:text-navy-800" onClick={() => onSort("group")}>
                  Group{sortIndicator("group")}
                </button>
                <input
                  type="text"
                  aria-label="Filter Group column"
                  placeholder="Filter…"
                  className={filterInputClass}
                  value={colFilters.group}
                  onChange={(e) => onColFilters({ group: e.target.value })}
                />
              </th>

              {showPhotoCol && (
                <th className="w-24 px-2.5 py-2 align-top">
                  <button type="button" className="inline-flex items-center hover:text-navy-800" onClick={() => onSort("photo")}>
                    Photo{sortIndicator("photo")}
                  </button>
                  <select
                    aria-label="Filter Photo column"
                    className={filterInputClass}
                    value={colFilters.photo}
                    onChange={(e) => onColFilters({ photo: e.target.value })}
                  >
                    <option value="">All</option>
                    <option value="yes">Yes</option>
                    <option value="missing">Missing</option>
                  </select>
                </th>
              )}

              {showTestCol && (
                <th className="w-28 px-2.5 py-2 align-top">
                  <button type="button" className="inline-flex items-center hover:text-navy-800" onClick={() => onSort("test")}>
                    Required test{sortIndicator("test")}
                  </button>
                  <select
                    aria-label="Filter Required test column"
                    className={filterInputClass}
                    value={colFilters.test}
                    onChange={(e) => onColFilters({ test: e.target.value })}
                  >
                    <option value="">All</option>
                    <option value="on file">On file</option>
                    <option value="missing">Missing</option>
                  </select>
                </th>
              )}

              <th className="w-28 px-2.5 py-2 align-top">
                <button type="button" className="inline-flex items-center hover:text-navy-800" onClick={() => onSort("status")}>
                  Status{sortIndicator("status")}
                </button>
                <select
                  aria-label="Filter Status column"
                  className={filterInputClass}
                  value={colFilters.status}
                  onChange={(e) => onColFilters({ status: e.target.value })}
                >
                  <option value="">All</option>
                  <option value="active">Active</option>
                  <option value="terminated">Terminated</option>
                </select>
              </th>
            </tr>
          </thead>

          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={colCount} className="p-6 text-center text-sm text-slate-600">
                  No employees match.
                </td>
              </tr>
            ) : (
              <>
                {topSpacer > 0 && (
                  <tr aria-hidden="true">
                    <td colSpan={colCount} style={{ height: topSpacer, padding: 0, border: 0 }} />
                  </tr>
                )}
                {visibleRows.map((emp, offset) => {
                  const realIndex = startIndex + offset;
                  const isSelected = emp.id === selectedId;
                  const isTerminated = emp.status !== "active";
                  return (
                    <tr
                      key={emp.id}
                      data-emp-row={emp.id}
                      tabIndex={0}
                      aria-selected={isSelected}
                      onClick={() => onSelect(emp.id)}
                      onKeyDown={(e) => handleRowKeyDown(e, realIndex, emp.id)}
                      style={{ height: ROW_HEIGHT }}
                      className={`cursor-pointer border-t border-slate-200 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-navy-700 ${
                        isSelected
                          ? "bg-navy-50 font-medium"
                          : isTerminated
                          ? "bg-slate-50/70 text-slate-500 hover:bg-slate-100"
                          : "hover:bg-slate-50"
                      }`}
                    >
                      <td className="px-2.5 py-2 font-mono text-xs whitespace-nowrap">{emp.bullhorn_id}</td>
                      <td className="px-2.5 py-2 whitespace-nowrap">
                        <span className={isSelected ? "font-bold text-navy-900" : "font-semibold text-slate-900"}>
                          {emp.last_name}
                        </span>
                        , {emp.first_name}
                      </td>
                      <td className="px-2.5 py-2 whitespace-nowrap text-xs">{emp.location_label}</td>
                      <td className="px-2.5 py-2 whitespace-nowrap">
                        {emp.group_name ? (
                          <span
                            className={`inline-flex items-center rounded border px-1.5 py-0.5 text-xs font-medium ${groupChipClass(
                              emp.group_id || emp.group_name
                            )}`}
                          >
                            {emp.group_name}
                          </span>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>
                      {showPhotoCol && (
                        <td className="px-2.5 py-2 whitespace-nowrap">
                          <span className={`badge ${emp.has_photo ? "badge-ok" : "badge-warn"}`}>
                            {emp.has_photo ? "Yes" : "Missing"}
                          </span>
                        </td>
                      )}
                      {showTestCol && (
                        <td className="px-2.5 py-2 whitespace-nowrap">
                          <span className={`badge ${emp.test_status === "On file" ? "badge-ok" : "badge-warn"}`}>
                            {emp.test_status}
                          </span>
                        </td>
                      )}
                      <td className="px-2.5 py-2 whitespace-nowrap">
                        <span className={`badge ${emp.status === "active" ? "badge-ok" : "badge-off"}`}>
                          {emp.status === "active" ? "Active" : "Terminated"}
                        </span>
                      </td>
                    </tr>
                  );
                })}
                {bottomSpacer > 0 && (
                  <tr aria-hidden="true">
                    <td colSpan={colCount} style={{ height: bottomSpacer, padding: 0, border: 0 }} />
                  </tr>
                )}
              </>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
