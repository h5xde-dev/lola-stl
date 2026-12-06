import { adminOnly, json, wrap } from "@/lib/server/http";
import { analytics, periodFrom } from "@/lib/server/analytics";

export const dynamic = "force-dynamic";

// Все проданные за период модели — для кнопки «Показать все» на странице аналитики
export const GET = wrap(async req => {
  const deny = await adminOnly(); if (deny) return deny;
  const a = await analytics(periodFrom(req.url));
  return json({ models: a.full.models });
});
