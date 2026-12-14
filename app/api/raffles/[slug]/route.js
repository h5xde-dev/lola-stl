import { bad, json, wrap } from "@/lib/server/http";
import { getCustomerId, getOrderAccess } from "@/lib/server/auth";
import { myRaffle } from "@/lib/server/raffles";

export const dynamic = "force-dynamic";
const out = r => (r.error ? bad(r.error, r.status) : json(r));
// Билеты покупателя. Участие автоматическое: отдельной записи нет.
export const GET = wrap(async (req, { params }) => out(await myRaffle((await params).slug, await getCustomerId(), await getOrderAccess())));
