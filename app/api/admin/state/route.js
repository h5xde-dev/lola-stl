import { revalidatePath } from "next/cache";
import { adminOnly, bad, body, json, staffOnly, wrap } from "@/lib/server/http";
import { adminRole } from "@/lib/server/auth";
import * as R from "@/lib/server/repo";
import { serializeOrders } from "@/lib/server/shop";
import { activeProvider, provider, tochkaReady, yookassaReady } from "@/lib/server/pay";
import { mailProvider } from "@/lib/server/notify";
import { deleteFile, s3Configured } from "@/lib/server/storage";
import { mergeCompany, mergeHome, mergeSeo } from "@/lib/content";
import { mergePayments, PAY_METHODS } from "@/lib/payments";
import { modelFiles } from "@/lib/models";

export const dynamic = "force-dynamic";

// Всё, с чем работает админка: каталог целиком (со скрытыми), настройки, промокоды, наборы, заказы.
export const GET = wrap(async () => {
  const deny = await staffOnly(); if (deny) return deny;
  if ((await adminRole()) === "seo") return json(await seoState());
  await R.cancelStale();
  const [categories, models, st, promoCodes, bundles, orders, articles] = await Promise.all([
    R.getCategories(), R.getModelsAll(), R.getSettings(), R.getPromoCodes(), R.getBundles(), R.allOrders(), R.getArticles(),
  ]);
  return json({
    role: "owner",
    categories, models, promoCodes, bundles, articles,
    home: mergeHome(st.home), seo: mergeSeo(st.seo), company: mergeCompany(st.company), payments: mergePayments(st.payments), tochka: st.tochka || null,
    prices: st.prices, promo: !!st.promo?.on, promoAuto: !!st.promo?.auto, promoStart: st.promo?.start, promoEnd: st.promo?.end,
    loyalty: st.loyalty,
    orders: (await serializeOrders(orders.filter(o => o.status !== "pending"), { withLog: true })),
    pendingOrders: orders.filter(o => o.status === "pending").length,
    testOrders: orders.filter(o => o.test).length,
    services: { yookassa: yookassaReady(), tochka: tochkaReady(), payProvider: activeProvider(), payments: provider(), mail: mailProvider() || "journal", storage: s3Configured() ? "s3" : "local", telegram: !!process.env.TELEGRAM_BOT_TOKEN, db: process.env.DATABASE_URL ? "postgres" : "pglite" },
  });
});

// Сохранения выполняются строго по очереди: два одновременных запроса из админки
// (быстрые правки, вторая вкладка) не перемешиваются в базе.
let queue = Promise.resolve();
const serial = fn => { const run = queue.then(fn, fn); queue = run.catch(() => {}); return run; };

// Сохранение изменений: приходят только изменившиеся разделы.
export const PUT = wrap(async req => {
  const deny = await staffOnly(); if (deny) return deny;
  const b = await body(req);
  if ((await adminRole()) === "seo") return serial(() => saveSeo(b));
  return serial(() => save(b));
});

// ---------- сеошник ----------
// Видит каталог и тексты, но не заказы, покупателей, промокоды, оплату и почту.
// Цены и акции нужны, чтобы сайт правильно считал корзину, если сеошник перейдёт из админки на сайт.
async function seoState() {
  const [categories, models, st, bundles, articles] = await Promise.all([R.getCategories(), R.getModelsAll(), R.getSettings(), R.getBundles(), R.getArticles()]);
  return {
    role: "seo",
    categories, models, articles, bundles, promoCodes: [],
    home: mergeHome(st.home), seo: mergeSeo(st.seo), company: mergeCompany(st.company), payments: mergePayments(st.payments),
    prices: st.prices, promo: !!st.promo?.on, promoAuto: !!st.promo?.auto, promoStart: st.promo?.start, promoEnd: st.promo?.end, loyalty: st.loyalty,
    orders: [], pendingOrders: 0, testOrders: 0, services: {},
  };
}
// Что сеошник может менять: у моделей — описание, метки и SEO-поля; у категорий — описание и SEO-поля;
// статьи — целиком; настройки раздела «SEO». Всё остальное в запросе — ошибка 403.
const SEO_MODEL = ["desc", "tags", "seoTitle", "seoDesc"];
const SEO_CAT = ["desc", "seoTitle", "seoDesc"];
async function saveSeo(b) {
  const allowed = new Set(["modelsChanged", "categories", "articles", "seo"]);
  const extra = Object.keys(b).filter(k => !allowed.has(k));
  if (extra.length) return bad("Этот раздел доступен только владелице магазина.", 403);
  let modelsResult = null;
  if (Array.isArray(b.modelsChanged)) {
    const cur = Object.fromEntries((await R.getModelsForOrders()).map(m => [m.id, m]));
    // Берём модель из базы и переносим только разрешённые поля; новых моделей сеошник не создаёт
    const list = b.modelsChanged.filter(m => cur[m?.id]).map(m => ({ ...cur[m.id], ...Object.fromEntries(SEO_MODEL.filter(k => k in m).map(k => [k, k === "tags" ? (Array.isArray(m.tags) ? m.tags.map(String).slice(0, 30) : []) : String(m[k] ?? "").slice(0, 5000)])), rev: m.rev }));
    const r = await R.saveModelsPartial(list);
    modelsResult = { revs: Object.fromEntries(r.saved.map(x => [x.id, x.rev])), conflicts: r.conflicts };
  }
  if (Array.isArray(b.categories)) {
    const incoming = Object.fromEntries(b.categories.filter(c => c?.id).map(c => [c.id, c]));
    const all = (await R.getCategories()).map(c => incoming[c.id] ? { ...c, ...Object.fromEntries(SEO_CAT.filter(k => k in incoming[c.id]).map(k => [k, String(incoming[c.id][k] ?? "").slice(0, 5000)])) } : c);
    await R.saveCategories(all);
  }
  if (Array.isArray(b.articles)) await R.saveArticles(b.articles);
  if (b.seo && typeof b.seo === "object" && !Array.isArray(b.seo)) await R.setSettings({ seo: Object.fromEntries(Object.entries(b.seo).map(([k, v]) => [k, String(v ?? "").slice(0, 2000)])) });
  R.invalidate();
  revalidatePath("/", "layout");
  return json({ ok: true, ...(modelsResult ? { models: modelsResult } : {}) });
}

