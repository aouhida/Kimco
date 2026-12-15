export type DocRuleValue = "hire" | "schedule" | "eval" | "optional" | "off";

export interface DocRuleRow {
  id: string;
  doc_type_id: string;
  client_id: string | null;
  building_id: string | null;
  rule: DocRuleValue;
}

export interface DocTypeBasic {
  id: string;
  name: string;
  code?: string | null;
  is_test: boolean;
  sort_order?: number;
  active: boolean;
}

export interface WrittenTestBasic {
  doc_type_id: string;
  test_date: string;
  passed: boolean | null;
}

export interface DocRuleMeta {
  value: DocRuleValue;
  label: string;
  shortLabel: string;
  badgeClass: string;
  strictness: number;
  description: string;
}

export const DOC_RULE_LIST: DocRuleMeta[] = [
  {
    value: "hire",
    label: "Required at hire",
    shortLabel: "Required at hire",
    badgeClass: "badge-bad",
    strictness: 2,
    description: "Employee shows Incomplete until on file. Does not block an eval.",
  },
  {
    value: "schedule",
    label: "Before scheduling",
    shortLabel: "Before scheduling",
    badgeClass: "badge-warn",
    strictness: 4,
    description: "An eval cannot be booked until it is on file.",
  },
  {
    value: "eval",
    label: "Same visit",
    shortLabel: "Same visit",
    badgeClass: "badge-off",
    strictness: 3,
    description: "An eval can be booked, but cannot be saved unless on file on or before the eval date.",
  },
  {
    value: "optional",
    label: "Optional",
    shortLabel: "Optional",
    badgeClass: "badge-off",
    strictness: 1,
    description: "Kept on file. Blocks nothing.",
  },
  {
    value: "off",
    label: "Not used",
    shortLabel: "Not used",
    badgeClass: "badge-off",
    strictness: 0,
    description: "Hidden for this account's locations.",
  },
];

export const DOC_RULE_BY_VALUE: Record<DocRuleValue, DocRuleMeta> = Object.fromEntries(
  DOC_RULE_LIST.map((m) => [m.value, m]),
) as Record<DocRuleValue, DocRuleMeta>;

/** Returns true if changing from oldRule to newRule makes the rule stricter (needs impact confirmation, Spec 14 A6). */
export function isStricterRule(oldRule: DocRuleValue, newRule: DocRuleValue): boolean {
  return DOC_RULE_BY_VALUE[newRule].strictness > DOC_RULE_BY_VALUE[oldRule].strictness && newRule !== "optional";
}

/**
 * Single source of truth for Document Rules (Spec 14 Part B #4, SET-31).
 * Matches database function public.doc_rule(p_doc, p_building):
 *   location override -> account rule -> 'optional'.
 */
export function docRule(
  docTypeId: string,
  buildingId: string | null | undefined,
  accountId: string | null | undefined,
  rules: DocRuleRow[],
): { rule: DocRuleValue; isOverride: boolean; accountRule: DocRuleValue; hasAccountRule: boolean } {
  let locRule: DocRuleValue | null = null;
  let accRule: DocRuleValue | null = null;

  for (const r of rules) {
    if (r.doc_type_id !== docTypeId) continue;
    if (buildingId && r.building_id === buildingId) {
      locRule = r.rule;
    } else if (accountId && r.building_id == null && r.client_id === accountId) {
      accRule = r.rule;
    }
  }

  const effectiveAccount: DocRuleValue = accRule ?? "optional";
  if (locRule) {
    return { rule: locRule, isOverride: true, accountRule: effectiveAccount, hasAccountRule: accRule !== null };
  }
  return { rule: effectiveAccount, isOverride: false, accountRule: effectiveAccount, hasAccountRule: accRule !== null };
}

/**
 * Whether a documentation type is "on file" for an employee (SET-30):
 * - Test: a PASSED record of that type (optionally dated on or before onOrBeforeDate).
 * - Non-test: ANY record of that type (optionally dated on or before onOrBeforeDate).
 */
export function isDocOnFile(
  docType: Pick<DocTypeBasic, "id" | "is_test">,
  records: WrittenTestBasic[],
  onOrBeforeDate?: string,
): boolean {
  return records.some((r) => {
    if (r.doc_type_id !== docType.id) return false;
    if (onOrBeforeDate && r.test_date > onOrBeforeDate) return false;
    return docType.is_test ? r.passed === true : true;
  });
}

/** Documentation types offered at a location: active and rule != 'off' (plus alwaysIncludeId when editing). */
export function offeredDocTypesAtLocation<T extends DocTypeBasic>(
  docTypes: T[],
  buildingId: string | null | undefined,
  accountId: string | null | undefined,
  rules: DocRuleRow[],
  alwaysIncludeId?: string | null,
): T[] {
  return docTypes.filter((d) => {
    if (alwaysIncludeId && d.id === alwaysIncludeId) return true;
    if (!d.active) return false;
    const { rule } = docRule(d.id, buildingId, accountId, rules);
    return rule !== "off";
  });
}

/** Missing documents that block scheduling an eval at this location (rule === 'schedule'). */
export function missingDocsForScheduling<T extends DocTypeBasic>(
  docTypes: T[],
  buildingId: string,
  accountId: string | null | undefined,
  rules: DocRuleRow[],
  records: WrittenTestBasic[],
): T[] {
  return docTypes.filter((d) => {
    if (!d.active) return false;
    const { rule } = docRule(d.id, buildingId, accountId, rules);
    if (rule !== "schedule") return false;
    return !isDocOnFile(d, records);
  });
}

/** Missing documents that block saving an eval on evalDate (rule === 'schedule' or 'eval', dated <= evalDate). */
export function missingDocsForEval<T extends DocTypeBasic>(
  docTypes: T[],
  buildingId: string,
  accountId: string | null | undefined,
  rules: DocRuleRow[],
  records: WrittenTestBasic[],
  evalDate: string,
): T[] {
  return docTypes.filter((d) => {
    if (!d.active) return false;
    const { rule } = docRule(d.id, buildingId, accountId, rules);
    if (rule !== "schedule" && rule !== "eval") return false;
    return !isDocOnFile(d, records, evalDate);
  });
}

/** Validates a Reason list choice (SET-60..SET-63, A6). */
export function validateReasonChoice(
  label: string,
  list: string,
  existing: { id: string; list: string; label: string }[],
  editingId?: string | null,
): string | null {
  const trimmed = label.trim();
  if (!trimmed) return "Enter the choice text.";
  if (trimmed.length > 80) return "Choice must be 80 characters or fewer.";
  if (trimmed.includes(";") || trimmed.includes(":")) {
    return "Choice cannot contain a semicolon (;) or colon (:).";
  }
  const dup = existing.find(
    (r) => r.list === list && r.id !== editingId && r.label.trim().toLowerCase() === trimmed.toLowerCase(),
  );
  if (dup) return "That choice already exists in this list.";
  return null;
}
