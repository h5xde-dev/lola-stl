// Розыгрыши среди покупателей: сроки, билеты, выбор победителей и текст условий.
// Здесь нет обращений к базе — те же функции используют сервер, страницы и тесты.
import { plural, rub } from "./format.js";

const MSK = 3 * 36e5, DAY = 864e5;
export const dayStart = key => Date.parse(key + "T00:00:00Z") - MSK; // начало дня по Москве
export const dayEnd = key => dayStart(key) + DAY;                     // конец дня (не включая)
export const isDay = v => /^\d{4}-\d{2}-\d{2}$/.test(v || "") && !Number.isNaN(Date.parse(v + "T00:00:00Z"));
export const ruDay = key => new Date(key + "T12:00:00Z").toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).replace(/ г\.$/, "");

export const RULES = {
  order: "Один билет за каждый заказ",
  sum: "Билеты за сумму покупок",
  buyer: "Один билет каждому участнику",
};

// Этап для посетителя: draft → soon → open → wait (ждём итогов) → done; canceled
export function phase(r, now = Date.now()) {
  if (r.status !== "active") return r.status === "drawn" ? "done" : r.status;
  return now < dayStart(r.from) ? "soon" : now < dayEnd(r.to) ? "open" : "wait";
}

// Заказ даёт билеты: оплачен деньгами в срок, не тестовый, не возвращён и не отозван
export function qualifies(r, o) {
  const at = o.paid_at ? +new Date(o.paid_at) : 0;
  return !o.test && ["paid", "review"].includes(o.status) && o.total > 0 && o.total >= (r.minTotal || 0) && at >= dayStart(r.from) && at < dayEnd(r.to);
}

// Сколько билетов у одного покупателя по его заказам
export function ticketCount(r, orders) {
  const list = orders.filter(o => qualifies(r, o));
  if (!list.length) return 0;
  if (r.rule === "buyer") return 1;
  if (r.rule === "order") return list.length;
  return Math.floor(list.reduce((a, o) => a + o.total, 0) / Math.max(1, r.step));
}

// Все билеты подряд с №1. entries — участники в порядке регистрации [{ customer_id }], orders — заказы.
export function makeTickets(r, entries, orders) {
  const by = new Map();
  for (const o of orders) { if (!by.has(o.customer_id)) by.set(o.customer_id, []); by.get(o.customer_id).push(o); }
  const out = [];
  for (const e of entries) for (let i = ticketCount(r, by.get(e.customer_id) || []); i > 0; i--) out.push({ n: out.length + 1, c: e.customer_id });
  return out;
}

// Победители: равный шанс у каждого билета, один человек выигрывает не больше одного приза.
// rnd(n) — случайное целое от 0 до n − 1 (на сервере — криптографический генератор).
export function pickWinners(tickets, count, rnd, exclude = []) {
  const out = new Set(exclude), won = [];
  while (won.length < count) {
    const pool = tickets.filter(t => !out.has(t.c));
    if (!pool.length) break;
    const t = pool[rnd(pool.length)];
    won.push(t); out.add(t.c);
  }
  return won;
}

export const tickets = n => `${n} ${plural(n, ["билет", "билета", "билетов"])}`;
export const ruleText = r => {
  const min = r.minTotal > 0 ? ` от ${rub(r.minTotal)}` : "";
  return r.rule === "buyer" ? `Один билет каждому участнику, у которого есть оплаченный заказ${min}. Число заказов на шанс не влияет.`
    : r.rule === "order" ? `Один билет за каждый оплаченный заказ${min}. Больше заказов — больше шансов.`
    : `Один билет за каждые ${rub(r.step)} покупок${min ? `; считаются заказы${min}` : ""}. Суммы заказов складываются.`;
};

// Условия для страницы розыгрыша: собираются из полей, чтобы правила всегда совпадали с расчётом
export function terms(r, company = {}) {
  return [
    `Организатор — ${[company.name, company.inn ? "ИНН " + company.inn : ""].filter(Boolean).join(", ") || "lola.stl"}${company.email ? `, ${company.email}` : ""}.`,
    `Учитываются заказы, оплаченные с ${ruDay(r.from)} по ${ruDay(r.to)} включительно, московское время. Участие в розыгрыше бесплатное: цена моделей из-за него не меняется.`,
    ruleText(r),
    "Чтобы участвовать, нажмите «Участвовать» на этой странице до конца срока. Заказы этого срока учитываются, даже если сделаны до или после нажатия.",
    "Заказы с бесплатными моделями, возвращённые и отменённые заказы билетов не дают.",
    `Призовых мест: ${r.winners}. Один участник может выиграть только один приз.`,
    `Итоги — ${ruDay(r.drawAt)}. Победителей случайно выбирает программа на сервере магазина, у каждого билета равный шанс.`,
    `На этой странице публикуются только номера выигравших билетов. Победителю мы напишем на email или в Telegram. Если он не ответит за ${r.replyDays} ${plural(r.replyDays, ["день", "дня", "дней"])}, приз можно разыграть заново.`,
  ];
}

// Проверка и приведение полей из админки. Возвращает { error } или { data }.
export function cleanRaffle(b) {
  const s = (v, n) => String(v ?? "").trim().slice(0, n);
  const num = (v, min, max, d) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : d; };
  const data = {
    title: s(b.title, 120), prize: s(b.prize, 300), desc: s(b.desc, 5000), cover: /^\/(?!\/)/.test(b.cover || "") ? s(b.cover, 300) : "",
    from: s(b.from, 10), to: s(b.to, 10), drawAt: s(b.drawAt, 10),
    rule: RULES[b.rule] ? b.rule : "order", step: num(b.step, 1, 1e6, 500), minTotal: num(b.minTotal, 0, 1e6, 0),
    winners: num(b.winners, 1, 100, 1), replyDays: num(b.replyDays, 1, 60, 7),
    exclude: [...new Set(String(Array.isArray(b.exclude) ? b.exclude.join(" ") : b.exclude || "").toLowerCase().split(/[\s,;]+/).filter(x => x.includes("@")))].slice(0, 100),
  };
  if (!data.title) return { error: "Укажите название розыгрыша." };
  if (!data.prize) return { error: "Укажите, что разыгрывается." };
  if (!isDay(data.from) || !isDay(data.to) || !isDay(data.drawAt)) return { error: "Укажите даты начала, окончания и итогов." };
  if (data.from > data.to) return { error: "Окончание не может быть раньше начала." };
  if (data.drawAt <= data.to) return { error: "Итоги подводятся не раньше следующего дня после окончания." };
  return { data };
}
// Что нельзя менять после публикации: от этого зависят шансы участников
export const LOCKED = ["prize", "from", "to", "drawAt", "rule", "step", "minTotal", "winners", "replyDays"];
