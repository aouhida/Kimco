import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { useAuth } from "@/auth/AuthProvider";
import { plainMessage } from "@/lib/errors";
import { employeesApi, type RosterEmployee } from "@/data/employees";
import { populateNewEmployeeFromBullhorn } from "@/lib/bullhornLookup";
import type { Branch, Division, Group, Location } from "@/data/setup";
import type { NamedItem } from "@/data/lists";
import { normalizeName } from "@/employees/employeeHelpers";
import { LocationPicker } from "@/components/shared/LocationPicker";
import { BullhornLookup } from "./BullhornLookup";

const LAST_LOC_KEY = "forklift_add_last_location";

interface Props {
  locations: Location[];
  groups: Group[];
  branches: Branch[];
  divisions: Division[];
  agencies: NamedItem[];
  onSaved: (employee: RosterEmployee, locationLabel: string, message: string) => void;
}

/** Step 1: Details (A2: ADD-10 to ADD-16). */
export function DetailsStep({ locations, groups, branches, divisions, agencies, onSaved }: Props) {
  const { can, role } = useAuth();
  const canOpenRecord = can("employees") >= 1;
  const eidInputRef = useRef<HTMLInputElement | null>(null);

  const activeAgencies = useMemo(() => agencies.filter((a) => a.active), [agencies]);
  const defaultAgencyId = useMemo(() => {
    const kimco = activeAgencies.find((a) => a.name.trim().toLowerCase() === "kimco");
    return kimco?.id ?? activeAgencies[0]?.id ?? "";
  }, [activeAgencies]);

  const [eid, setEid] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [buildingId, setBuildingId] = useState("");
  const [agencyId, setAgencyId] = useState("");
  const [fieldError, setFieldError] = useState<{ field: "eid" | "name" | "location" | "general"; text: string } | null>(null);
  const [duplicate, setDuplicate] = useState<RosterEmployee | null>(null);

  const lookupSeqRef = useRef(0);

  // Focus EID when page opens (A2)
  useEffect(() => {
    eidInputRef.current?.focus();
  }, []);

  // Preselect remembered location if still active & visible (ADD-10)
  useEffect(() => {
    if (buildingId || locations.length === 0) return;
    try {
      const remembered = window.localStorage.getItem(LAST_LOC_KEY);
      if (remembered && locations.some((l) => l.id === remembered && l.active)) {
        setBuildingId(remembered);
      }
    } catch {
      // ignore storage errors
    }
  }, [locations, buildingId]);

  // Default agency to KIMCO or first active agency (A2)
  useEffect(() => {
    if (!agencyId && defaultAgencyId) {
      setAgencyId(defaultAgencyId);
    }
  }, [defaultAgencyId, agencyId]);

  const locById = useMemo(() => new Map(locations.map((l) => [l.id, l])), [locations]);
  const groupById = useMemo(() => new Map(groups.map((g) => [g.id, g])), [groups]);

  const formatLocWithGroup = (id: string) => {
    const l = locById.get(id);
    if (!l) return "Unknown location";
    const g = groupById.get(l.campus_id);
    return g ? `${l.code} · ${g.name}` : l.code;
  };

  // ADD-11: Live duplicate check after 4+ digits, debounced ~350ms, ignoring stale results
  useEffect(() => {
    setDuplicate(null);
    if (eid.length < 4) {
      lookupSeqRef.current++;
      return undefined;
    }
    const seq = ++lookupSeqRef.current;
    const num = Number(eid);
    const timer = window.setTimeout(async () => {
      try {
        const found = await employeesApi.findByEid(num);
        if (lookupSeqRef.current !== seq) return;
        setDuplicate(found);
      } catch {
        // ignore transient lookup failures; server validates on save
      }
    }, 350);
    return () => window.clearTimeout(timer);
  }, [eid]);

  const save = useMutation({
    mutationFn: async (clean: { eid: string; firstName: string; lastName: string; building: string; agency: string | null }) => {
      const newId = await employeesApi.add(clean);
      const bh = await populateNewEmployeeFromBullhorn(newId);
      const fresh = await employeesApi.one(newId);
      const emp: RosterEmployee = fresh ?? {
        id: newId,
        bullhorn_id: Number(clean.eid),
        first_name: clean.firstName,
        last_name: clean.lastName,
        agency_id: clean.agency ?? defaultAgencyId,
        home_building_id: clean.building,
        photo_path: null,
        status: "active",
        status_date: new Date().toLocaleDateString("en-CA"),
        source: "manual",
      };
      return { emp, verified: bh.found };
    },
    onSuccess: ({ emp, verified }) => {
      try {
        window.localStorage.setItem(LAST_LOC_KEY, emp.home_building_id);
      } catch {
        // ignore storage errors
      }
      const msg = verified
        ? `${emp.first_name} ${emp.last_name} added and verified in Bullhorn`
        : `${emp.first_name} ${emp.last_name} added`;
      onSaved(emp, formatLocWithGroup(emp.home_building_id), msg);
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFieldError(null);

    // ADD-13: Checks on save, in exact order
    if (!/^\d{1,12}$/.test(eid)) {
      setFieldError({ field: "eid", text: "Enter the Bullhorn ID (numbers only)." });
      eidInputRef.current?.focus();
      return;
    }
    if (duplicate) {
      setFieldError({ field: "eid", text: "That EID is already in the app. Open their record instead." });
      return;
    }
    const fn = normalizeName(firstName);
    const ln = normalizeName(lastName);
    if (!fn || !ln) {
      setFieldError({ field: "name", text: "First and last name are required." });
      return;
    }
    if (!buildingId) {
      setFieldError({ field: "location", text: "Choose a location." });
      return;
    }

    save.mutate({
      eid,
      firstName: fn,
      lastName: ln,
      building: buildingId,
      agency: agencyId || null,
    });
  };

  return (
    <form noValidate className="space-y-4" onSubmit={handleSubmit}>
      <div>
        <label className="label" htmlFor="add-eid">
          Bullhorn ID (EID)
        </label>
        <input
          ref={eidInputRef}
          id="add-eid"
          type="text"
          inputMode="numeric"
          autoComplete="off"
          maxLength={12}
          placeholder="Numbers only"
          aria-describedby={fieldError?.field === "eid" ? "add-eid-err" : duplicate ? "add-dup-warn" : undefined}
          className="field"
          value={eid}
          onChange={(e) => {
            const digits = e.target.value.replace(/\D/g, "").slice(0, 12);
            setEid(digits);
            if (fieldError?.field === "eid") setFieldError(null);
          }}
        />

        {duplicate && (
          <div id="add-dup-warn" role="alert" className="mt-2 rounded-lg border border-amber-400 bg-amber-50 p-3 text-sm text-amber-950 space-y-1">
            <p>
              Already in the app: <strong>{duplicate.first_name} {duplicate.last_name}</strong> ·{" "}
              {formatLocWithGroup(duplicate.home_building_id)}
              {duplicate.status !== "active" ? " · Terminated" : ""}
            </p>
            {duplicate.status !== "active" && (
              <p className="text-xs text-amber-900">
                This person is in the app as terminated. Open their record to reactivate them.
              </p>
            )}
            {canOpenRecord && (
              <Link
                to={`/employees/${duplicate.id}`}
                className="inline-block text-xs font-semibold text-navy-800 underline hover:text-navy-950"
              >
                Open record
              </Link>
            )}
          </div>
        )}

        {fieldError?.field === "eid" && (
          <p id="add-eid-err" role="alert" className="mt-1.5 text-sm font-semibold text-red-800">
            {fieldError.text}
          </p>
        )}
      </div>

      <BullhornLookup
        eid={eid}
        blockedByDuplicate={Boolean(duplicate)}
        isClient={role === "client"}
        onConfirmCandidate={(c) => {
          setEid(String(c.eid).replace(/\D/g, "").slice(0, 12));
          setFirstName(c.first_name);
          setLastName(c.last_name);
        }}
      />

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="add-first">
            First name
          </label>
          <input
            id="add-first"
            type="text"
            autoCapitalize="words"
            autoComplete="given-name"
            aria-describedby={fieldError?.field === "name" ? "add-name-err" : undefined}
            className="field"
            value={firstName}
            onChange={(e) => {
              setFirstName(e.target.value);
              if (fieldError?.field === "name") setFieldError(null);
            }}
          />
        </div>
        <div>
          <label className="label" htmlFor="add-last">
            Last name
          </label>
          <input
            id="add-last"
            type="text"
            autoCapitalize="words"
            autoComplete="family-name"
            aria-describedby={fieldError?.field === "name" ? "add-name-err" : undefined}
            className="field"
            value={lastName}
            onChange={(e) => {
              setLastName(e.target.value);
              if (fieldError?.field === "name") setFieldError(null);
            }}
          />
        </div>
      </div>

      {fieldError?.field === "name" && (
        <p id="add-name-err" role="alert" className="text-sm font-semibold text-red-800">
          {fieldError.text}
        </p>
      )}

      <div>
        <LocationPicker
          id="add-location"
          label="Location"
          value={buildingId}
          onChange={(id) => {
            setBuildingId(id);
            if (fieldError?.field === "location") setFieldError(null);
          }}
          locations={locations}
          groups={groups}
          branches={branches}
          divisions={divisions}
          errorId={fieldError?.field === "location" ? "add-loc-err" : undefined}
        />
        {fieldError?.field === "location" && (
          <p id="add-loc-err" role="alert" className="mt-1.5 text-sm font-semibold text-red-800">
            {fieldError.text}
          </p>
        )}
      </div>

      <div>
        <label className="label" htmlFor="add-agency">
          Agency
        </label>
        <select
          id="add-agency"
          className="field"
          value={agencyId}
          onChange={(e) => setAgencyId(e.target.value)}
        >
          {activeAgencies.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
      </div>

      {save.error && (
        <p role="alert" className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm font-semibold text-red-800">
          {plainMessage(save.error)}
        </p>
      )}

      <div className="pt-2">
        <button type="submit" className="btn btn-primary w-full" disabled={save.isPending}>
          {save.isPending ? "Saving…" : "Save and continue"}
        </button>
      </div>
    </form>
  );
}
