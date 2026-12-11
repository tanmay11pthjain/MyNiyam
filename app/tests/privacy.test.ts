// Data rights: a family's copy of its data, deleting it itself, and an admin deleting it on request.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "@/server/db";
import { createProfile, findSanghByCode, joinSangh } from "@/server/onboarding";
import { setLog } from "@/server/today";
import { adminEraseFamily, deleteMyAccount } from "@/server/privacy";
import { memberReport, myReport, personWorkbook } from "@/server/person-report";
import { toXlsx } from "@/server/xlsx";

let n = 0;
const phone = () => `+9195${String(Date.now() % 1e6).padStart(6, "0")}${String(n++ % 100).padStart(2, "0")}`;
let heer: string, shan: string;
const heerAdmin = phone();

beforeAll(async () => {
  heer = (await findSanghByCode("HEER01"))!.id;
  shan = (await findSanghByCode("SHAN01"))!.id;
  await sql()`insert into public.sangh_admins (sangh_id, phone) values (${heer}, ${heerAdmin})`;
});
afterAll(async () => { await sql().end(); });

async function family(sanghId = heer) {
  const p = phone();
  const r = await joinSangh(p, sanghId);
  if (r.kind === "closed" || r.kind === "limit") throw new Error(r.kind);
  const prof = await createProfile(r.accountId, p, { name: "Asha", relation: "self", consent: false });
  if (!prof.ok) throw new Error("profile");
  return { phone: p, accountId: r.accountId, profileId: prof.profile.id };
}

describe("data rights", () => {
  it("a member downloads their own data, with logs", async () => {
    const f = await family();
    const [nm] = await sql()`select id from public.niyams where sangh_id = ${heer} and type = 'yesno' and status = 'active' limit 1`;
    const [{ d }] = await sql()`select private.local_today()::text as d`;
    await setLog(f.accountId, f.profileId, { niyamId: nm.id, date: d });
    const x = (await myReport(f.accountId, f.profileId))!;
    expect(x.name).toBe("Asha");
    expect(x.phone.replace(/\D/g, "")).toBe(f.phone.slice(1));
    expect(x.daily).toHaveLength(1);
    expect(x.totals).toMatchObject({ daysLogged: 1, kept: 1 });
    expect(x.totals.ap).toBeGreaterThanOrEqual(0);
    const file = toXlsx(personWorkbook(x));
    expect(file[0]).toBe(0x50); // a zip ("PK")
    // Someone else's person is not this member's to download.
    const other = await family();
    expect(await myReport(f.accountId, other.profileId)).toBeNull();
  });

  it("a member deletes their number and everything on it", async () => {
    const f = await family();
    expect(await deleteMyAccount(f.accountId)).toBe(true);
    expect(await sql()`select 1 from public.accounts where id = ${f.accountId}`).toHaveLength(0);
    expect(await sql()`select 1 from public.profiles where id = ${f.profileId}`).toHaveLength(0);
  });

  it("an admin sees reports of and erases only their own sangh's families", async () => {
    const mine = await family();
    const other = await family(shan);
    const [{ d }] = await sql()`select private.local_today()::text as d`;
    expect((await memberReport(heerAdmin, heer, mine.profileId, d, d))!.name).toBe("Asha");
    expect(await memberReport(heerAdmin, heer, other.profileId, d, d)).toBeNull();
    expect(await adminEraseFamily(heerAdmin, heer, other.accountId)).toBe(false);
    expect(await sql()`select 1 from public.accounts where id = ${other.accountId}`).toHaveLength(1);
    expect(await adminEraseFamily(heerAdmin, heer, mine.accountId)).toBe(true);
    expect(await sql()`select 1 from public.accounts where id = ${mine.accountId}`).toHaveLength(0);
  });
});
