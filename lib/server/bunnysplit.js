// Экспорт каталога для BunnySplit: один JSON-массив товаров и подписанные ссылки на STL.
import { createHash, timingSafeEqual } from "node:crypto";
import { sign } from "./auth.js";
import { getCategories, getPublicModels, getSettings } from "./repo.js";
import { DEFAULT_PRICES, listPrice } from "../pricing.js";
import { catOf, modelAbout, modelFiles } from "../models.js";
import { SITE_URL } from "../site.js";

// Ссылки на файлы в ответе живут неделю: BunnySplit успевает скачать каталог при синхронизации.
export const FILE_TTL = 7 * 86400;

const token = () => String(process.env.BUNNYSPLIT_TOKEN || "").trim();

// Сравнение Bearer-токена без утечки по времени (как у пароля админки).
export function checkBunnySplitToken(req) {
  const want = token();
  if (!want) return false;
  const h = req.headers.get("authorization") || "";
  const m = h.match(/^Bearer\s+(\S+)$/i);
  if (!m) return false;
  const a = createHash("sha256").update(m[1]).digest();
  const b = createHash("sha256").update(want).digest();
  return a.length === b.length && timingSafeEqual(a, b);
}

export const bunnySplitConfigured = () => !!token();

const abs = path => {
  if (!path) return null;
  if (/^https?:\/\//i.test(path)) return path;
  return SITE_URL + (path.startsWith("/") ? path : "/" + path);
};

export function fileExportUrl(key, filename) {
  const t = sign({ purpose: "bunnysplit-file", key, filename, exp: Date.now() + FILE_TTL * 1000 });
  return `${SITE_URL}/api/export/bunnysplit/file/${encodeURIComponent(t)}`;
}

// Массив товаров в формате BunnySplit. Модели без STL пропускаются.
export async function buildBunnySplitCatalog() {
  const [models, categories, settings] = await Promise.all([getPublicModels(), getCategories(), getSettings()]);
  const prices = settings.prices || DEFAULT_PRICES;
  const out = [];
  for (const m of models) {
    const files = modelFiles(m).filter(f => f?.key);
    if (!files.length) continue;
    const cat = catOf(m, categories);
    const priced = { ...m, cat: m.cat || cat?.pricing || "plant" };
    out.push({
      id: m.id,
      title: m.name,
      description: modelAbout(m, categories),
      price: listPrice(prices, priced),
      category: cat?.name || "",
      images: (m.photos || []).map(abs).filter(Boolean),
      files: files.map(f => ({
        url: fileExportUrl(f.key, f.name || `${m.slug || m.id}.stl`),
        name: f.name || `${m.slug || m.id}.stl`,
      })),
    });
  }
  return out;
}
