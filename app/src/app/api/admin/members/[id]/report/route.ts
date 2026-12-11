import { NextResponse } from "next/server";
import { z } from "zod";
import { fail, ok } from "@/server/http";
import { sanghRouteFor } from "@/server/admin/http";
import { DAY } from "@/server/admin/attendance";
import { fileSlug, indiaToday, memberReport, personWorkbook } from "@/server/person-report";
import { toXlsx } from "@/server/xlsx";
import type { PersonReport } from "@/lib/report-types";

// GET /api/admin/members/:id/report?from&to[&format=xlsx] → PersonReport (or the same as Excel):
// one member's niyams kept and attendance for those dates (both counted; at most a year).
// No dates: this month so far.
export const GET = sanghRouteFor("view_members")<{ id: string }>("admin.members.report", async (req, ctx, { id }) => {
  if (!z.uuid().safeParse(id).success) return fail(ctx, { error: "not_found" });
  const q = req.nextUrl.searchParams;
  const to = q.get("to") ?? indiaToday();
  const from = q.get("from") ?? `${to.slice(0, 7)}-01`;
  const span = (Date.parse(to) - Date.parse(from)) / 864e5;
  if (!DAY.test(from) || !DAY.test(to) || Number.isNaN(span) || span < 0 || span >= 366) return fail(ctx, { error: "bad_request" });
  const r = await memberReport(ctx.admin.phone, ctx.sanghId, id, from, to);
  if (!r) return fail(ctx, { error: "not_found" });
  if (q.get("format") !== "xlsx") return ok<PersonReport>(ctx, r);
  return new NextResponse(Buffer.from(toXlsx(personWorkbook(r))), {
    headers: {
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": `attachment; filename="myniyam-${fileSlug(r.name)}-${from}-to-${to}.xlsx"`,
      "cache-control": "no-store",
      "x-request-id": ctx.requestId,
    },
  });
});
