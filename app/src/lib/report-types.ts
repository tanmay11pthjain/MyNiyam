import type { NiyamType } from "./admin-types";

/** One person's niyams and attendance between two days (both counted). GET /api/admin/members/:id/report */
export type PersonReport = {
  name: string; relation: "self" | "child"; className: string | null; sangh: string; city: string; phone: string;
  joined: string; from: string; to: string;
  totals: {
    daysLogged: number; kept: number; ap: number;
    present: number; late: number; absent: number; gathas: number;
    /** null when no attendance was taken in these dates. */
    attendancePct: number | null;
  };
  /** Each niyam kept at least once: days kept, the total (counts or minutes; days for the rest) and AP. */
  niyams: { name: string; type: NiyamType; days: number; total: number; ap: number }[];
  attendance: { date: string; status: "present" | "late" | "absent"; gathas: number }[];
  daily: { date: string; niyam: string; type: NiyamType; value: number | null; picked: string; ap: number }[];
};
