import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { IconBolt, IconForklift, IconPuzzle, IconTag } from "@tabler/icons-react";
import { listsApi } from "@/data/lists";
import { ListEditor } from "@/components/equipment/ListEditor";

type Tab = "types" | "brands" | "attachments" | "powers";

/** Streamlined Equipment Lists page (Spec 12 A2: EQ-10..EQ-21). Admin only. */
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

  const countActive = (arr?: { active: boolean }[]) => (arr ?? []).filter((x) => x.active).length;

  const tabs: { key: Tab; label: string; active: number; total: number; Icon: typeof IconForklift }[] = [
    { key: "types", label: "Equipment types", active: countActive(typesQ.data), total: typesQ.data?.length ?? 0, Icon: IconForklift },
    { key: "brands", label: "Brands", active: countActive(brandsQ.data), total: brandsQ.data?.length ?? 0, Icon: IconTag },
    { key: "attachments", label: "Attachments", active: countActive(attsQ.data), total: attsQ.data?.length ?? 0, Icon: IconPuzzle },
    { key: "powers", label: "Power trains", active: countActive(powersQ.data), total: powersQ.data?.length ?? 0, Icon: IconBolt },
  ];

  const combosLink = (
    <Link to="/setup/equipment-combos" className="font-semibold text-navy-800 hover:underline">
      Manage equipment combos →
    </Link>
  );

  return (
    <div className="space-y-4">
      {/* 4-card interactive KPI / Tab strip */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4" role="tablist" aria-label="Equipment lists">
        {tabs.map(({ key, label, active, total, Icon }) => {
          const selected = tab === key;
          return (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={selected}
              className={`flex items-start justify-between rounded-xl border px-3.5 py-3 text-left transition ${
                selected
                  ? "border-navy-800 bg-navy-900 text-white shadow-sm"
                  : "border-slate-200 bg-white text-slate-900 hover:border-navy-300 hover:bg-slate-50"
              }`}
              onClick={() => setTab(key)}
            >
              <div>
                <p className={`text-[11px] font-semibold uppercase tracking-wide ${selected ? "text-navy-200" : "text-slate-500"}`}>
                  {label}
                </p>
                <p className="mt-1 text-xl font-bold">
                  {active}
                  <span className={`ml-1.5 text-xs font-normal ${selected ? "text-navy-200" : "text-slate-500"}`}>
                    active{total > active ? ` / ${total}` : ""}
                  </span>
                </p>
              </div>
              <Icon size={18} aria-hidden="true" className={selected ? "text-navy-200" : "text-slate-400"} />
            </button>
          );
        })}
      </div>

      {tab === "types" && (
        <ListEditor
          key="types"
          singularLabel="Equipment type"
          pluralLabel="Equipment types"
          hasSortOrder
          sortOrderNote="Order controls the order lines print on the badge (1 prints first)."
          headerRight={combosLink}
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
          key="brands"
          singularLabel="Brand"
          pluralLabel="Brands"
          headerRight={combosLink}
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
          key="attachments"
          singularLabel="Attachment"
          pluralLabel="Attachments"
          headerRight={combosLink}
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
          key="powers"
          singularLabel="Power train"
          pluralLabel="Power trains"
          headerRight={combosLink}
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
