import type { Group, Location } from "@/data/setup";

/** Six stable, accessible chip styles for Group badges (A3). */
const GROUP_CHIP_PALETTE = [
  "bg-sky-100 text-sky-900 border-sky-300",
  "bg-emerald-100 text-emerald-900 border-emerald-300",
  "bg-violet-100 text-violet-900 border-violet-300",
  "bg-amber-100 text-amber-900 border-amber-300",
  "bg-rose-100 text-rose-900 border-rose-300",
  "bg-teal-100 text-teal-900 border-teal-300",
];

export function groupChipClass(groupIdOrName: string): string {
  let hash = 0;
  for (let i = 0; i < groupIdOrName.length; i++) {
    hash = (hash * 31 + groupIdOrName.charCodeAt(i)) >>> 0;
  }
  return GROUP_CHIP_PALETTE[hash % GROUP_CHIP_PALETTE.length]!;
}

/**
 * Defect D2: Find location codes that appear in more than one visible group.
 * Whenever a code is shared across groups, show the group name beside the code.
 */
export function buildDuplicateCodeSet(locations: Location[]): Set<string> {
  const groupsByCode = new Map<string, Set<string>>();
  for (const loc of locations) {
    const key = loc.code.trim().toLowerCase();
    let set = groupsByCode.get(key);
    if (!set) {
      set = new Set();
      groupsByCode.set(key, set);
    }
    set.add(loc.campus_id);
  }
  const dupes = new Set<string>();
  for (const [code, groupIds] of groupsByCode) {
    if (groupIds.size > 1) dupes.add(code);
  }
  return dupes;
}

export function formatLocationCode(
  buildingId: string | null | undefined,
  locById: Map<string, Location>,
  groupById: Map<string, Group>,
  dupCodes: Set<string>,
  fallbackCode?: string | null,
  fallbackGroup?: string | null
): string {
  const loc = buildingId ? locById.get(buildingId) : undefined;
  const code = loc?.code ?? fallbackCode ?? "";
  if (!code) return "—";
  const grpName = (loc ? groupById.get(loc.campus_id)?.name : undefined) ?? fallbackGroup ?? "";
  if (grpName && dupCodes.has(code.trim().toLowerCase())) {
    return `${code} · ${grpName}`;
  }
  return code;
}

export function fmtDateShort(iso: string | null | undefined): string {
  if (!iso) return "—";
  const parts = iso.slice(0, 10).split("-");
  if (parts.length !== 3) return iso;
  return `${parts[1]}/${parts[2]}/${parts[0]}`;
}

export function normalizeName(s: string): string {
  return s.trim().replace(/\s+/g, " ");
}
