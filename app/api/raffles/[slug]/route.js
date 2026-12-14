import { bad, body, json, wrap } from "@/lib/server/http";
import { clientInfo, getCustomerId, getOrderAccess } from "@/lib/server/auth";
import { enterRaffle, leaveRaffle, myRaffle } from "@/lib/server/raffles";

export const dynamic = "force-dynamic";
const who = async () => [await getCustomerId(), await getOrderAccess()];
const out = r => (r.error ? bad(r.error, r.status) : json(r));
// Моё участие: билеты, номера и выигрыш
export const GET = wrap(async (req, { params }) => out(await myRaffle((await params).slug, ...(await who()))));
// { agree: true } — участвовать; { leave: true } — отказаться и удалить запись об участии
export const POST = wrap(async (req, { params }) => {
  const b = await body(req), slug = (await params).slug, ids = await who();
  return out(b.leave ? await leaveRaffle(slug, ...ids) : await enterRaffle(slug, ...ids, { agree: b.agree, ip: (await clientInfo()).ip }));
});
