import { adminOnly, wrap } from "@/lib/server/http";
import { analytics, periodFrom } from "@/lib/server/analytics";
import { analyticsXlsx } from "@/lib/server/analytics-xlsx";
import { cancelStale } from "@/lib/server/repo";

export const dynamic = "force-dynamic";

// Выгрузка аналитики за тот же период, что открыт на странице
export const GET = wrap(async req => {
  const deny = await adminOnly(); if (deny) return deny;
  await cancelStale();
  const a = await analytics(periodFrom(req.url));
  const buf = await analyticsXlsx(a);
  const name = `lola.stl_аналитика_${a.period.fromKey}_${a.period.toKey}.xlsx`;
  return new Response(buf, { headers: {
    "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "Content-Disposition": `attachment; filename="lola.stl_analytics_${a.period.fromKey}_${a.period.toKey}.xlsx"; filename*=UTF-8''${encodeURIComponent(name)}`,
    "Cache-Control": "private, no-store",
  } });
});
