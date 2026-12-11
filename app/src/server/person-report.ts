import "server-only";
import { asAccount, asAdmin, type Tx } from "./db";
import type { SheetData } from "./xlsx";
import { formatPhone } from "@/lib/phone";
import type { NiyamOption, NiyamType } from "@/lib/admin-types";
import type { PersonReport } from "@/lib/report-types";

// One person's report: niyams kept and pathshala attendance between two days (both counted).
// Members download their own as Excel (Profile > Download my data); admins see it on a member's page
// and can download it too. Runs inside the caller's role, so row-level security still applies.

export const indiaToday = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);

/** The labels of what was picked: one option (pick one) or several, comma-joined values (pick many). */
function picked(type: NiyamType, options: NiyamOption[], choice: string | null): string {
  if (!choice) return "";
  const values = type === "multi" ? choice.split(",") : [choice];
  return values.map((v) => options.find((o) => o.value === v)?.en ?? v).join(", ");
}

async function build(tx: Tx, profileId: string, from: string | null, to: string): Promise<PersonReport | null> {
  const [p] = await tx`
    select p.id, p.name, p.relation, c.name as class, coalesce(a.phone, a.removed_phone) as phone, s.name as sangh, s.city,
      (p.created_at at time zone 'Asia/Kolkata')::date::text as joined
    from public.profiles p
    join public.accounts a on a.id = p.account_id
    join public.sanghs s on s.id = a.sangh_id
    left join public.classes c on c.id = p.class_id
    where p.id = ${profileId}`;
  if (!p) return null;
  const start = from ?? p.joined;

  const logs = await tx<{ date: string; niyam_id: string; name: string; type: NiyamType; options: NiyamOption[]; value: number | null; choice: string | null; ap: number }[]>`
    select l.log_date::text as date, n.id as niyam_id, n.name, n.type, n.options, l.value, l.choice,
      private.log_tej(n.type, n.points, n.options, l.value, l.choice) as ap
    from public.niyam_logs l join public.niyams n on n.id = l.niyam_id
    where l.profile_id = ${profileId} and l.done and l.log_date between ${start}::date and ${to}::date
    order by l.log_date, n.sort_order, n.name`;
  const marks = await tx<{ date: string; status: "present" | "late" | "absent"; gathas: number }[]>`
    select at.day::text as date, at.status, at.gathas from public.attendance at
    where at.profile_id = ${profileId} and at.day between ${start}::date and ${to}::date
      and not exists (select 1 from public.sangh_holidays h where h.sangh_id = at.sangh_id and h.day = at.day)
    order by at.day`;

  const byNiyam = new Map<string, PersonReport["niyams"][number]>();
  for (const l of logs) {
    const n = byNiyam.get(l.niyam_id) ?? { name: l.name, type: l.type, days: 0, total: 0, ap: 0 };
    n.days += 1;
    n.total += l.type === "count" || l.type === "duration" ? (l.value ?? 0) : 1;
    n.ap += l.ap;
    byNiyam.set(l.niyam_id, n);
  }
  const att = { present: 0, late: 0, absent: 0, gathas: 0 };
  for (const m of marks) { att[m.status]++; att.gathas += m.gathas ?? 0; }
  const classes = att.present + att.late + att.absent;

  return {
    name: p.name, relation: p.relation, className: p.class, sangh: p.sangh, city: p.city, phone: formatPhone(p.phone),
    joined: p.joined, from: start, to,
    totals: {
      daysLogged: new Set(logs.map((l) => l.date)).size, kept: logs.length, ap: logs.reduce((s, l) => s + l.ap, 0),
      present: att.present, late: att.late, absent: att.absent, gathas: att.gathas,
      attendancePct: classes ? Math.round(((att.present + att.late) / classes) * 100) : null,
    },
    niyams: [...byNiyam.values()].sort((a, b) => b.days - a.days || a.name.localeCompare(b.name)),
    attendance: marks.map((m) => ({ date: m.date, status: m.status, gathas: m.gathas ?? 0 })),
    daily: logs.map((l) => ({ date: l.date, niyam: l.name, type: l.type, value: l.value, picked: picked(l.type, l.options, l.choice), ap: l.ap })),
  };
}

/** The signed-in member's own report, from the day they joined to today. */
export const myReport = (accountId: string, profileId: string) =>
  asAccount(accountId, async (tx) => {
    const [own] = await tx`select 1 from public.profiles where id = ${profileId} and account_id = ${accountId} and removed_at is null`;
    return own ? build(tx, profileId, null, indiaToday()) : null;
  });

/** A member of this admin's sangh, or null if they aren't in it. */
export const memberReport = (phone: string, sanghId: string, profileId: string, from: string, to: string) =>
  asAdmin(phone, async (tx) => {
    const [ok] = await tx`
      select 1 from public.profiles p join public.accounts a on a.id = p.account_id
      where p.id = ${profileId} and a.sangh_id = ${sanghId} and p.removed_at is null`;
    return ok ? build(tx, profileId, from, to) : null;
  });

const short = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const STATUS = { present: "Present", late: "Late", absent: "Absent" } as const;
const UNIT: Record<NiyamType, string> = { yesno: "times", choice: "times", multi: "times", count: "times", duration: "minutes" };

/** The report as an Excel workbook: Summary, Niyams, Day by day, Attendance. */
export function personWorkbook(r: PersonReport): SheetData[] {
  const t = r.totals;
  return [
    {
      name: "Summary", widths: [28, 40],
      rows: [
        ["MyNiyam report", r.name],
        ["Pathshala", `${r.sangh}, ${r.city}`],
        ["Class", r.className ?? ""],
        ["Mobile", r.phone],
        ["Joined", short(r.joined)],
        ["Dates", `${short(r.from)} to ${short(r.to)}`],
        [],
        ["Aradhana Points (AP)", t.ap],
        ["Days with a niyam kept", t.daysLogged],
        ["Niyams kept (all days)", t.kept],
        [],
        ["Pathshala: present", t.present],
        ["Pathshala: late", t.late],
        ["Pathshala: absent", t.absent],
        ["Attendance %", t.attendancePct ?? "No attendance taken"],
        ["Gathas", t.gathas],
      ],
    },
    {
      name: "Niyams", widths: [30, 12, 14, 12],
      rows: [["Niyam", "Days kept", "Total", "AP"], ...r.niyams.map((n) => [n.name, n.days, `${n.total} ${UNIT[n.type]}`, n.ap])],
    },
    {
      name: "Day by day", widths: [14, 30, 26, 8],
      rows: [
        ["Date", "Niyam", "Kept", "AP"],
        ...r.daily.map((d) => [d.date, d.niyam,
          d.type === "count" ? `${d.value ?? 0} times` : d.type === "duration" ? `${d.value ?? 0} min` : d.picked || "Yes", d.ap]),
      ],
    },
    {
      name: "Attendance", widths: [14, 12, 10],
      rows: [["Date", "Status", "Gathas"], ...r.attendance.map((a) => [a.date, STATUS[a.status], a.gathas || ""])],
    },
  ];
}

/** "Riya Shah" → "riya-shah", for the file name. */
export const fileSlug = (name: string) => name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "member";
