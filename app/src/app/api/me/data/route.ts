import { NextResponse } from "next/server";
import { fail, route } from "@/server/http";
import { fileSlug, myReport, personWorkbook } from "@/server/person-report";
import { readSession } from "@/server/session";
import { toXlsx } from "@/server/xlsx";

// GET /api/me/data → an Excel report of the person who is open on this phone: summary, each niyam,
// every day's niyams and pathshala attendance, from the day they joined.
export const GET = route("me.data", async (req, ctx) => {
  const s = await readSession(req);
  if (!s) return fail(ctx, { error: "unauthorized" });
  if (!s.profileId) return fail(ctx, { error: "not_found" });
  const r = await myReport(s.accountId, s.profileId);
  if (!r) return fail(ctx, { error: "not_found" });
  return new NextResponse(Buffer.from(toXlsx(personWorkbook(r))), {
    headers: {
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": `attachment; filename="myniyam-${fileSlug(r.name)}-${r.to}.xlsx"`,
      "cache-control": "no-store",
      "x-request-id": ctx.requestId,
    },
  });
});
