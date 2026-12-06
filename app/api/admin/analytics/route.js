import { adminOnly, json, wrap } from "@/lib/server/http";
import { analytics, periodFrom } from "@/lib/server/analytics";
import { cancelStale } from "@/lib/server/repo";

export const dynamic = "force-dynamic";

export const GET = wrap(async req => {
  const deny = await adminOnly(); if (deny) return deny;
  await cancelStale();
  return json(await analytics(periodFrom(req.url)));
});
