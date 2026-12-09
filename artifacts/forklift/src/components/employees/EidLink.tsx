import { Link } from "react-router-dom";
import { useAuth } from "@/auth/AuthProvider";

interface Props {
  employeeId: string;
  eid: number | string;
  className?: string;
}

/** R-053 / EMP-03: Every EID shown anywhere in the app links to /employees/:id when the user has employees permission. */
export function EidLink({ employeeId, eid, className = "font-semibold text-navy-800 underline hover:text-navy-600" }: Props) {
  const { can } = useAuth();
  if (can("employees") < 1) return <span>{eid}</span>;
  return (
    <Link to={`/employees/${employeeId}`} className={className}>
      {eid}
    </Link>
  );
}
