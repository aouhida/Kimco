import { IconCheck } from "@tabler/icons-react";

export type WizardStepId = "details" | "photo" | "record" | "done";

export interface WizardStepDef {
  id: WizardStepId;
  label: string;
}

interface Props {
  steps: WizardStepDef[];
  currentIndex: number;
}

/** ADD-02, ADD-03: Dynamic step bar with checkmarks for finished steps and highlighted current step. */
export function StepBar({ steps, currentIndex }: Props) {
  const current = steps[currentIndex];
  return (
    <nav aria-label="Add employee steps" className="space-y-1.5">
      <p className="sr-only" role="status">
        Step {currentIndex + 1} of {steps.length}: {current?.label}
      </p>
      <ol className="flex items-center gap-2">
        {steps.map((step, idx) => {
          const isDone = idx < currentIndex;
          const isCurrent = idx === currentIndex;
          return (
            <li
              key={step.id}
              aria-current={isCurrent ? "step" : undefined}
              className="flex flex-1 items-center gap-2"
            >
              <div
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                  isDone
                    ? "bg-emerald-600 text-white"
                    : isCurrent
                    ? "bg-navy-700 text-white ring-4 ring-navy-100"
                    : "border border-slate-300 bg-white text-slate-500"
                }`}
              >
                {isDone ? <IconCheck size={16} aria-hidden="true" /> : idx + 1}
              </div>
              <span
                className={`truncate text-xs sm:text-sm ${
                  isCurrent ? "font-bold text-navy-900" : isDone ? "font-semibold text-emerald-900" : "text-slate-500"
                }`}
              >
                {step.label}
              </span>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
