import "server-only";
import { asAccount, asAdmin, pgCode, type Tx } from "./db";
import { deleteFiles, keyFromUrl } from "./storage";

// Data rights (DPDP Act): deleting a family's data for good. Members do this for their own number; a
// sangh admin does it for a family that asks them. A member's copy of their data is the Excel report
// in person-report.ts (Profile > Download my data).

const photoKeys = (tx: Tx, accountId: string) =>
  tx<{ photo_url: string | null }[]>`select photo_url from public.profiles where account_id = ${accountId} and photo_url is not null`;

/** Deletes the signed-in member's number, everyone on it and all their logs, now. */
export async function deleteMyAccount(accountId: string): Promise<boolean> {
  const { done, keys } = await asAccount(accountId, async (tx) => {
    const keys = (await photoKeys(tx, accountId)).map((r) => keyFromUrl(r.photo_url)).filter((k): k is string => !!k);
    const [r] = await tx`select public.delete_my_account() as ok`;
    return { done: r.ok as boolean, keys };
  });
  if (done) await deleteFiles(keys);
  return done;
}

/** An admin deletes a family's data now, at the family's request. False if it isn't in this admin's sangh. */
export async function adminEraseFamily(phone: string, sanghId: string, accountId: string): Promise<boolean> {
  try {
    const { done, keys } = await asAdmin(phone, async (tx) => {
      const [mine] = await tx`select 1 from public.accounts where id = ${accountId} and sangh_id = ${sanghId}`;
      if (!mine) return { done: false, keys: [] as string[] };
      const keys = (await photoKeys(tx, accountId)).map((r) => keyFromUrl(r.photo_url)).filter((k): k is string => !!k);
      const [r] = await tx`select public.admin_erase_family(${accountId}) as ok`;
      return { done: r.ok as boolean, keys };
    });
    if (done) await deleteFiles(keys);
    return done;
  } catch (e) {
    if (pgCode(e) === "42501") return false;
    throw e;
  }
}
