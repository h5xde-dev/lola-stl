import { revalidatePath } from "next/cache";
import { adminOnly, bad, body, json, wrap } from "@/lib/server/http";
import { raffleAction, raffleForAdmin, rafflesForAdmin, saveRaffle } from "@/lib/server/raffles";

export const dynamic = "force-dynamic";
// Розыгрыши для админки: список, ?id= — один розыгрыш с участниками и победителями
export const GET = wrap(async req => {
  const deny = await adminOnly(); if (deny) return deny;
  const id = Number(new URL(req.url).searchParams.get("id"));
  if (!id) return json({ items: await rafflesForAdmin() });
  const r = await raffleForAdmin(id);
  return r ? json(r) : bad("Розыгрыш не найден", 404);
});
// { id?, data } — создать или сохранить; { id, action, place? } — publish | cancel | delete | draw | replace | notify
export const POST = wrap(async req => {
  const deny = await adminOnly(); if (deny) return deny;
  const b = await body(req), id = Number(b.id) || 0;
  const r = b.action ? await raffleAction(id, { action: b.action, place: Number(b.place) || 0 }) : await saveRaffle(id, b.data || {});
  if (r.error) return bad(r.error, r.status);
  revalidatePath("/", "layout");
  return json(r);
});
