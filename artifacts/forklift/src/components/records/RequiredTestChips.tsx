import type { RequiredTestChip } from "@/records/recordsLogic";

interface Props {
  chips: RequiredTestChip[];
}

/** Shared required-test chips (TR-12). */
export function RequiredTestChips({ chips }: Props) {
  if (chips.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-1.5" aria-label="Required tests at home location">
      {chips.map((chip) => (
        <span
          key={chip.id}
          title={chip.tooltip}
          className={`badge ${chip.onFile ? "badge-ok" : "badge-warn"}`}
        >
          {chip.name}: {chip.onFile ? "on file" : "missing"}
        </span>
      ))}
    </div>
  );
}
