import { useEffect, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { plainMessage } from "@/lib/errors";
import { employeesApi, type RosterEmployee } from "@/data/employees";
import type { NamedItem } from "@/data/lists";
import { normalizeName } from "@/employees/employeeHelpers";

interface Props {
  employee: RosterEmployee;
  agencies: NamedItem[];
  onClose: () => void;
  onSaved: () => void;
}

/** A6 #1: Edit First name, Last name, Agency. EID is never on the form and can never be edited. */
export function EditDetailsForm({ employee, agencies, onClose, onSaved }: Props) {
  const [firstName, setFirstName] = useState(employee.first_name);
  const [lastName, setLastName] = useState(employee.last_name);
  const [agencyId, setAgencyId] = useState(employee.agency_id);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    setFirstName(employee.first_name);
    setLastName(employee.last_name);
    setAgencyId(employee.agency_id);
    setNotice(null);
  }, [employee.id, employee.first_name, employee.last_name, employee.agency_id]);

  // Active agencies plus the person's current agency even if turned off
  const agencyOptions = agencies.filter((a) => a.active || a.id === employee.agency_id);

  const save = useMutation({
    mutationFn: (payload: { first_name: string; last_name: string; agency_id: string }) =>
      employeesApi.updateDetails(employee.id, payload),
    onSuccess: () => {
      onSaved();
      onClose();
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    const fn = normalizeName(firstName);
    const ln = normalizeName(lastName);
    if (!fn || !ln) {
      setNotice("First and last name are required.");
      return;
    }
    if (fn === employee.first_name && ln === employee.last_name && agencyId === employee.agency_id) {
      setNotice("Nothing changed.");
      return;
    }
    save.mutate({ first_name: fn, last_name: ln, agency_id: agencyId });
  };

  return (
    <form className="space-y-3 rounded-lg border border-navy-200 bg-navy-50/40 p-3" onSubmit={handleSubmit}>
      <h3 className="text-sm font-bold text-slate-900">Edit details</h3>
      <div className="grid gap-2.5 sm:grid-cols-2">
        <div>
          <label className="label text-xs" htmlFor="ed-first">First name</label>
          <input
            id="ed-first"
            className="field min-h-9 h-9 text-sm"
            value={firstName}
            onChange={(e) => setFirstName(e.target.value)}
          />
        </div>
        <div>
          <label className="label text-xs" htmlFor="ed-last">Last name</label>
          <input
            id="ed-last"
            className="field min-h-9 h-9 text-sm"
            value={lastName}
            onChange={(e) => setLastName(e.target.value)}
          />
        </div>
      </div>

      <div>
        <label className="label text-xs" htmlFor="ed-agency">Agency</label>
        <select
          id="ed-agency"
          className="field min-h-9 h-9 text-sm"
          value={agencyId}
          onChange={(e) => setAgencyId(e.target.value)}
        >
          {agencyOptions.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
              {!a.active ? " (inactive)" : ""}
            </option>
          ))}
        </select>
      </div>

      <div className="flex items-center gap-2">
        <button type="submit" className="btn btn-primary min-h-9 h-9 px-3 text-xs" disabled={save.isPending}>
          {save.isPending ? "Saving…" : "Save details"}
        </button>
        <button type="button" className="btn btn-secondary min-h-9 h-9 px-3 text-xs" onClick={onClose}>
          Cancel
        </button>
      </div>

      {notice && <p role="status" className="text-xs font-semibold text-amber-900">{notice}</p>}
      {save.error && <p role="alert" className="text-xs font-semibold text-red-800">{plainMessage(save.error)}</p>}
    </form>
  );
}
