// Аналитика заказов для админки. Данных немного (сотни–тысячи заказов), поэтому считаем в памяти:
// одна выборка заказов за период и предыдущий период такой же длины для сравнения.
import * as R from "./repo.js";

const PAID = new Set(["paid", "review", "revoked"]);
const DAY = 864e5, MSK = 3 * 36e5; // Москва — UTC+3 круглый год
const mskKey = d => new Date(+new Date(d) + MSK).toISOString().slice(0, 10);
const mskStart = key => Date.parse(key + "T00:00:00Z") - MSK; // начало дня по Москве

// Ключ интервала графика: день, неделя (с понедельника) или месяц
function bucketOf(d, unit) {
  const k = mskKey(d);
  if (unit === "month") return k.slice(0, 7);
  if (unit === "week") {
    const x = new Date(k + "T12:00:00Z"), wd = (x.getUTCDay() + 6) % 7;
    return mskKey(x.getTime() - wd * DAY);
  }
  return k;
}
function buckets(from, to, unit) {
  const out = [], seen = new Set();
  for (let t = from; t < to; t += DAY) { const k = bucketOf(t, unit); if (!seen.has(k)) { seen.add(k); out.push(k); } }
  const last = bucketOf(to - 1, unit); if (!seen.has(last)) out.push(last);
  return out;
}

// Покупка за деньги. Заказ на 0 ₽ без скидки — это бесплатные модели: их не считаем ни заказами,
// ни покупателями, иначе падает средний чек и раздуваются «Популярные модели».
const isPaid = o => o.paid_at && PAID.has(o.status);
const isMoney = o => o.total > 0 || (o.discount?.amount || 0) > 0;
const who = o => o.customer_id ?? "o" + o.id;
const BASKETS = [[1, 1, "1 модель"], [2, 2, "2 модели"], [3, 3, "3 модели"], [4, 5, "4–5 моделей"], [6, 10, "6–10 моделей"], [11, 1e9, "11 и больше"]];

// paid — оплаченные за период (по дате оплаты), created — созданные за период (для доли оплативших)
function summarize(paid, created, firstPaid, isFreeModel) {
  const money = paid.filter(isMoney), free = paid.filter(o => !isMoney(o));
  const revenue = money.reduce((a, o) => a + o.total, 0);
  const items = money.reduce((a, o) => a + (o.lines || []).filter(l => !isFreeModel(l.id)).length, 0);
  const gifts = money.reduce((a, o) => a + (o.lines || []).filter(l => l.gift).length, 0);
  const discounts = money.reduce((a, o) => a + (o.discount?.amount || 0), 0);
  const customers = new Set(money.map(who));
  const newCustomers = [...customers].filter(c => {
    const f = firstPaid.get(c);
    return f && money.some(o => who(o) === c && +new Date(o.paid_at) === f);
  }).length;
  // Доля оплативших считается по людям, а не по заказам: если покупатель не оплатил с первого раза,
  // оформил заказ заново и оплатил, — это одна покупка, а не «один из двух».
  const tried = created.filter(isMoney), triedBy = new Set(tried.map(who));
  const paidBy = new Set(tried.filter(isPaid).map(who));
  // Не дошли до оплаты: люди, у которых за период нет ни одного оплаченного заказа; сумма — их последний заказ
  const lost = new Map();
  for (const o of tried) if (!paidBy.has(who(o)) && !isPaid(o)) lost.set(who(o), o);
  return {
    revenue, orders: money.length, avg: money.length ? Math.round(revenue / money.length) : 0, items, gifts, discounts,
    perOrder: money.length ? Math.round(items / money.length * 10) / 10 : 0,
    created: tried.length, people: triedBy.size, payers: paidBy.size, conversion: triedBy.size ? paidBy.size / triedBy.size : 0,
    lostPeople: lost.size, lostSum: [...lost.values()].reduce((a, o) => a + o.total, 0),
    customers: customers.size, newCustomers, returning: customers.size - newCustomers,
    perCustomer: customers.size ? Math.round(revenue / customers.size) : 0,
    freeOrders: free.length, freeItems: free.reduce((a, o) => a + (o.items?.length || 0), 0),
  };
}

