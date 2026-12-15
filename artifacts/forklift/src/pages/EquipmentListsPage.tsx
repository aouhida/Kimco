import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { listsApi } from "@/data/lists";
import { ListEditor } from "@/components/equipment/ListEditor";

type Tab = "types" | "brands" | "attachments" | "powers";

/** Equipment Lists page (Spec 12 A2: EQ-10..EQ-21). Admin only. */
export function EquipmentListsPage() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<Tab>("types");

  const typesQ = useQuery({ queryKey: ["l-types"], queryFn: listsApi.equipmentTypes.list });
  const brandsQ = useQuery({ queryKey: ["l-brands"], queryFn: listsApi.brands.list });
  const attsQ = useQuery({ queryKey: ["l-atts"], queryFn: listsApi.attachments.list });
  const powersQ = useQuery({ queryKey: ["l-powers"], queryFn: listsApi.powerTrains.list });
  const usageQ = useQuery({ queryKey: ["eq-usage"], queryFn: listsApi.equipmentUsage });

  const invalidateAll = (key: string) => {
    void qc.invalidateQueries({ queryKey: [key] });
    void qc.invalidateQueries({ queryKey: ["eq-usage"] });
    void qc.invalidateQueries({ queryKey: ["l-configs"] });
    void qc.invalidateQueries({ queryKey: ["equipment"] });
  };

  const tabs: { key: Tab; label: string }[] = [
    { key: "types", label: "Equipment types" },
    { key: "brands", label: "Brands" },
    { key: "attachments", label: "Attachments" },
    { key: "powers", label: "Power trains" },
  ];

  return (
    <div className="space-y-4">
      <p className="max-w-3xl text-sm text-slate-700">
        The building blocks for equipment combos. Fixing a name here fixes it everywhere, including on past
        certifications.
      </p>

      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Equipment lists">
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            className={`btn ${tab === t.key ? "btn-primary" : "btn-secondary"}`}
            onClick={() => setTab(t.key)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "types" && (
        <ListEditor
          singularLabel="Equipment type"
          pluralLabel="Equipment types"
          hasSortOrder
          sortOrderNote="Sort order controls the order lines print on the badge (1 prints first)."
          items={typesQ.data ?? []}
          isLoading={typesQ.isLoading}
          error={typesQ.error}
          usageCounts={usageQ.data?.types}
          onAdd={async (name, sort) => {
            await listsApi.equipmentTypes.add(name, sort ?? 99);
            invalidateAll("l-types");
          }}
          onUpdate={async (id, patch) => {
            await listsApi.equipmentTypes.update(id, patch);
            invalidateAll("l-types");
          }}
          onToggle={async (id, active) => {
            await listsApi.equipmentTypes.toggle(id, active);
            invalidateAll("l-types");
          }}
        />
      )}

      {tab === "brands" && (
        <ListEditor
          singularLabel="Brand"
          pluralLabel="Brands"
          items={brandsQ.data ?? []}
          isLoading={brandsQ.isLoading}
          error={brandsQ.error}
          usageCounts={usageQ.data?.brands}
          onAdd={async (name) => {
            await listsApi.brands.add(name);
            invalidateAll("l-brands");
          }}
          onUpdate={async (id, patch) => {
            await listsApi.brands.update(id, patch.name);
            invalidateAll("l-brands");
          }}
          onToggle={async (id, active) => {
            await listsApi.brands.toggle(id, active);
            invalidateAll("l-brands");
          }}
        />
      )}

      {tab === "attachments" && (
        <ListEditor
          singularLabel="Attachment"
          pluralLabel="Attachments"
          items={attsQ.data ?? []}
          isLoading={attsQ.isLoading}
          error={attsQ.error}
          usageCounts={usageQ.data?.attachments}
          onAdd={async (name) => {
            await listsApi.attachments.add(name);
            invalidateAll("l-atts");
          }}
          onUpdate={async (id, patch) => {
            await listsApi.attachments.update(id, patch.name);
            invalidateAll("l-atts");
          }}
          onToggle={async (id, active) => {
            await listsApi.attachments.toggle(id, active);
            invalidateAll("l-atts");
          }}
        />
      )}

      {tab === "powers" && (
        <ListEditor
          singularLabel="Power train"
          pluralLabel="Power trains"
          items={powersQ.data ?? []}
          isLoading={powersQ.isLoading}
          error={powersQ.error}
          usageCounts={usageQ.data?.power_trains}
          onAdd={async (name) => {
            await listsApi.powerTrains.add(name);
            invalidateAll("l-powers");
          }}
          onUpdate={async (id, patch) => {
            await listsApi.powerTrains.update(id, patch.name);
            invalidateAll("l-powers");
          }}
          onToggle={async (id, active) => {
            await listsApi.powerTrains.toggle(id, active);
            invalidateAll("l-powers");
          }}
        />
      )}
    </div>
  );
}
