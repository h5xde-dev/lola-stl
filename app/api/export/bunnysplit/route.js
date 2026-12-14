import { json, bad, wrap } from "@/lib/server/http";
import { buildBunnySplitCatalog, bunnySplitConfigured, checkBunnySplitToken } from "@/lib/server/bunnysplit";

export const dynamic = "force-dynamic";

// Каталог для BunnySplit: GET с Authorization: Bearer <BUNNYSPLIT_TOKEN>.
// Ответ — массив товаров (id, title, description, price, category, images, files).
export const GET = wrap(async req => {
  if (!bunnySplitConfigured()) return bad("Экспорт не настроен: задайте BUNNYSPLIT_TOKEN", 503);
  if (!checkBunnySplitToken(req)) return bad("Нужен Authorization: Bearer <token>", 401);
  return json(await buildBunnySplitCatalog());
});