// Период: days (7, 30, 90, 365; 0 — всё время) или свои даты from/to (YYYY-MM-DD, по Москве, включительно)
export async function analytics({ days = 30, from: fromKey, to: toKey } = {}) {
  const now = Date.now();
  const custom = !!(fromKey && toKey);
  const all = !custom && !days;
  const [firstRows, models, cats, contacts] = await Promise.all([R.firstPaidByCustomer(), R.getModelsForOrders(), R.getCategories(), R.customerContacts()]);
  const byId = Object.fromEntries(models.map(m => [m.id, m]));
  const contact = new Map(contacts.map(c => [c.id, c]));
  const isFreeModel = id => !!byId[id]?.free;
  const firstPaid = new Map(firstRows.map(r => [r.customer_id, +new Date(r.first)]));
  let from = custom ? mskStart(fromKey) : all ? null : now - days * DAY;
  const end = custom ? Math.min(now, mskStart(toKey) + DAY) : now;
  const raw = await R.ordersSince(new Date(all ? 0 : from - (end - from)));
  // Тестовые заказы (оплата без денег) в аналитику не входят
  const rows = raw.filter(o => !o.test);
  const testCount = raw.filter(o => o.test && +new Date(o.created_at) >= (from ?? 0) && +new Date(o.created_at) < end).length;
  if (all) from = rows.length ? Math.min(...rows.map(o => +new Date(o.created_at))) : now - 30 * DAY;
  const span = end - from;
  // Оплаченные — по дате оплаты (как на графике), созданные — по дате оформления
  const t = d => +new Date(d);
  const inCur = d => d && t(d) >= from && t(d) < end, inPrev = d => d && t(d) < from && t(d) >= from - span;
  const paidAll = rows.filter(isPaid);
  const cur = paidAll.filter(o => inCur(o.paid_at)), createdCur = rows.filter(o => inCur(o.created_at));
  const noPrev = all;
  const prevPaid = noPrev ? [] : paidAll.filter(o => inPrev(o.paid_at)), createdPrev = noPrev ? [] : rows.filter(o => inPrev(o.created_at));
  const paid = cur.filter(isMoney);

  // График: выручка, заказы, модели, новые покупатели
  const unit = span <= 92 * DAY ? "day" : span <= 400 * DAY ? "week" : "month";
  const keys = buckets(from, end, unit);
  const series = Object.fromEntries(keys.map(k => [k, { key: k, revenue: 0, orders: 0, items: 0, discount: 0, free: 0, newCustomers: 0 }]));
  for (const o of cur) {
    const x = series[bucketOf(o.paid_at, unit)]; if (!x) continue;
    if (!isMoney(o)) { x.free++; continue; }
    x.revenue += o.total; x.orders++; x.discount += o.discount?.amount || 0;
    x.items += (o.lines || []).filter(l => !isFreeModel(l.id)).length;
    if (firstPaid.get(o.customer_id) === t(o.paid_at)) x.newCustomers++;
  }

  // Когда покупают: день недели × час по Москве
  const heat = Array.from({ length: 7 }, () => Array(24).fill(0));
  for (const o of paid) { const d = new Date(t(o.paid_at) + MSK); heat[(d.getUTCDay() + 6) % 7][d.getUTCHours()]++; }

  // Сколько моделей в заказе
  const baskets = BASKETS.map(([a, b, name]) => {
    const list = paid.filter(o => { const n = (o.lines || []).filter(l => !isFreeModel(l.id)).length; return n >= a && n <= b; });
    return { name, orders: list.length, revenue: list.reduce((s, o) => s + o.total, 0) };
  });

  // Скачивания по моделям
  const dls = await R.downloadsSince(new Date(all ? 0 : from), new Date(end));
  const dlBy = {};
  for (const d of dls) (dlBy[d.model_id] ||= { clicks: 0, set: new Set() }).clicks++, dlBy[d.model_id].set.add(d.order_id);

  // Модели: штуки и выручка по позициям чека (цена заказа уже разложена по позициям)
  const top = {}, byCat = {}, freeTop = {};
  const catName = m => cats.find(x => x.id === m?.category)?.name || "Без категории";
  for (const o of cur) for (const l of o.lines || []) {
    const m = byId[l.id];
    if (isFreeModel(l.id) || !isMoney(o)) {
      if (isFreeModel(l.id)) { const f = freeTop[l.id] ||= { id: l.id, name: m?.name || l.id, slug: m?.slug, category: catName(m), count: 0 }; f.count++; }
      continue;
    }
    const x = top[l.id] ||= { id: l.id, name: m?.name || l.id, slug: m?.slug, category: catName(m), count: 0, paidCount: 0, revenue: 0, gifts: 0 };
    x.count++; x.revenue += l.price || 0; if (l.gift) x.gifts++; else x.paidCount++;
    const b = byCat[x.category] ||= { name: x.category, count: 0, gifts: 0, revenue: 0, orders: new Set() };
    b.count++; b.revenue += l.price || 0; if (l.gift) b.gifts++; b.orders.add(o.id);
  }
  const withDl = x => ({ ...x, downloads: dlBy[x.id]?.set.size || 0, clicks: dlBy[x.id]?.clicks || 0 });
  const modelsAll = Object.values(top).map(withDl).sort((a, b) => b.count - a.count || b.revenue - a.revenue);
  const freeAll = Object.values(freeTop).map(withDl).sort((a, b) => b.count - a.count);

  const group = (list, key) => {
    const g = {};
    for (const o of list) { const k = key(o) || "—"; const x = g[k] ||= { name: k, orders: 0, revenue: 0 }; x.orders++; x.revenue += o.total; }
    return Object.values(g).sort((a, b) => b.revenue - a.revenue).map(x => ({ ...x, avg: x.orders ? Math.round(x.revenue / x.orders) : 0 }));
  };
  const codes = {};
  for (const o of paid) if (o.discount?.amount) {
    const k = o.discount.kind === "code" ? o.discount.code : o.discount.kind === "loyalty" ? "Скидка постоянным" : (o.discount.label || "Скидка");
    const x = codes[k] ||= { name: k, orders: 0, discount: 0, revenue: 0 };
    x.orders++; x.discount += o.discount.amount; x.revenue += o.total;
  }

  // Покупатели периода: заказы, сумма, первая покупка (за всё время) — для «лучших покупателей» и выгрузки
  const buyers = {};
  for (const o of paid) {
    const c = contact.get(o.customer_id);
    const x = buyers[who(o)] ||= { id: who(o), email: c?.email || o.email || "", tg: c?.tg_name || (c?.tg_id || o.tg_id ? "Telegram" : ""), orders: 0, revenue: 0, items: 0, first: null, last: null };
    x.orders++; x.revenue += o.total; x.items += (o.lines || []).filter(l => !isFreeModel(l.id)).length;
    x.last = !x.last || t(o.paid_at) > t(x.last) ? o.paid_at : x.last;
    const f = firstPaid.get(o.customer_id); x.first = f ? new Date(f).toISOString() : null; x.isNew = f != null && f >= from;
  }
  const buyersAll = Object.values(buyers).sort((a, b) => b.revenue - a.revenue);
  const repeat = buyersAll.filter(b => b.orders > 1).length;

  // Заказы периода — для выгрузки
  const code = id => "L-" + (1000 + Number(id));
  const orders = [...createdCur, ...cur.filter(o => !inCur(o.created_at))].sort((a, b) => t(a.created_at) - t(b.created_at)).map(o => {
    const c = contact.get(o.customer_id);
    return {
      code: code(o.id), created: o.created_at, paid: o.paid_at, status: o.status, kind: !isPaid(o) ? "" : isMoney(o) ? "покупка" : "бесплатно",
      channel: o.channel === "tg" ? "Telegram" : "Сайт", method: o.method || "", email: c?.email || o.email || "", tg: c?.tg_name || "",
      items: (o.lines || []).length, gifts: (o.lines || []).filter(l => l.gift).length, total: o.total,
      discount: o.discount?.amount || 0, promo: o.discount?.kind === "code" ? o.discount.code : o.discount?.label || "",
      models: (o.lines || []).map(l => byId[l.id]?.name || l.id).join(", "),
    };
  });

  const ret = {
    period: { from: new Date(from).toISOString(), to: new Date(end).toISOString(), days: custom ? Math.round(span / DAY) : all ? 0 : days, unit, custom, fromKey: mskKey(from), toKey: mskKey(end - 1) },
    kpi: { ...summarize(cur, createdCur, firstPaid, isFreeModel), repeat },
    prev: noPrev ? null : summarize(prevPaid, createdPrev, firstPaid, isFreeModel),
    series: keys.map(k => series[k]),
    top: modelsAll.slice(0, 10), freeTop: freeAll.slice(0, 10), modelsCount: modelsAll.length,
    categories: Object.values(byCat).map(c => ({ ...c, orders: c.orders.size })).sort((a, b) => b.revenue - a.revenue),
    channels: group(paid, o => (o.channel === "tg" ? "Telegram" : "Сайт")),
    methods: group(paid, o => o.method || "Не указан"),
    discounts: Object.values(codes).sort((a, b) => b.orders - a.orders),
    baskets, heat, buyers: buyersAll.slice(0, 10),
    statuses: { pending: createdCur.filter(o => o.status === "pending").length, canceled: createdCur.filter(o => o.status === "canceled").length,
      revoked: cur.filter(o => o.status === "revoked").length },
    // Скачивания: нажатия (каждое повторное тоже) и сколько разных моделей из заказов скачано хотя бы раз
    downloads: dls.length, downloadsUnique: new Set(dls.map(d => d.order_id + ":" + d.model_id)).size, testOrders: testCount,
  };
  // Полные списки — только для выгрузки в Excel
  Object.defineProperty(ret, "full", { enumerable: false, value: { models: modelsAll, free: freeAll, buyers: buyersAll, orders } });
  return ret;
}

// ?days=7|30|90|365, 0 — за всё время; или ?from=YYYY-MM-DD&to=YYYY-MM-DD — свои даты (по Москве, включительно)
export function periodFrom(url) {
  const sp = new URL(url).searchParams, day = /^\d{4}-\d{2}-\d{2}$/;
  const from = sp.get("from"), to = sp.get("to");
  if (day.test(from || "") && day.test(to || "") && from <= to) return { from, to };
  const d = Number(sp.get("days") ?? 30);
  return { days: [0, 7, 30, 90, 365].includes(d) ? d : 30 };
}