async function save(b) {
  // Старая версия админки присылала весь список моделей и «удаляла» всё, чего в нём не было.
  // Открытая до обновления вкладка получит понятную ошибку и ничего не испортит.
  if (Array.isArray(b.models)) return json({ error: "Админка обновилась — обновите страницу (F5), чтобы сохранить изменения." }, 409);
  let modelsResult = null;
  // Новый способ: только изменённые модели с номером версии (см. R.saveModelsPartial)
  if (Array.isArray(b.modelsChanged)) {
    const r = await R.saveModelsPartial(b.modelsChanged);
    // Файлы, которые убрали или заменили у модели, удаляем — только если на них больше не ссылается ни одна модель
    const old = r.saved.flatMap(x => (x.before ? modelFiles(x.before).map(f => f.key) : []));
    if (old.length) {
      const used = await R.usedFileKeys();
      await Promise.all([...new Set(old)].filter(k => !used.has(k)).map(k => deleteFile(k)));
    }
    modelsResult = { revs: Object.fromEntries(r.saved.map(x => [x.id, x.rev])), conflicts: r.conflicts };
  }
  if (Array.isArray(b.categories)) await R.saveCategories(b.categories);
  if (Array.isArray(b.promoCodes)) await R.savePromoCodes(b.promoCodes);
  if (Array.isArray(b.bundles)) await R.saveBundles(b.bundles);
  if (Array.isArray(b.articles)) await R.saveArticles(b.articles);
  const st = {};
  const obj = v => v && typeof v === "object" && !Array.isArray(v);
  if (obj(b.home)) st.home = b.home;
  if (obj(b.seo)) st.seo = Object.fromEntries(Object.entries(b.seo).map(([k, v]) => [k, String(v ?? "").slice(0, 2000)]));
  if (obj(b.payments)) st.payments = { ...Object.fromEntries(PAY_METHODS.map(m => [m.id, !!b.payments[m.id]])), testFor: b.payments.testFor === "all" ? "all" : "admin" };
  if (obj(b.company)) st.company = Object.fromEntries(Object.entries(b.company).map(([k, v]) => [k, String(v ?? "").slice(0, 300)]));
  if (b.prices) st.prices = b.prices;
  if ("promo" in b || "promoAuto" in b || "promoStart" in b || "promoEnd" in b) {
    const cur = (await R.getSettings()).promo || {};
    st.promo = { on: "promo" in b ? !!b.promo : cur.on, auto: "promoAuto" in b ? !!b.promoAuto : cur.auto, start: b.promoStart ?? cur.start, end: b.promoEnd ?? cur.end };
  }
  if (b.loyalty) st.loyalty = { on: !!b.loyalty.on, percent: Math.max(0, Math.min(99, Math.round(+b.loyalty.percent || 0))) };
  if (Object.keys(st).length) await R.setSettings(st);
  R.invalidate();              // кеш данных в памяти
  revalidatePath("/", "layout"); // кеш готовых страниц — сайт сразу показывает новые цены, акции и модели
  return json({ ok: true, ...(modelsResult ? { models: modelsResult } : {}) });
}
